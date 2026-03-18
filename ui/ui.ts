import type {
  PluginToUiMessage,
  RelayAuthState,
  RunSummary,
  SelectionReport,
  SkippedItem,
  UiToPluginMessage,
} from "../src/types";

const DEFAULT_AUTH_STATE: RelayAuthState = {
  isAuthenticated: false,
  isExpired: false,
  email: null,
  expiresAt: null,
};

const LOGIN_TOAST_MESSAGE =
  "You're logged in for today. You won't need to sign in again until tomorrow.";
type WarningMessage = Extract<PluginToUiMessage, { type: "warning" }>;

function requireElement<T extends Element>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`[AltText UI] Missing required DOM node: ${id}`);
  }
  return element as unknown as T;
}

function initUI() {
  const appRoot = requireElement<HTMLDivElement>("appRoot");
  const authPanel = requireElement<HTMLDivElement>("authPanel");
  const appContent = requireElement<HTMLDivElement>("appContent");

  const loginForm = requireElement<HTMLFormElement>("loginForm");
  const emailInput = requireElement<HTMLInputElement>("emailInput");
  const passwordInput = requireElement<HTMLInputElement>("passwordInput");
  const loginBtn = requireElement<HTMLButtonElement>("loginBtn");
  const logoutBtn = requireElement<HTMLButtonElement>("logoutBtn");
  const authHelper = requireElement<HTMLParagraphElement>("authHelper");

  const generateBtn = requireElement<HTMLButtonElement>("generateBtn");
  const retryBtn = requireElement<HTMLButtonElement>("retryBtn");
  const stopBtn = requireElement<HTMLButtonElement>("stopBtn");
  const gateCheckbox = requireElement<HTMLInputElement>("gateCheckbox");

  const processableCount = requireElement<HTMLSpanElement>("processableCount");
  const skippedHeading = requireElement<HTMLParagraphElement>("skippedHeading");
  const skippedGroup = requireElement<HTMLDivElement>("skippedGroup");
  const skippedList = requireElement<HTMLDivElement>("skippedList");

  const running = requireElement<HTMLDivElement>("running");
  const preflight = requireElement<HTMLDivElement>("preflight");
  const completion = requireElement<HTMLDivElement>("completion");
  const warnings = requireElement<HTMLDivElement>("warnings");
  const completionBanner = requireElement<HTMLDivElement>("completionBanner");
  const completionBannerText = requireElement<HTMLSpanElement>("completionBannerText");
  const completionBannerClose = requireElement<HTMLButtonElement>("completionBannerClose");
  const relayBanner = requireElement<HTMLDivElement>("relayBanner");
  const relayBannerText = requireElement<HTMLSpanElement>("relayBannerText");

  const progressBar = requireElement<HTMLDivElement>("progressBar");
  const progressText = requireElement<HTMLSpanElement>("progressText");
  const statusTicker = requireElement<HTMLSpanElement>("statusTicker");

  const completionSummary = requireElement<HTMLParagraphElement>("completionSummary");
  const completionReport = requireElement<HTMLDivElement>("completionReport");
  const warningList = requireElement<HTMLDivElement>("warningList");

  let currentAuth = DEFAULT_AUTH_STATE;
  let currentReport: SelectionReport = { processable: [], skipped: [] };
  let authBusy = false;
  let pendingLogin = false;
  let bannerTimeout: number | null = null;
  let resizeFrame: number | null = null;
  let sessionWidgetHovered = false;
  let currentState: "preflight" | "running" | "completion" = "preflight";
  const activeWarnings = new Map<string, WarningMessage>();

  function postMessage(message: UiToPluginMessage) {
    parent.postMessage({ pluginMessage: message }, "*");
  }

  function queueResize() {
    if (resizeFrame != null) return;
    resizeFrame = window.requestAnimationFrame(() => {
      resizeFrame = null;
      // Measure the rendered app content, not the current iframe viewport.
      const renderedHeight = Math.ceil(appRoot.getBoundingClientRect().height);
      const height = Math.max(renderedHeight, appRoot.scrollHeight, 1);
      postMessage({ type: "resize-ui", height });
    });
  }

  function formatExpiry(expiresAt: string | null): string {
    if (!expiresAt) return "unknown expiry";
    const date = new Date(expiresAt);
    if (Number.isNaN(date.getTime())) return "unknown expiry";
    return date.toLocaleString(undefined, {
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      month: "short",
    });
  }

  function updateGenerateButton() {
    const processable = currentReport.processable.length > 0;
    const gate = gateCheckbox.checked;
    generateBtn.disabled = !(processable && gate && currentAuth.isAuthenticated && !authBusy);
    retryBtn.disabled = !(currentAuth.isAuthenticated && !authBusy);
  }

  function syncSessionWidget() {
    const authenticated = currentAuth.isAuthenticated;
    logoutBtn.classList.toggle("hidden", !authenticated);
    logoutBtn.disabled = authBusy || !authenticated;
    logoutBtn.classList.toggle("is-hovering", authenticated && sessionWidgetHovered);
    logoutBtn.textContent = authenticated && sessionWidgetHovered ? "Sign out" : "Signed in";

    if (!authenticated) {
      logoutBtn.title = "";
      return;
    }

    const expiry = formatExpiry(currentAuth.expiresAt);
    logoutBtn.title = currentAuth.email
      ? `${currentAuth.email} signed in until ${expiry}`
      : `Signed in until ${expiry}`;
  }

  function setAuthBusyState(isBusy: boolean) {
    authBusy = isBusy;
    emailInput.disabled = isBusy;
    passwordInput.disabled = isBusy;
    loginBtn.disabled = isBusy;
    syncSessionWidget();
    updateGenerateButton();
  }

  function setState(state: "preflight" | "running" | "completion") {
    currentState = state;
    appRoot.dataset.state = state;
    const isRunning = state === "running";
    preflight.classList.toggle("hidden", isRunning || !currentAuth.isAuthenticated);
    running.classList.toggle("hidden", !isRunning || !currentAuth.isAuthenticated);
    completion.classList.toggle("hidden", state !== "completion" || !currentAuth.isAuthenticated);
    queueResize();
  }

  function resetRunUi() {
    progressBar.style.width = "0%";
    progressText.textContent = "0/0";
    statusTicker.textContent = "Idle";
    completionSummary.textContent = "";
    completionReport.textContent = "";
    retryBtn.classList.add("hidden");
    setState("preflight");
  }

  function syncWarningBanner() {
    const bannerWarning = [...activeWarnings.values()].find(
      (warning) => warning.scope === "auth" || warning.key.startsWith("relay-")
    );
    setRelayBanner(bannerWarning ? bannerWarning.message : null);
  }

  function renderWarnings() {
    const warningEntries = [...activeWarnings.values()];
    warningList.textContent = "";
    warnings.classList.toggle("hidden", warningEntries.length === 0);

    for (const warning of warningEntries) {
      const line = document.createElement("div");
      line.className = "warning-line";
      line.textContent = warning.message;
      warningList.appendChild(line);
    }

    syncWarningBanner();
    queueResize();
  }

  function clearWarnings(scopes?: WarningMessage["scope"] | WarningMessage["scope"][]) {
    if (!scopes) {
      activeWarnings.clear();
      renderWarnings();
      return;
    }

    const scopesToClear = new Set(Array.isArray(scopes) ? scopes : [scopes]);
    for (const [key, warning] of activeWarnings.entries()) {
      if (scopesToClear.has(warning.scope)) {
        activeWarnings.delete(key);
      }
    }

    renderWarnings();
  }

  function upsertWarning(warning: WarningMessage) {
    activeWarnings.set(warning.key, warning);
    renderWarnings();
  }

  function hideCompletionBanner() {
    completionBanner.classList.add("hidden");
    if (bannerTimeout != null) {
      window.clearTimeout(bannerTimeout);
      bannerTimeout = null;
    }
    queueResize();
  }

  function showCompletionBanner(message: string) {
    completionBannerText.textContent = message;
    completionBanner.classList.remove("hidden");
    if (bannerTimeout != null) {
      window.clearTimeout(bannerTimeout);
    }
    bannerTimeout = window.setTimeout(() => {
      hideCompletionBanner();
    }, 6000);
    queueResize();
  }

  function setRelayBanner(message: string | null) {
    if (!message) {
      relayBanner.classList.add("hidden");
      queueResize();
      return;
    }
    relayBannerText.textContent = message;
    relayBanner.classList.remove("hidden");
    queueResize();
  }

  function renderSkipped(list: SkippedItem[]) {
    const hasSkipped = list.length > 0;
    skippedHeading.textContent = `${list.length} skipped item${list.length === 1 ? "" : "s"}`;
    skippedGroup.classList.toggle("hidden", !hasSkipped);
    skippedGroup.setAttribute("aria-hidden", String(!hasSkipped));

    skippedList.textContent = "";
    if (!hasSkipped) {
      queueResize();
      return;
    }

    const reasonLabels: Record<string, string> = {
      NO_IMAGE_FILL: "No image fill detected",
      UNSUPPORTED_NODE: "Unsupported node type",
      MIXED_FILLS: "Mixed fills on node",
      OTHER: "Unable to process node",
    };

    for (const item of list) {
      const wrapper = document.createElement("div");
      wrapper.className = "skipped-item";

      const nodeLabel = document.createElement("span");
      nodeLabel.className = "skipped-node";
      nodeLabel.textContent = item.nodeName || item.nodeId || "Unknown node";

      const reason = document.createElement("span");
      reason.className = "skipped-reason";
      const baseReason = reasonLabels[item.reason] || item.reason;
      reason.textContent = item.detail ? `${baseReason} (${item.detail})` : baseReason;

      wrapper.appendChild(nodeLabel);
      wrapper.appendChild(document.createTextNode(": "));
      wrapper.appendChild(reason);
      skippedList.appendChild(wrapper);
    }

    queueResize();
  }

  function renderReport(container: HTMLDivElement, summary: RunSummary) {
    if (summary.failed.length === 0) {
      container.textContent = "All nodes processed successfully.";
      queueResize();
      return;
    }

    container.textContent = "";
    for (const failure of summary.failed) {
      const row = document.createElement("div");
      row.className = "report-line";
      row.textContent = `${failure.label || failure.nodeId} - ${failure.reason}`;
      container.appendChild(row);
    }
    queueResize();
  }

  function renderAuth() {
    const authenticated = currentAuth.isAuthenticated;
    authPanel.classList.toggle("hidden", authenticated);
    appContent.classList.toggle("hidden", !authenticated);

    if (authenticated) {
      authHelper.textContent = "Signed in and ready to generate alt text.";
      clearWarnings("auth");
      setState(currentState);
    } else if (currentAuth.isExpired) {
      authHelper.textContent =
        "Saved BBC:SW AI session expired. Sign in again with your BBC email and the shared password.";
      if (currentAuth.email) {
        emailInput.value = currentAuth.email;
      }
    } else {
      authHelper.textContent =
        "Sign in with your BBC email and the shared password to enable alt text generation.";
      if (currentAuth.email) {
        emailInput.value = currentAuth.email;
      }
    }

    if (!authenticated) {
      sessionWidgetHovered = false;
      resetRunUi();
    }

    syncSessionWidget();
    queueResize();
  }

  loginForm.onsubmit = (event) => {
    event.preventDefault();
    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();

    if (!email || !password) {
      setRelayBanner("Enter your BBC email and the shared BBC:SW AI password.");
      return;
    }

    pendingLogin = true;
    setRelayBanner(null);
    setAuthBusyState(true);
    postMessage({ type: "relay-login", email, password });
  };

  logoutBtn.onclick = () => {
    pendingLogin = false;
    hideCompletionBanner();
    clearWarnings();
    setRelayBanner(null);
    postMessage({ type: "relay-logout" });
  };

  logoutBtn.onmouseenter = () => {
    sessionWidgetHovered = true;
    syncSessionWidget();
  };

  logoutBtn.onmouseleave = () => {
    sessionWidgetHovered = false;
    syncSessionWidget();
  };

  logoutBtn.onfocus = () => {
    sessionWidgetHovered = true;
    syncSessionWidget();
  };

  logoutBtn.onblur = () => {
    sessionWidgetHovered = false;
    syncSessionWidget();
  };

  generateBtn.onclick = () => {
    clearWarnings();
    setState("running");
    hideCompletionBanner();
    setRelayBanner(null);
    postMessage({ type: "start-generate", onlyFailed: false });
  };

  retryBtn.onclick = () => {
    clearWarnings();
    setState("running");
    hideCompletionBanner();
    setRelayBanner(null);
    postMessage({ type: "start-generate", onlyFailed: true });
  };

  stopBtn.onclick = () => {
    postMessage({ type: "stop-generate" });
  };

  completionBannerClose.onclick = () => hideCompletionBanner();
  gateCheckbox.onchange = updateGenerateButton;

  window.onmessage = (event: MessageEvent<{ pluginMessage?: PluginToUiMessage }>) => {
    const msg = event.data.pluginMessage;
    if (!msg) return;

    if (msg.type === "relay-auth-state") {
      const wasAuthenticated = currentAuth.isAuthenticated;
      currentAuth = msg.auth;
      renderAuth();
      setAuthBusyState(false);

      if (pendingLogin && currentAuth.isAuthenticated) {
        pendingLogin = false;
        passwordInput.value = "";
        showCompletionBanner(LOGIN_TOAST_MESSAGE);
      } else if (!currentAuth.isAuthenticated) {
        pendingLogin = false;
      }

      if (currentAuth.isExpired && !wasAuthenticated) {
        upsertWarning({
          type: "warning",
          key: "auth-session-expired",
          scope: "auth",
          message: "Saved BBC:SW AI session expired. Sign in again.",
        });
      }

      updateGenerateButton();
      queueResize();
      return;
    }

    if (msg.type === "selection-report") {
      currentReport = msg.report;
      processableCount.textContent = String(currentReport.processable.length);
      renderSkipped(currentReport.skipped);
      updateGenerateButton();
      queueResize();
      return;
    }

    if (msg.type === "run-start") {
      progressBar.style.width = "0%";
      progressText.textContent = `0/${msg.total}`;
      statusTicker.textContent = "Starting";
      queueResize();
      return;
    }

    if (msg.type === "run-progress") {
      const pct = msg.total === 0 ? 0 : Math.round((msg.done / msg.total) * 100);
      progressBar.style.width = `${pct}%`;
      progressText.textContent = `${msg.done}/${msg.total}`;
      statusTicker.textContent = msg.status;
      return;
    }

    if (msg.type === "run-complete") {
      completionSummary.textContent = `${msg.summary.annotated} annotated. ${msg.summary.failed.length} failed.`;
      renderSkipped(msg.summary.skipped);
      renderReport(completionReport, msg.summary);
      retryBtn.classList.toggle("hidden", msg.summary.failed.length === 0);
      setState("completion");
      showCompletionBanner(
        `Completed: ${msg.summary.annotated} annotated, ${msg.summary.failed.length} failed.`
      );
      return;
    }

    if (msg.type === "run-failed") {
      completionSummary.textContent = `${msg.summary.annotated} annotated. ${msg.summary.failed.length} failed.`;
      renderSkipped(msg.summary.skipped);
      renderReport(completionReport, msg.summary);
      retryBtn.classList.toggle("hidden", msg.summary.failed.length === 0);
      setState("completion");
      queueResize();
      return;
    }

    if (msg.type === "warning") {
      upsertWarning(msg);
    }
  };

  if (typeof ResizeObserver !== "undefined") {
    const resizeObserver = new ResizeObserver(() => {
      queueResize();
    });
    resizeObserver.observe(appRoot);
  }
  window.addEventListener("resize", queueResize);
  if ("fonts" in document) {
    void document.fonts.ready.then(() => {
      queueResize();
    });
  }

  renderAuth();
  setAuthBusyState(false);
  updateGenerateButton();
  postMessage({ type: "ui-ready" });
  postMessage({ type: "scan-selection" });
  queueResize();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initUI);
} else {
  initUI();
}
