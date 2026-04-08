import {
  AltFailure,
  PluginToUiMessage,
  ProcessableItem,
  RelayAuthState,
  RelayConfig,
  RelayResponse,
  SelectionReport,
  UiToPluginMessage,
} from "./types";
import {
  estimateRelayRequestBodyBytes,
  generateAltText,
  MAX_IMAGE_BYTES,
  MAX_RELAY_REQUEST_BODY_BYTES,
  validateRelayBearerToken,
} from "./relay";
import { writeAltText, writePluginData } from "./annotate";

const FIXED_MODEL = "gpt-4.1-nano";
const RELAY_TOKEN_STORAGE_KEY = "relayActivationToken";
const UI_WIDTH = 420;
const UI_DEFAULT_HEIGHT = 360;
const UI_MIN_HEIGHT = 240;
const UI_MAX_HEIGHT = 900;

figma.showUI(__html__, { width: UI_WIDTH, height: UI_DEFAULT_HEIGHT, themeColors: true });

let lastReport: SelectionReport | null = null;
let lastFailed: AltFailure[] = [];
let cancelFlag = false;
let warnedAnnotation = false;
let selectionRefreshTimer: number | null = null;
let selectionRefreshInFlight = false;
let selectionRefreshQueued = false;
let relayAuthState: RelayAuthState = {
  isAuthenticated: false,
  configured: false,
  tokenPreview: null,
};

function getErrorMessage(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }
  if (error instanceof Error) {
    const messageValue = error.message;
    if (typeof messageValue === "string" && messageValue.trim()) {
      return messageValue;
    }
  }
  if (error && typeof error === "object") {
    const message =
      (error as { message?: unknown }).message ||
      (error as { error?: { message?: unknown } }).error?.message ||
      (error as { details?: { message?: unknown } }).details?.message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
  return String(error);
}

function post(message: PluginToUiMessage) {
  figma.ui.postMessage(message);
}

function postWarning(
  key: string,
  scope: "auth" | "run" | "selection" | "system",
  message: string
) {
  post({ type: "warning", key, scope, message });
}

function clampUiHeight(height: number): number {
  if (!Number.isFinite(height)) return UI_DEFAULT_HEIGHT;
  return Math.min(UI_MAX_HEIGHT, Math.max(UI_MIN_HEIGHT, Math.round(height)));
}

function buildRelayAuthState(token: string | null): RelayAuthState {
  try {
    const validated = validateRelayBearerToken(token || "");
    return {
      isAuthenticated: true,
      configured: true,
      tokenPreview: `${validated.slice(0, 5)}...${validated.slice(-4)}`,
    };
  } catch {
    return {
      isAuthenticated: false,
      configured: false,
      tokenPreview: null,
    };
  }
}

async function readStoredRelayToken(): Promise<string | null> {
  const stored = await figma.clientStorage.getAsync(RELAY_TOKEN_STORAGE_KEY);
  return typeof stored === "string" && stored.trim() ? stored.trim() : null;
}

async function saveStoredRelayToken(token: string) {
  await figma.clientStorage.setAsync(RELAY_TOKEN_STORAGE_KEY, token);
}

async function clearStoredRelayToken() {
  await figma.clientStorage.setAsync(RELAY_TOKEN_STORAGE_KEY, null);
}

async function syncRelayAuthState(): Promise<string | null> {
  const token = await readStoredRelayToken();
  relayAuthState = buildRelayAuthState(token);
  post({ type: "relay-auth-state", auth: relayAuthState });
  return relayAuthState.isAuthenticated ? token : null;
}

function getErrorStatus(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
}

function getFrameName(node: SceneNode): string | undefined {
  let parent = node.parent;
  while (parent && parent.type !== "PAGE") {
    if (parent.type === "FRAME" || parent.type === "SECTION") {
      return parent.name;
    }
    parent = parent.parent;
  }
  return undefined;
}

async function analyzeSelection(): Promise<SelectionReport> {
  const selection = figma.currentPage.selection;
  const processable: ProcessableItem[] = [];
  const skipped: SelectionReport["skipped"] = [];

  for (const node of selection) {
    try {
      if (!("fills" in node)) {
        skipped.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          reason: "UNSUPPORTED_NODE",
        });
        continue;
      }

      const fills = node.fills;
      if (fills === figma.mixed) {
        skipped.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          reason: "MIXED_FILLS",
        });
        continue;
      }

      if (!Array.isArray(fills)) {
        skipped.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          reason: "OTHER",
          detail: "Unexpected fills format",
        });
        continue;
      }

      const imageFill = fills.find((f) => f.type === "IMAGE");
      if (!imageFill) {
        skipped.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          reason: "NO_IMAGE_FILL",
        });
        continue;
      }

      const imageHash = imageFill.imageHash;
      if (!imageHash) {
        skipped.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          reason: "OTHER",
          detail: "Image hash missing",
        });
        continue;
      }

      const image = figma.getImageByHash(imageHash);
      if (!image) {
        skipped.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          reason: "OTHER",
          detail: "Image not found",
        });
        continue;
      }

      const bytes = await image.getBytesAsync();
      processable.push({
        nodeId: node.id,
        nodeName: node.name,
        nodeType: node.type,
        imageBytes: bytes,
        frameName: getFrameName(node),
      });
    } catch (err) {
      skipped.push({
        nodeId: node.id,
        nodeName: node.name,
        nodeType: node.type,
        reason: "OTHER",
        detail: getErrorMessage(err),
      });
    }
  }

  return { processable, skipped };
}

