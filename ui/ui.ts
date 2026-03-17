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

function requireElement<T extends Element>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`[AltText UI] Missing required DOM node: ${id}`);
  }
  return element as unknown as T;
}

function initUI() {
  const loginForm = requireElement<HTMLFormElement>("loginForm");
  const emailInput = requireElement<HTMLInputElement>("emailInput");
  const passwordInput = requireElement<HTMLInputElement>("passwordInput");
  const loginBtn = requireElement<HTMLButtonElement>("loginBtn");
  const logoutBtn = requireElement<HTMLButtonElement>("logoutBtn");
  const authForm = requireElement<HTMLDivElement>("authForm");
  const authSession = requireElement<HTMLDivElement>("authSession");
  const authHelper = requireElement<HTMLParagraphElement>("authHelper");
  const authBadge = requireElement<HTMLSpanElement>("authBadge");
  const authSessionText = requireElement<HTMLParagraphElement>("authSessionText");

  const generateBtn = requireElement<HTMLButtonElement>("generateBtn");
  const retryBtn = requireElement<HTMLButtonElement>("retryBtn");
  const stopBtn = requireElement<HTMLButtonElement>("stopBtn");
  const gateCheckbox = requireElement<HTMLInputElement>("gateCheckbox");

  const processableCount = requireElement<HTMLSpanElement>("processableCount");
  const skippedCount = requireElement<HTMLSpanElement>("skippedCount");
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

  function postMessage(message: UiToPluginMessage) {
    parent.postMessage({ pluginMessage: message }, "*");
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
    retryBtn.disabled = !currentAuth.isAuthenticated;
  }

  function setAuthBusyState(isBusy: boolean) {
    authBusy = isBusy;
    emailInput.disabled = isBusy || currentAuth.isAuthenticated;
    passwordInput.disabled = isBusy || currentAuth.isAuthenticated;
    loginBtn.disabled = isBusy || currentAuth.isAuthenticated;
    logoutBtn.disabled = isBusy || !currentAuth.isAuthenticated;
    updateGenerateButton();
  }

  function setState(state: "preflight" | "running" | "completion") {
    const isRunning = state === "running";
    preflight.classList.toggle("hidden", isRunning);
    running.classList.toggle("hidden", !isRunning);
    completion.classList.toggle("hidden", state !== "completion");
  }

  function hideCompletionBanner() {
    completionBanner.classList.add("hidden");
    if (bannerTimeout != null) {
      window.clearTimeout(bannerTimeout);
      bannerTimeout = null;
    }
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
  }

  function setRelayBanner(message: string | null) {
    if (!message) {
      relayBanner.classList.add("hidden");
      return;
    }
    relayBannerText.textContent = message;
    relayBanner.classList.remove("hidden");
  }

  function renderSkipped(list: SkippedItem[]) {
    if (list.length === 0) {
      skippedList.textContent = "No skipped items.";
      return;
    }
    const reasonLabels: Record<string, string> = {
      NO_IMAGE_FILL: "No image fill detected",
      UNSUPPORTED_NODE: "Unsupported node type",
      MIXED_FILLS: "Mixed fills on node",
      OTHER: "Unable to process node",
    };
    skippedList.textContent = "";
    for (const item of list) {
      const wrapper = document.createElement("div");
      wrapper.className = "skipped-item";

      const title = document.createElement("div");
      title.className = "skipped-title";
      title.textContent = reasonLabels[item.reason] || item.reason;

      const detail = document.createElement("div");
      detail.className = "skipped-detail";
      const sampleText = item.nodeName || item.nodeId || "";
      const extra = item.detail ? ` — ${item.detail}` : "";
      detail.textContent = sampleText ? `${sampleText}${extra}` : "No additional details provided.";

      wrapper.appendChild(title);
      wrapper.appendChild(detail);
      skippedList.appendChild(wrapper);
    }
  }

  function renderReport(container: HTMLDivElement, summary: RunSummary) {
    if (summary.failed.length === 0) {
      container.textContent = "All nodes processed successfully.";
      return;
    }

    container.textContent = "";
    for (const failure of summary.failed) {
      const row = document.createElement("div");
      row.className = "report-line";
      row.textContent = `${failure.label || failure.nodeId} — ${failure.reason}`;
      container.appendChild(row);
    }
  }

  function renderAuth() {
    authForm.classList.toggle("hidden", currentAuth.isAuthenticated);
    authSession.classList.toggle("hidden", !currentAuth.isAuthenticated);

    if (currentAuth.isAuthenticated) {
      authBadge.textContent = "Signed in";
      authBadge.className = "auth-badge auth-badge-success";
      authHelper.textContent = "Relay access is ready for generation.";
      authSessionText.textContent = `${
        currentAuth.email || "Relay session"
      } active until ${formatExpiry(currentAuth.expiresAt)}.`;
      setRelayBanner(null);
    } else if (currentAuth.isExpired) {
      authBadge.textContent = "Expired";
      authBadge.className = "auth-badge auth-badge-warning";
      authHelper.textContent =
        "Saved relay session expired. Sign in again with your BBC email and the shared relay password.";
      authSessionText.textContent = "";
      if (currentAuth.email) {
        emailInput.value = currentAuth.email;
      }
    } else {
      authBadge.textContent = "Signed out";
      authBadge.className = "auth-badge";
      authHelper.textContent =
        "Sign in with your BBC email and the shared relay password to enable generation.";
      authSessionText.textContent = "";
      if (currentAuth.email) {
        emailInput.value = currentAuth.email;
      }
    }

    setAuthBusyState(authBusy);
  }

  loginForm.onsubmit = (event) => {
    event.preventDefault();
    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();
    if (!email || !password) {
      setRelayBanner("Enter your BBC email and the shared relay password.");
      return;
    }

    pendingLogin = true;
    setRelayBanner(null);
    setAuthBusyState(true);
    postMessage({ type: "relay-login", email, password });
  };

  logoutBtn.onclick = () => {
    pendingLogin = false;
    setRelayBanner(null);
    postMessage({ type: "relay-logout" });
  };

  generateBtn.onclick = () => {
    setState("running");
    completion.classList.add("hidden");
    hideCompletionBanner();
    setRelayBanner(null);
    postMessage({ type: "start-generate", onlyFailed: false });
  };

  retryBtn.onclick = () => {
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
        showCompletionBanner("Relay signed in.");
      } else if (!currentAuth.isAuthenticated) {
        pendingLogin = false;
      }
      if (currentAuth.isExpired && !wasAuthenticated) {
        setRelayBanner("Saved relay session expired. Sign in again.");
      }
      updateGenerateButton();
      return;
    }

    if (msg.type === "selection-report") {
      currentReport = msg.report;
      processableCount.textContent = String(currentReport.processable.length);
      skippedCount.textContent = String(currentReport.skipped.length);
      renderSkipped(currentReport.skipped);
      updateGenerateButton();
      return;
    }

    if (msg.type === "run-start") {
      progressBar.style.width = "0%";
      progressText.textContent = `0/${msg.total}`;
      statusTicker.textContent = "Starting";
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
      skippedCount.textContent = String(msg.summary.skipped.length);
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
      skippedCount.textContent = String(msg.summary.skipped.length);
      renderSkipped(msg.summary.skipped);
      renderReport(completionReport, msg.summary);
      retryBtn.classList.toggle("hidden", msg.summary.failed.length === 0);
      setState("completion");
      return;
    }

    if (msg.type === "warning") {
      warnings.classList.remove("hidden");
      const line = document.createElement("div");
      line.className = "warning-line";
      line.textContent = msg.message;
      warningList.appendChild(line);
      if (msg.message.toLowerCase().includes("relay")) {
        setRelayBanner(msg.message);
      }
    }
  };

  renderAuth();
  updateGenerateButton();
  postMessage({ type: "ui-ready" });
  postMessage({ type: "scan-selection" });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initUI);
} else {
  initUI();
}
