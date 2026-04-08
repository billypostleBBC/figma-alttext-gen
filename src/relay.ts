import {
  ProcessableItem,
  RateLimitInfo,
  RelayConfig,
  RelayResponse,
} from "./types";
import { ALT_TEXT_SYSTEM_PROMPT, ALT_TEXT_USER_PROMPT } from "./altTextPrompt";

declare const RELAY_BASE_URL: string;

const RELAY_BASE_URL_PLACEHOLDER = "__RELAY_URL_NOT_CONFIGURED__";
const DEFAULT_TIMEOUT_MS = 25000;
const RETRYABLE_STATUS = new Set([429, 503]);
const PER_IMAGE_OUTPUT_TOKENS = 120;
export const MAX_IMAGE_BYTES = 1_500_000;
export const MAX_RELAY_REQUEST_BODY_BYTES = 950_000;
const MAX_BASE64_CHARS = Math.ceil((MAX_IMAGE_BYTES * 4) / 3);

type RelayUrls = {
  responsesUrl: string;
};

type RateAwareError = Error & {
  rateInfo?: RateLimitInfo | null;
  status?: number;
};

function stringifyUnknown(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message || value.name;
  if (value && typeof value === "object") {
    const message =
      (value as { message?: unknown }).message ||
      (value as { error?: { message?: unknown } }).error?.message ||
      (value as { details?: { message?: unknown } }).details?.message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function normalizeFetchError(error: unknown, url: string): Error {
  const raw = stringifyUnknown(error).trim();
  const message = raw || "Unknown network error";
  const lower = message.toLowerCase();

  if (
    lower.includes("failed to fetch") ||
    lower.includes("load failed") ||
    lower.includes("networkerror") ||
    lower.includes("cors")
  ) {
    return new Error(
      `Relay request could not reach ${url}. If the browser console shows a CORS or preflight error, the relay must allow OPTIONS and return Access-Control-Allow-Origin plus Access-Control-Allow-Headers for Authorization and Content-Type.`
    );
  }

  return new Error(message);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readHeader(headers: Headers | null | undefined, names: string[]): string | null {
  if (!headers) return null;
  for (const name of names) {
    const value = headers.get(name);
    if (value) return value;
  }
  return null;
}

function parseHeaderNumber(value: string | null): number | null {
  if (!value) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function parseResetSeconds(value: string | null): number | null {
  if (!value) return null;
  const numeric = parseHeaderNumber(value);
  if (numeric === null) return null;
  if (numeric > 1_000_000_000) {
    const nowSec = Math.floor(Date.now() / 1000);
    return Math.max(0, Math.round(numeric - nowSec));
  }
  return Math.max(0, Math.round(numeric));
}

function parseRetryAfter(headers: Headers | null | undefined): number | null {
  const retryAfter = readHeader(headers, ["retry-after"]);
  if (!retryAfter) return null;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
  const dateMs = Date.parse(retryAfter);
  if (Number.isNaN(dateMs)) return null;
  const deltaSeconds = Math.round((dateMs - Date.now()) / 1000);
  return Math.max(0, deltaSeconds);
}

function extractRateLimitInfo(headers: Headers | null | undefined): RateLimitInfo | null {
  const remaining = parseHeaderNumber(
    readHeader(headers, [
      "x-ratelimit-remaining",
      "x-ratelimit-remaining-requests",
      "x-ratelimit-requests-remaining",
    ])
  );
  const limit = parseHeaderNumber(
    readHeader(headers, ["x-ratelimit-limit", "x-ratelimit-limit-requests"])
  );
  const resetSeconds = parseResetSeconds(
    readHeader(headers, ["x-ratelimit-reset", "x-ratelimit-reset-requests"])
  );

  if (remaining === null && limit === null && resetSeconds === null) {
    return null;
  }

  return {
    remaining,
    limit,
    resetSeconds,
    source: "headers",
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  const figmaAny =
    typeof figma !== "undefined"
      ? (figma as unknown as { base64Encode?: (b: Uint8Array) => string })
      : null;
  if (figmaAny?.base64Encode) {
    return figmaAny.base64Encode(bytes);
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  if (typeof btoa !== "function") {
    throw new Error("Base64 encoding not available (btoa missing)");
  }
  return btoa(binary);
}

function formatMb(bytes: number): string {
  return (bytes / 1_000_000).toFixed(2);
}

function measureUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return unescape(encodeURIComponent(text)).length;
}

function extractOrigin(url: string): string {
  const match = url.match(/^(https?:\/\/[^/]+)/i);
  if (!match || !match[1]) {
    throw new Error(`Relay URL is invalid: ${url}`);
  }
  return match[1];
}

function resolveRelayUrls(): RelayUrls {
  const configured =
    typeof RELAY_BASE_URL === "string" && RELAY_BASE_URL.trim()
      ? RELAY_BASE_URL.trim()
      : RELAY_BASE_URL_PLACEHOLDER;

  if (configured.includes("__")) {
    throw new Error(
      "Relay URL is not configured. Rebuild with RELAY_BASE_URL set to your backend relay."
    );
  }

  // Figma plugin runtime can be missing URL parsing APIs; keep validation explicit.
  if (!/^https?:\/\//i.test(configured)) {
    throw new Error(`Relay URL is invalid: ${configured}`);
  }

  const withoutScheme = configured.replace(/^https?:\/\//i, "");
  if (!withoutScheme || withoutScheme.startsWith("/") || withoutScheme.startsWith(".")) {
    throw new Error(`Relay URL is invalid: ${configured}`);
  }

  const normalized = configured.replace(/\/+$/, "");
  const origin = extractOrigin(normalized);

  if (/\/v1\/tools\/[^/]+\/responses$/i.test(normalized) || /\/responses$/i.test(normalized)) {
    return {
      responsesUrl: normalized,
    };
  }

  throw new Error(
    "Relay URL must be the full relay responses URL, for example https://jcarmqwi6v.eu-west-2.awsapprunner.com/v1/tools/alt-text-gen/responses."
  );
}

export function validateRelayBearerToken(token: string): string {
  const trimmed = String(token || "").trim();
  if (!trimmed) {
    throw new Error("Activation token is required.");
  }
  if (!/^rt\./.test(trimmed)) {
    throw new Error("Activation token is invalid. Expected an rt.* relay token.");
  }
  return trimmed;
}

export function assertImagePayloadSize(bytes: Uint8Array): void {
  const byteLength = bytes.length;
  const estimatedBase64Chars = Math.ceil((byteLength * 4) / 3);
  if (byteLength <= MAX_IMAGE_BYTES && estimatedBase64Chars <= MAX_BASE64_CHARS) {
    return;
  }
  throw new Error(
    `Image payload exceeds limit after downsampling (${formatMb(byteLength)}MB > 1.5MB). Reduce source size or crop image.`
  );
}

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  retries: number
): Promise<Response> {
  let attempt = 0;
  let lastError: unknown = null;

  while (attempt <= retries) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const optionsSansSignal = "signal" in options ? { ...options, signal: undefined } : options;
    if (controller) {
      timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    }

    try {
      const fetchPromise = controller
        ? fetch(url, { ...options, signal: controller.signal })
        : fetch(url, optionsSansSignal);
      const res = controller
        ? await fetchPromise
        : await Promise.race([
            fetchPromise,
            new Promise<never>((_, reject) => {
              timeoutId = setTimeout(
                () => reject(new Error("Request timed out")),
                DEFAULT_TIMEOUT_MS
              );
            }),
          ]);

      if (timeoutId) clearTimeout(timeoutId);

      if (RETRYABLE_STATUS.has(res.status) && attempt < retries) {
        const retryAfterSeconds = parseRetryAfter(res.headers);
        const backoff =
          retryAfterSeconds != null
            ? retryAfterSeconds * 1000
            : 500 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await sleep(backoff);
        attempt += 1;
        continue;
      }

      return res;
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      lastError = normalizeFetchError(err, url);
      if (attempt < retries) {
        const backoff = 500 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await sleep(backoff);
        attempt += 1;
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error("Unknown fetch error");
}

function buildResponsesRequestBody(model: string, imageBase64: string) {
  return {
    model,
    instructions: ALT_TEXT_SYSTEM_PROMPT,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: ALT_TEXT_USER_PROMPT },
          { type: "input_image", image_url: `data:image/png;base64,${imageBase64}` },
        ],
      },
    ],
    max_output_tokens: PER_IMAGE_OUTPUT_TOKENS,
  };
}

export function estimateRelayRequestBodyBytes(bytes: Uint8Array, model: string): number {
  const imageBase64 = bytesToBase64(bytes);
  const body = buildResponsesRequestBody(model, imageBase64);
  return measureUtf8Bytes(JSON.stringify(body));
}

function maybeString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function extractResponseText(data: any): string | null {
  const direct = maybeString(data?.output_text);
  if (direct) return direct;

  const output = data?.output;
  if (Array.isArray(output)) {
    const parts: string[] = [];
    for (const item of output) {
      const content = item?.content;
      if (!Array.isArray(content)) continue;
      for (const chunk of content) {
        const text = maybeString(chunk?.text) || maybeString(chunk?.output_text);
        if (text) parts.push(text);
      }
    }
    if (parts.length > 0) return parts.join(" ");
  }

  const nested = data?.response;
  if (nested && nested !== data) {
    const nestedText = extractResponseText(nested);
    if (nestedText) return nestedText;
  }

  return null;
}

function safeJsonParse(text: string): any | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function getRelayErrorBaseMessage(body: string): {
  baseMessage: string;
  code?: string;
  parsed: any | null;
} {
  const parsed = safeJsonParse(body);
  const baseMessage =
    (typeof parsed?.message === "string" && parsed.message) ||
    (typeof parsed?.error?.message === "string" && parsed.error.message) ||
    body ||
    "Unknown relay error";
  const code = (parsed?.error as string | undefined) || (parsed?.code as string | undefined);

  return { baseMessage, code, parsed };
}

function buildRelayError(status: number, body: string, headers: Headers): RateAwareError {
  const { baseMessage, code, parsed } = getRelayErrorBaseMessage(body);
  const retryAfterSeconds =
    parseRetryAfter(headers) ??
    (typeof parsed?.details?.retryAfterSeconds === "number"
      ? parsed.details.retryAfterSeconds
      : null);

  const error = new Error(baseMessage) as RateAwareError;
  const rateInfo = extractRateLimitInfo(headers);
  error.status = status;

  if (status === 401) {
    error.message =
      "Relay token is missing, invalid, revoked, or expired (401). Enter a valid activation token and try again.";
    return error;
  }

  if (status === 403) {
    if (code === "token_cap_exceeded") {
      error.message =
        "Relay quota reached (403 token cap exceeded). Try later or contact the API admin.";
    } else if (baseMessage === "Tool is inactive") {
      error.message = "Relay access denied (403). Tool is inactive in the proxy admin dashboard.";
    } else if (baseMessage === "Project is inactive") {
      error.message =
        "Relay access denied (403). Project is inactive in the proxy admin dashboard.";
    } else if (baseMessage === "No active API key for project") {
      error.message =
        "Relay access denied (403). No active OpenAI API key is set for the project.";
    } else {
      error.message = `Relay access denied (403). ${baseMessage}`;
    }
    return error;
  }

  if (status === 429) {
    error.message =
      retryAfterSeconds != null
        ? `Relay rate limit exceeded (429). Retry in about ${retryAfterSeconds}s.`
        : "Relay rate limit exceeded (429). Retry shortly.";
    error.rateInfo = {
      ...rateInfo,
      resetSeconds: retryAfterSeconds ?? rateInfo?.resetSeconds ?? null,
      source: retryAfterSeconds != null ? "retry-after" : rateInfo?.source,
      message: baseMessage,
    };
    return error;
  }

  if (status === 502) {
    const upstreamStatus =
      typeof parsed?.details?.status === "number" ? parsed.details.status : null;
    const upstreamMessage =
      maybeString(parsed?.details?.upstream?.error?.message) ||
      maybeString(parsed?.details?.upstream?.message) ||
      maybeString(parsed?.details?.upstream?.error?.code);
    const upstreamCode =
      maybeString(parsed?.details?.upstream?.error?.code) ||
      maybeString(parsed?.details?.upstream?.code);
    const normalizedUpstreamMessage = upstreamMessage ? upstreamMessage.toLowerCase() : "";
    const missingModelRequestScope =
      normalizedUpstreamMessage.includes("missing scopes: model.request") ||
      normalizedUpstreamMessage.includes("missing scope: model.request");
    const insufficientPermissions =
      normalizedUpstreamMessage.includes("insufficient permissions") ||
      upstreamCode === "insufficient_permissions";

    if (baseMessage.toLowerCase().includes("openai request failed")) {
      if (upstreamStatus === 401 && missingModelRequestScope) {
        error.message =
          "Relay upstream failed (502). The OpenAI project key is missing required scopes. Set Model capabilities to Request and Responses API to Write, or use an unrestricted project key.";
        return error;
      }
      if (upstreamStatus === 401 && insufficientPermissions) {
        error.message =
          "Relay upstream failed (502). The OpenAI project key or its owning project role does not allow model requests. Verify Model capabilities=Request, Responses API=Write, and that the key owner is a Project Member or Owner.";
        return error;
      }
      const upstreamDetail = [upstreamStatus ? `OpenAI ${upstreamStatus}` : null, upstreamMessage]
        .filter(Boolean)
        .join(": ");
      error.message = upstreamDetail
        ? `Relay upstream failed (502). ${upstreamDetail}`
        : "Relay upstream failed (502). Check the admin-side provider key or proxy credentials and retry.";
    } else {
      error.message = `Relay upstream failed (502). Check proxy/provider configuration and retry. ${baseMessage}`;
    }
    return error;
  }

  error.message = `Relay error ${status}: ${baseMessage}`;
  return error;
}

export async function generateAltText(
  item: ProcessableItem,
  config: RelayConfig
): Promise<RelayResponse> {
  assertImagePayloadSize(item.imageBytes);

  const imageBase64 = bytesToBase64(item.imageBytes);
  const { responsesUrl } = resolveRelayUrls();
  const body = buildResponsesRequestBody(config.model, imageBase64);

  const res = await fetchWithRetry(
    responsesUrl,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.bearerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    2
  );

  if (!res.ok) {
    const text = await res.text();
    throw buildRelayError(res.status, text, res.headers);
  }

  const rateInfo = extractRateLimitInfo(res.headers);
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== "object") {
    throw new Error("Relay returned an invalid JSON response.");
  }

  const text = extractResponseText(data);
  if (!text) {
    throw new Error("Relay response missing text output.");
  }

  const alt = normalizeAltText(text);
  if (!alt) {
    const snippet = text.slice(0, 200).replace(/\s+/g, " ").trim();
    throw new Error(`Relay response was empty: ${snippet || "empty"}`);
  }

  return { nodeId: item.nodeId, alt: alt.trim(), rate: rateInfo || undefined };
}

function unescapeJsonString(value: string): string {
  return value
    .replace(/\\n/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\r/g, " ")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\");
}

function trimToWordBoundary(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  const lastSpace = trimmed.lastIndexOf(" ");
  if (lastSpace <= 0) return trimmed.replace(/[^\w]+$/g, "").trim();
  return trimmed.slice(0, lastSpace).replace(/[^\w]+$/g, "").trim();
}

function extractAltFromText(text: string): string | null {
  const match = text.match(/"alt"\s*:\s*"/i);
  if (!match || match.index == null) return null;
  let idx = match.index + match[0].length;
  let escape = false;
  for (; idx < text.length; idx += 1) {
    const ch = text[idx];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === "\\") {
      escape = true;
      continue;
    }
    if (ch === '"') {
      const raw = text.slice(match.index + match[0].length, idx);
      return unescapeJsonString(raw).trim();
    }
  }

  const raw = text.slice(match.index + match[0].length);
  const cleaned = unescapeJsonString(raw);
  return trimToWordBoundary(cleaned);
}

function normalizeAltText(text: string): string | null {
  if (!text) return null;
  const fenced = text.match(/```(?:text|json)?\s*([\s\S]*?)\s*```/i);
  const cleaned = (fenced && fenced[1] ? fenced[1] : text)
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
    .trim();

  if (!cleaned) return null;

  const fromJson = extractAltFromText(cleaned);
  if (fromJson) return fromJson.trim();

  let alt = cleaned;
  alt = alt.replace(/^"(.+)"$/, "$1").replace(/^`(.+)`$/, "$1").trim();
  alt = alt
    .replace(/^alt\s*text\s*:\s*/i, "")
    .replace(/^alt\s*:\s*/i, "")
    .replace(/^here(?:'|’)?s\s+your\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "")
    .replace(/^here\s+is\s+your\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "")
    .replace(/^here(?:'|’)?s\s+the\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "")
    .replace(/^here\s+is\s+the\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "")
    .trim();
  if (!alt) return null;
  return alt;
}