async function refreshSelectionReport() {
  if (selectionRefreshInFlight) {
    selectionRefreshQueued = true;
    return;
  }

  selectionRefreshInFlight = true;
  try {
    const report = await analyzeSelection();
    lastReport = report;
    post({ type: "selection-report", report });
  } finally {
    selectionRefreshInFlight = false;
    if (selectionRefreshQueued) {
      selectionRefreshQueued = false;
      await refreshSelectionReport();
    }
  }
}

function scheduleSelectionRefresh() {
  if (selectionRefreshTimer != null) {
    clearTimeout(selectionRefreshTimer);
  }
  selectionRefreshTimer = setTimeout(() => {
    selectionRefreshTimer = null;
    void refreshSelectionReport();
  }, 150) as unknown as number;
}

const TARGET_RELAY_IMAGE_BYTES = 500_000;
const DOWNSAMPLE_INITIAL_LONG_EDGE = 600;
const DOWNSAMPLE_MIN_LONG_EDGE = 320;
const DOWNSAMPLE_FACTOR = 0.75;

type ExportableNode = SceneNode & {
  exportAsync: (settings?: ExportSettings) => Promise<Uint8Array>;
};

function isExportableNode(node: SceneNode): node is ExportableNode {
  return typeof (node as { exportAsync?: unknown }).exportAsync === "function";
}

