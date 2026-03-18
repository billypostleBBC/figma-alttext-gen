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

export type RelayAuthState = {
  isAuthenticated: boolean;
  isExpired: boolean;
  email: string | null;
  expiresAt: string | null;
};

export type RelayLoginResponse = {
  token: string;
  expiresAt: string;
};

export type StoredRelaySession = RelayLoginResponse & {
  email: string;
};

export type UiToPluginMessage =
  | { type: "ui-ready" }
  | { type: "resize-ui"; height: number }
  | { type: "scan-selection" }
  | { type: "relay-login"; email: string; password: string }
  | { type: "relay-logout" }
  | { type: "start-generate"; onlyFailed: boolean }
  | { type: "stop-generate" };

export type PluginToUiMessage =
  | { type: "relay-auth-state"; auth: RelayAuthState }
  | { type: "selection-report"; report: SelectionReport }
  | { type: "run-start"; total: number }
  | { type: "run-progress"; done: number; total: number; status: string }
  | { type: "run-complete"; summary: RunSummary }
  | { type: "run-failed"; summary: RunSummary }
  | {
      type: "warning";
      key: string;
      scope: "auth" | "run" | "selection" | "system";
      message: string;
    };

export type RelayConfig = {
  model: string;
  sessionToken: string;
};

export type RateLimitInfo = {
  remaining?: number | null;
  limit?: number | null;
  resetSeconds?: number | null;
  source?: string;
  message?: string;
};

export type RelayResponse = {
  nodeId: string;
  alt: string;
  rate?: RateLimitInfo;
};
