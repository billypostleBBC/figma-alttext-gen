export type SkippedReason =
  | "NO_IMAGE_FILL"
  | "UNSUPPORTED_NODE"
  | "MIXED_FILLS"
  | "OTHER";

export type ProcessableItem = {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  imageBytes: Uint8Array;
  frameName?: string;
};

export type SkippedItem = {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  reason: SkippedReason;
  detail?: string;
};

export type SelectionReport = {
  processable: ProcessableItem[];
  skipped: SkippedItem[];
};

export type AltResult = {
  nodeId: string;
  alt: string;
};

export type AltFailure = {
  nodeId: string;
  reason: string;
  label?: string;
};

export type RunSummary = {
  annotated: number;
  failed: AltFailure[];
  skipped: SkippedItem[];
};

export type UiToPluginMessage =
  | { type: "ui-ready" }
  | { type: "scan-selection" }
  | { type: "save-api-key"; apiKey: string }
  | { type: "validate-api-key"; apiKey: string; model: string }
  | { type: "reset-api-key" }
  | { type: "start-generate"; model: string; onlyFailed: boolean }
  | { type: "stop-generate" };

export type PluginToUiMessage =
  | { type: "selection-report"; report: SelectionReport }
  | { type: "api-key-status"; saved: boolean; valid: boolean }
  | { type: "cooldown-status"; untilDate: string | null }
  | { type: "run-start"; total: number }
  | { type: "run-progress"; done: number; total: number; status: string }
  | { type: "run-complete"; summary: RunSummary }
  | { type: "run-failed"; summary: RunSummary }
  | { type: "warning"; message: string };

export type GeminiConfig = {
  apiKey: string;
  model: string;
};

export type RateLimitInfo = {
  remaining?: number | null;
  limit?: number | null;
  resetSeconds?: number | null;
  source?: string;
  message?: string;
};

export type GeminiResponse = {
  nodeId: string;
  alt: string;
  rate?: RateLimitInfo;
};
