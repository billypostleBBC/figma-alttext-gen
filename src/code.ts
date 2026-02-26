import {
  AltFailure,
  GeminiConfig,
  GeminiResponse,
  PluginToUiMessage,
  ProcessableItem,
  RateLimitInfo,
  SelectionReport,
  UiToPluginMessage,
} from "./types";
import {
  clearApiKey,
  clearCooldownUntilDate,
  getApiKey,
  getApiKeyValid,
  getCooldownUntilDate,
  getModel,
  setApiKey,
  setApiKeyValid,
  setCooldownUntilDate,
  setModel,
} from "./storage";
import { generateAltText, MAX_IMAGE_BYTES, validateApiKey } from "./gemini";
import { writeAltText, writePluginData } from "./annotate";

figma.showUI(__html__, { width: 420, height: 640, themeColors: true });

let lastReport: SelectionReport | null = null;
let lastFailed: AltFailure[] = [];
let cancelFlag = false;
let warnedAnnotation = false;
let selectionRefreshTimer: number | null = null;
let selectionRefreshInFlight = false;
let selectionRefreshQueued = false;

function post(message: PluginToUiMessage) {
  figma.ui.postMessage(message);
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

      // @ts-expect-error fills is a union with figma.mixed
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
        detail: String(err),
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

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTomorrowDateKey(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return toDateKey(date);
}

function isCooldownActive(untilDate: string | null): boolean {
  if (!untilDate) return false;
  const today = toDateKey(new Date());
  return today < untilDate;
}

const DOWNSAMPLE_INITIAL_LONG_EDGE = 1600;
const DOWNSAMPLE_MIN_LONG_EDGE = 768;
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

function buildPngExportSettings(
  dimensions: { width: number; height: number } | null,
  longEdge: number
): ExportSettingsImage {
  if (!dimensions) {
    return {
      format: "PNG",
      constraint: { type: "WIDTH", value: longEdge },
    };
  }
  const useWidth = dimensions.width >= dimensions.height;
  return {
    format: "PNG",
    constraint: { type: useWidth ? "WIDTH" : "HEIGHT", value: longEdge },
  };
}

function formatMb(bytes: number): string {
  return (bytes / 1_000_000).toFixed(2);
}

async function prepareImageForGemini(item: ProcessableItem): Promise<Uint8Array> {
  if (item.imageBytes.length <= MAX_IMAGE_BYTES) {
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
        lastBytes = await node.exportAsync(buildPngExportSettings(dimensions, clampedLongEdge));
      } catch (err) {
        throw new Error(`Unable to downsample image: ${String(err)}`);
      }
      if (lastBytes.length <= MAX_IMAGE_BYTES) {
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

  throw new Error(
    `Image payload exceeds limit after downsampling (${formatMb(lastBytes.length)}MB > 1.5MB). Reduce source size or crop image.`
  );
}

async function runGeneration(model: string, onlyFailed: boolean) {
  if (!lastReport) return;

  const apiKey = await getApiKey();
  if (!apiKey) return;

  const cooldownUntil = await getCooldownUntilDate();
  if (isCooldownActive(cooldownUntil)) {
    post({ type: "cooldown-status", untilDate: cooldownUntil });
    post({
      type: "warning",
      message: "Rate limit hit. Please wait until tomorrow to generate again.",
    });
    return;
  }

  const itemsSource = onlyFailed
    ? lastReport.processable.filter((p) => lastFailed.find((f) => f.nodeId === p.nodeId))
    : lastReport.processable;

  const total = itemsSource.length;
  post({ type: "run-start", total });

  cancelFlag = false;
  const config: GeminiConfig = { apiKey, model };

  const failures: AltFailure[] = [];
  let annotated = 0;
  let done = 0;
  let warnedDownsampled = false;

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

  async function handleRateStatusFromError(err: unknown) {
    const rateInfo = (err as { rateInfo?: RateLimitInfo | null })?.rateInfo ?? null;
    const message = err instanceof Error ? err.message : String(err);
    const looksRateLimited =
      message.toLowerCase().includes("rate limit") || message.includes("429");
    if (rateInfo || looksRateLimited) {
      const untilDate = getTomorrowDateKey();
      await setCooldownUntilDate(untilDate);
      post({ type: "cooldown-status", untilDate });
      cancelFlag = true;
    }
    return { rateInfo, looksRateLimited, message };
  }

  async function processResponseForItem(item: ProcessableItem, res: GeminiResponse) {
    const node = (await figma.getNodeByIdAsync(item.nodeId)) as SceneNode | null;
    if (!node) {
      markFailure(item, "Node no longer exists");
      done += 1;
      post({ type: "run-progress", done, total, status: `Missing ${item.nodeId}` });
      return;
    }

    const altText = res.alt.trim();
    if (!altText) {
      markFailure(item, "Gemini returned empty alt");
      done += 1;
      post({ type: "run-progress", done, total, status: `Empty alt ${item.nodeId}` });
      return;
    }

    const { annotationOk, fallbackLabel, annotationFailureReason } = await writeAltText(
      node,
      altText
    );
    void annotationFailureReason;
    writePluginData(node, altText, model);
    annotated += 1;

    if (!annotationOk && !warnedAnnotation) {
      warnedAnnotation = true;
      post({
        type: "warning",
        message:
          "Unable to write annotations. Run this plugin from Dev Mode to enable annotations. A small ALT label was placed near the node as a fallback.",
      });
    } else if (!annotationOk && fallbackLabel) {
      post({
        type: "warning",
        message:
          "Annotations could not be written. A small ALT label was placed near the node as a fallback.",
      });
    }

    done += 1;
    post({ type: "run-progress", done, total, status: `Processed ${item.nodeId}` });
  }

  for (const item of itemsSource) {
    if (cancelFlag) break;
    processedIds.add(item.nodeId);
    try {
      const preparedBytes = await prepareImageForGemini(item);
      if (!warnedDownsampled && preparedBytes !== item.imageBytes) {
        warnedDownsampled = true;
        post({
          type: "warning",
          message: "Some large images were downsampled before generation for reliability.",
        });
      }
      const res = await generateAltText({ ...item, imageBytes: preparedBytes }, config);
      await processResponseForItem(item, res);
    } catch (err) {
      const { message } = await handleRateStatusFromError(err);
      markFailure(item, message);
      done += 1;
      post({ type: "run-progress", done, total, status: `Failed ${item.nodeId}` });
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
      const apiKey = await getApiKey();
      const valid = await getApiKeyValid();
      const model = (await getModel()) || "gemini-2.5-flash";
      let cooldownUntil = await getCooldownUntilDate();
      if (!isCooldownActive(cooldownUntil)) {
        await clearCooldownUntilDate();
        cooldownUntil = null;
      }
      post({ type: "api-key-status", saved: Boolean(apiKey), valid: Boolean(valid) });
      post({ type: "cooldown-status", untilDate: cooldownUntil });
      post({ type: "selection-report", report: { processable: [], skipped: [] } });
      if (model) {
        // persist default
        await setModel(model);
      }
    }

    if (msg.type === "scan-selection") {
      await refreshSelectionReport();
    }

    if (msg.type === "save-api-key") {
      await setApiKey(msg.apiKey);
      await setApiKeyValid(false);
      await clearCooldownUntilDate();
      post({ type: "api-key-status", saved: true, valid: false });
      post({ type: "cooldown-status", untilDate: null });
    }

    if (msg.type === "validate-api-key") {
      const config: GeminiConfig = { apiKey: msg.apiKey, model: msg.model };
      const valid = await validateApiKey(config);
      await setApiKey(msg.apiKey);
      await setApiKeyValid(valid);
      await setModel(msg.model);
      await clearCooldownUntilDate();
      post({ type: "api-key-status", saved: true, valid });
      post({ type: "cooldown-status", untilDate: null });
    }

    if (msg.type === "reset-api-key") {
      await clearApiKey();
      await clearCooldownUntilDate();
      post({ type: "api-key-status", saved: false, valid: false });
      post({ type: "cooldown-status", untilDate: null });
    }

    if (msg.type === "start-generate") {
      const model = msg.model || "gemini-2.5-flash";
      await setModel(model);
      await runGeneration(model, msg.onlyFailed);
    }

    if (msg.type === "stop-generate") {
      cancelFlag = true;
    }
  } catch (err) {
    console.error("[AltText] onmessage error", err);
    post({
      type: "run-complete",
      summary: {
        annotated: 0,
        failed: [
          {
            nodeId: "PLUGIN",
            reason: `Unhandled error: ${String(err)}`,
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
