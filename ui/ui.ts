type SkippedItem = {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  reason: string;
  detail?: string;
};

type SelectionReport = {
  processable: { nodeId: string }[];
  skipped: SkippedItem[];
};

type RunSummary = {
  annotated: number;
  failed: { nodeId: string; reason: string; label?: string }[];
  skipped: SkippedItem[];
};

function initUI() {
  const generateBtn = document.getElementById("generateBtn") as HTMLButtonElement | null;
  const retryBtn = document.getElementById("retryBtn") as HTMLButtonElement | null;
  const stopBtn = document.getElementById("stopBtn") as HTMLButtonElement | null;
  const validateKeyBtn = document.getElementById("validateKeyBtn") as HTMLButtonElement | null;
  const resetKeyBtn = document.getElementById("resetKeyBtn") as HTMLButtonElement | null;
  const apiKeyInput = document.getElementById("apiKeyInput") as HTMLInputElement | null;
  const modelInput = document.getElementById("modelInput") as HTMLInputElement | null;
  const keyStatus = document.getElementById("keyStatus") as HTMLSpanElement | null;
  const apiKeySection = document.getElementById("apiKeySection") as HTMLDivElement | null;
  const modelApiPanel = document.getElementById("modelApiPanel") as HTMLDivElement | null;
  const gateCheckbox = document.getElementById("gateCheckbox") as HTMLInputElement | null;

  const processableCount = document.getElementById("processableCount") as HTMLSpanElement | null;
  const skippedCount = document.getElementById("skippedCount") as HTMLSpanElement | null;
  const skippedList = document.getElementById("skippedList") as HTMLDivElement | null;

  const running = document.getElementById("running") as HTMLDivElement | null;
  const preflight = document.getElementById("preflight") as HTMLDivElement | null;
  const completion = document.getElementById("completion") as HTMLDivElement | null;
  const warnings = document.getElementById("warnings") as HTMLDivElement | null;
  const completionBanner = document.getElementById("completionBanner") as HTMLDivElement | null;
  const completionBannerText = document.getElementById(
    "completionBannerText"
  ) as HTMLSpanElement | null;
  const completionBannerClose = document.getElementById(
    "completionBannerClose"
  ) as HTMLButtonElement | null;
  const cooldownBanner = document.getElementById("cooldownBanner") as HTMLDivElement | null;
  const cooldownBannerText = document.getElementById(
    "cooldownBannerText"
  ) as HTMLSpanElement | null;

  const progressBar = document.getElementById("progressBar") as HTMLDivElement | null;
  const progressText = document.getElementById("progressText") as HTMLSpanElement | null;
  const statusTicker = document.getElementById("statusTicker") as HTMLSpanElement | null;

  const completionSummary = document.getElementById("completionSummary") as HTMLParagraphElement | null;
  const completionReport = document.getElementById("completionReport") as HTMLDivElement | null;
  const warningList = document.getElementById("warningList") as HTMLDivElement | null;

  if (
    !generateBtn ||
    !retryBtn ||
    !stopBtn ||
    !validateKeyBtn ||
    !apiKeyInput ||
    !modelInput ||
    !keyStatus ||
    !modelApiPanel ||
    !gateCheckbox ||
    !processableCount ||
    !skippedCount ||
    !skippedList ||
    !running ||
    !preflight ||
    !completion ||
    !warnings ||
    !completionBanner ||
    !completionBannerText ||
    !progressBar ||
    !progressText ||
    !statusTicker ||
    !completionSummary ||
    !completionReport ||
    !warningList ||
    !cooldownBanner ||
    !cooldownBannerText
  ) {
    console.error("[AltText UI] Missing required DOM nodes");
    return;
  }

  let currentReport: SelectionReport = { processable: [], skipped: [] };
  let apiKeySaved = false;
  let apiKeyValid = false;
  let lastSummary: RunSummary | null = null;
  let bannerTimeout: number | null = null;
  let cooldownUntilDate: string | null = null;

  function postMessage(message: any) {
    parent.postMessage({ pluginMessage: message }, "*");
  }

  function toDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function isCooldownActive(): boolean {
    if (!cooldownUntilDate) return false;
    const today = toDateKey(new Date());
    return today < cooldownUntilDate;
  }

  function updateGenerateButton() {
    const processable = currentReport.processable.length > 0;
    const gate = gateCheckbox.checked;
    const cooldownActive = isCooldownActive();
    generateBtn.disabled = !(processable && gate && apiKeyValid && !cooldownActive);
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

  function renderCooldownBanner() {
    if (isCooldownActive()) {
      cooldownBanner.classList.remove("hidden");
    } else {
      cooldownBanner.classList.add("hidden");
    }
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
    } else {
      container.textContent = "";
      for (const f of summary.failed) {
        const row = document.createElement("div");
        row.className = "report-line";
        const label = f.label || f.nodeId;
        row.textContent = `${label} — ${f.reason}`;
        container.appendChild(row);
      }
    }
  }


  generateBtn.onclick = () => {
    setState("running");
    completion.classList.add("hidden");
    hideCompletionBanner();
    postMessage({ type: "start-generate", model: modelInput.value.trim(), onlyFailed: false });
  };

  retryBtn.onclick = () => {
    setState("running");
    hideCompletionBanner();
    postMessage({ type: "start-generate", model: modelInput.value.trim(), onlyFailed: true });
  };

  stopBtn.onclick = () => {
    postMessage({ type: "stop-generate" });
  };

  if (resetKeyBtn) {
    resetKeyBtn.onclick = () => {
      const confirmed = window.confirm(
        "Resetting will remove the saved API key. You will need to add and validate a key again."
      );
      if (!confirmed) return;
      apiKeyInput.value = "";
      postMessage({ type: "reset-api-key" });
    };
  }

  if (completionBannerClose) {
    completionBannerClose.onclick = () => hideCompletionBanner();
  }

  validateKeyBtn.onclick = () => {
    postMessage({
      type: "validate-api-key",
      apiKey: apiKeyInput.value.trim(),
      model: modelInput.value.trim(),
    });
  };

  gateCheckbox.onchange = updateGenerateButton;

  renderCooldownBanner();
  updateGenerateButton();

  window.onmessage = (event) => {
    const msg = event.data.pluginMessage;
    if (!msg) return;

    if (msg.type === "selection-report") {
      currentReport = msg.report;
      processableCount.textContent = String(currentReport.processable.length);
      skippedCount.textContent = String(currentReport.skipped.length);
      renderSkipped(currentReport.skipped);
      updateGenerateButton();
    }

    if (msg.type === "api-key-status") {
      apiKeySaved = msg.saved;
      apiKeyValid = msg.valid;
      const statusText = apiKeyValid
        ? "Validated"
        : apiKeySaved
        ? "Saved (not validated)"
        : "Not saved";
      keyStatus.textContent = statusText;
      if (apiKeySection) apiKeySection.classList.toggle("hidden", apiKeyValid);
      if (modelApiPanel) modelApiPanel.classList.toggle("hidden", apiKeyValid);
      if (apiKeyValid) {
        apiKeyInput.value = "";
      }
      renderCooldownBanner();
      updateGenerateButton();
    }

    if (msg.type === "cooldown-status") {
      cooldownUntilDate = msg.untilDate;
      renderCooldownBanner();
      updateGenerateButton();
    }

    if (msg.type === "run-start") {
      progressBar.style.width = "0%";
      progressText.textContent = `0/${msg.total}`;
      statusTicker.textContent = "Starting";
    }

    if (msg.type === "run-progress") {
      const pct = msg.total === 0 ? 0 : Math.round((msg.done / msg.total) * 100);
      progressBar.style.width = `${pct}%`;
      progressText.textContent = `${msg.done}/${msg.total}`;
      statusTicker.textContent = msg.status;
    }

    if (msg.type === "run-complete") {
      lastSummary = msg.summary;
      completionSummary.textContent = `${msg.summary.annotated} annotated. ${msg.summary.failed.length} failed.`;
      skippedCount.textContent = String(msg.summary.skipped.length);
      renderSkipped(msg.summary.skipped);
      renderReport(completionReport, msg.summary);
      retryBtn.classList.toggle("hidden", msg.summary.failed.length === 0);
      setState("completion");
      showCompletionBanner(
        `Completed: ${msg.summary.annotated} annotated, ${msg.summary.failed.length} failed.`
      );
    }

    if (msg.type === "run-failed") {
      lastSummary = msg.summary;
      skippedCount.textContent = String(msg.summary.skipped.length);
      renderSkipped(msg.summary.skipped);
      renderReport(completionReport, msg.summary);
      retryBtn.classList.toggle("hidden", msg.summary.failed.length === 0);
      setState("completion");
    }

    if (msg.type === "warning") {
      warnings.classList.remove("hidden");
      const line = document.createElement("div");
      line.className = "warning-line";
      line.textContent = msg.message;
      warningList.appendChild(line);
    }
  };

  window.setInterval(() => {
    renderCooldownBanner();
    updateGenerateButton();
  }, 60000);

  postMessage({ type: "ui-ready" });
  postMessage({ type: "scan-selection" });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initUI);
} else {
  initUI();
}