function getNodeDimensions(node: SceneNode): { width: number; height: number } | null {
  if (!("width" in node) || !("height" in node)) return null;
  const width = (node as SceneNode & { width: number }).width;
  const height = (node as SceneNode & { height: number }).height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

function buildJpgExportSettings(
  dimensions: { width: number; height: number } | null,
  longEdge: number
): ExportSettingsImage {
  if (!dimensions) {
    return {
      format: "JPG",
      constraint: { type: "WIDTH", value: longEdge },
    };
  }
  const useWidth = dimensions.width >= dimensions.height;
  return {
    format: "JPG",
    constraint: { type: useWidth ? "WIDTH" : "HEIGHT", value: longEdge },
  };
}

function formatMb(bytes: number): string {
  return (bytes / 1_000_000).toFixed(2);
}

async function prepareImageForRelay(item: ProcessableItem): Promise<Uint8Array> {
  function fitsRelayLimits(bytes: Uint8Array): boolean {
    if (bytes.length > TARGET_RELAY_IMAGE_BYTES || bytes.length > MAX_IMAGE_BYTES) {
      return false;
    }
    return estimateRelayRequestBodyBytes(bytes, FIXED_MODEL) <= MAX_RELAY_REQUEST_BODY_BYTES;
  }

  if (fitsRelayLimits(item.imageBytes)) {
    return item.imageBytes;
  }

  const node = (await figma.getNodeByIdAsync(item.nodeId)) as SceneNode | null;
  if (!node) {
    throw new Error("Node no longer exists");
  }
  if (!isExportableNode(node)) {
    throw new Error("Unable to downsample image for this node type");
  }

  const dimensions = getNodeDimensions(node);
  const currentLongEdge = dimensions ? Math.max(dimensions.width, dimensions.height) : null;
  let targetLongEdge = currentLongEdge
    ? Math.min(Math.round(currentLongEdge), DOWNSAMPLE_INITIAL_LONG_EDGE)
    : DOWNSAMPLE_INITIAL_LONG_EDGE;
  targetLongEdge = Math.max(targetLongEdge, DOWNSAMPLE_MIN_LONG_EDGE);

  const attemptedLongEdges = new Set<number>();
  let lastBytes = item.imageBytes;

  while (true) {
    const clampedLongEdge = Math.max(DOWNSAMPLE_MIN_LONG_EDGE, Math.round(targetLongEdge));
    if (!attemptedLongEdges.has(clampedLongEdge)) {
      attemptedLongEdges.add(clampedLongEdge);
      try {
        lastBytes = await node.exportAsync(buildJpgExportSettings(dimensions, clampedLongEdge));
      } catch (err) {
        throw new Error(`Unable to downsample image: ${getErrorMessage(err)}`);
      }
      if (fitsRelayLimits(lastBytes)) {
        return lastBytes;
      }
    }

    if (clampedLongEdge === DOWNSAMPLE_MIN_LONG_EDGE) {
      break;
    }

    targetLongEdge = Math.floor(clampedLongEdge * DOWNSAMPLE_FACTOR);
    if (targetLongEdge < DOWNSAMPLE_MIN_LONG_EDGE) {
      targetLongEdge = DOWNSAMPLE_MIN_LONG_EDGE;
    }
  }

  const estimatedRequestBytes = estimateRelayRequestBodyBytes(lastBytes, FIXED_MODEL);
  throw new Error(
    estimatedRequestBytes > MAX_RELAY_REQUEST_BODY_BYTES
      ? `Image payload exceeds relay request limit after downsampling (${formatMb(estimatedRequestBytes)}MB > ${formatMb(MAX_RELAY_REQUEST_BODY_BYTES)}MB). Reduce source size or crop image.`
      : `Image payload exceeds limit after downsampling (${formatMb(lastBytes.length)}MB > 1.5MB). Reduce source size or crop image.`
  );
}

async function runGeneration(onlyFailed: boolean) {
  if (!lastReport) return;

  const token = await syncRelayAuthState();
  if (!token) {
    postWarning(
      "auth-token-missing",
      "auth",
      "Enter an activation token before generating alt text."
    );
    return;
  }

  const itemsSource = onlyFailed
    ? lastReport.processable.filter((p) => lastFailed.find((f) => f.nodeId === p.nodeId))
    : lastReport.processable;

  const total = itemsSource.length;
  post({ type: "run-start", total });

  cancelFlag = false;
  const config: RelayConfig = { model: FIXED_MODEL, bearerToken: validateRelayBearerToken(token) };

  const failures: AltFailure[] = [];
  let annotated = 0;
  let done = 0;
  let stopReason: string | null = null;
  const warningKeys = new Set<string>();
  const processedIds = new Set<string>();

  const indexById = new Map<string, number>();
  itemsSource.forEach((item, idx) => {
    indexById.set(item.nodeId, idx + 1);
  });

  function formatLabel(item: ProcessableItem): string {
    const index = indexById.get(item.nodeId);
    const prefix = index ? `Image ${index}` : "Image";
    return item.nodeName ? `${prefix} (${item.nodeName})` : prefix;
  }

  function markFailure(item: ProcessableItem, reason: string) {
    failures.push({ nodeId: item.nodeId, reason, label: formatLabel(item) });
  }

  function postWarningOnce(
    key: string,
    scope: "auth" | "run" | "selection" | "system",
    message: string
  ) {
    if (warningKeys.has(key)) return;
    warningKeys.add(key);
    postWarning(key, scope, message);
  }

  function postRelayWarning(message: string, status: number | null) {
    if (status === 401 || message.includes("(401)")) {
      postWarningOnce(
        "relay-401",
        "auth",
        "BBC:SW AI activation token was rejected. Check the token and activate again."
      );
      stopReason =
        "BBC:SW AI activation token was rejected. Check the token and activate again.";
      return;
    }
    if (status === 403 || message.includes("(403)")) {
      if (message.includes("Tool is inactive")) {
        postWarningOnce(
          "relay-tool-inactive",
          "run",
          "This build is pointing at a relay tool slug that is inactive. Compare the plugin build RELAY_BASE_URL with the tool's relayResponsesUrl in the proxy admin dashboard."
        );
        return;
      }
      if (message.includes("Project is inactive")) {
        postWarningOnce(
          "relay-project-inactive",
          "run",
          "The proxy project behind this tool is inactive. Reactivate the project in the StoryWorks API admin dashboard."
        );
        return;
      }
      if (message.includes("No active OpenAI API key")) {
        postWarningOnce(
          "relay-project-key-missing",
          "run",
          "This tool has no active project API key in the proxy admin dashboard."
        );
        return;
      }
      if (message.includes("token cap exceeded")) {
        postWarningOnce(
          "relay-token-cap-exceeded",
          "run",
          "BBC:SW AI project token cap was reached. Increase the cap or wait for reset."
        );
        return;
      }
      postWarningOnce(
        "relay-403",
        "run",
        "BBC:SW AI access was denied or quota was reached. Contact the StoryWorks API admin."
      );
      return;
    }
    if (
      status === 413 ||
      message.includes("(413)") ||
      message.toLowerCase().includes("request body is too large")
    ) {
      postWarningOnce(
        "relay-413",
        "run",
        "Some images are still too large for the shared relay request limit after downsampling. Crop them or reduce source resolution and retry."
      );
      return;
    }
    if (status === 429 || message.includes("(429)")) {
      postWarningOnce("relay-429", "run", "BBC:SW AI rate limit hit. Wait briefly and retry.");
    }
  }

  async function processResponseForItem(item: ProcessableItem, res: RelayResponse) {
    const node = (await figma.getNodeByIdAsync(item.nodeId)) as SceneNode | null;
    if (!node) {
      markFailure(item, "Node no longer exists");
      done += 1;
      post({ type: "run-progress", done, total, status: `Missing ${item.nodeId}` });
      return;
    }

    const altText = res.alt.trim();
    if (!altText) {
      markFailure(item, "Relay returned empty alt");
      done += 1;
      post({ type: "run-progress", done, total, status: `Empty alt ${item.nodeId}` });
      return;
    }

    const { annotationOk, fallbackLabel, annotationFailureReason } = await writeAltText(
      node,
      altText
    );
    void annotationFailureReason;
    writePluginData(node, altText, FIXED_MODEL);
    annotated += 1;

    if (!annotationOk && !warnedAnnotation) {
      warnedAnnotation = true;
      postWarning(
        "annotation-dev-mode",
        "run",
        "Unable to write annotations. Run this plugin from Dev Mode to enable annotations. A small ALT label was placed near the node as a fallback."
      );
    } else if (!annotationOk && fallbackLabel) {
      postWarning(
        "annotation-fallback-label",
        "run",
        "Annotations could not be written. A small ALT label was placed near the node as a fallback."
      );
    }

    done += 1;
    post({ type: "run-progress", done, total, status: `Processed ${item.nodeId}` });
  }

  for (const item of itemsSource) {
    if (cancelFlag || stopReason) break;
    processedIds.add(item.nodeId);
    try {
      const preparedBytes = await prepareImageForRelay(item);
      const res = await generateAltText({ ...item, imageBytes: preparedBytes }, config);
      await processResponseForItem(item, res);
    } catch (err) {
      const message = getErrorMessage(err);
      const status = getErrorStatus(err);
      postRelayWarning(message, status);
      markFailure(item, message);
      done += 1;
      post({ type: "run-progress", done, total, status: `Failed ${item.nodeId}` });
    }
  }

  if (stopReason) {
    const remaining = itemsSource.filter((i) => !processedIds.has(i.nodeId));
    for (const item of remaining) {
      markFailure(item, stopReason);
    }
    if (done < total) {
      done = total;
      post({ type: "run-progress", done, total, status: "Stopped" });
    }
  }

  if (cancelFlag) {
    const remaining = itemsSource.filter((i) => !processedIds.has(i.nodeId));
    for (const item of remaining) {
      markFailure(item, "Cancelled");
    }
  }

  lastFailed = failures;

  const summary = {
    annotated,
    failed: failures,
    skipped: [...lastReport.skipped],
  };
  post({ type: "run-complete", summary });
}

figma.ui.onmessage = async (msg: UiToPluginMessage) => {
  try {
    if (msg.type === "ui-ready") {
      await syncRelayAuthState();
      post({ type: "selection-report", report: { processable: [], skipped: [] } });
    }

    if (msg.type === "resize-ui") {
      figma.ui.resize(UI_WIDTH, clampUiHeight(msg.height));
    }

    if (msg.type === "scan-selection") {
      await refreshSelectionReport();
    }

    if (msg.type === "save-relay-token") {
      const token = validateRelayBearerToken(msg.token);
      await saveStoredRelayToken(token);
      await syncRelayAuthState();
      postWarning("auth-token-saved", "auth", "Activation token saved on this device.");
    }

    if (msg.type === "clear-relay-token") {
      await clearStoredRelayToken();
      await syncRelayAuthState();
    }

    if (msg.type === "start-generate") {
      await runGeneration(msg.onlyFailed);
    }

    if (msg.type === "stop-generate") {
      cancelFlag = true;
    }
  } catch (err) {
    console.error("[AltText] onmessage error", err);
    const message = getErrorMessage(err);

    if (msg.type === "ui-ready") {
      await syncRelayAuthState();
      postWarning("auth-ui-ready-error", "auth", message);
      return;
    }

    if (msg.type === "save-relay-token" || msg.type === "clear-relay-token") {
      await syncRelayAuthState();
      postWarning(`auth-${msg.type}-error`, "auth", message);
      return;
    }

    if (msg.type === "scan-selection") {
      postWarning("selection-scan-error", "selection", message);
      return;
    }

    post({
      type: "run-complete",
      summary: {
        annotated: 0,
        failed: [
          {
            nodeId: "PLUGIN",
            reason: `Unhandled error: ${message}`,
            label: "Plugin error",
          },
        ],
        skipped: lastReport ? lastReport.skipped : [],
      },
    });
  }
};

figma.on("selectionchange", () => {
  scheduleSelectionRefresh();
});
