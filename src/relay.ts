import {
  ProcessableItem,
  RateLimitInfo,
  RelayConfig,
  RelayLoginResponse,
  RelayResponse,
} from "./types";

declare const RELAY_BASE_URL: string;

const RELAY_BASE_URL_PLACEHOLDER = "__RELAY_URL_NOT_CONFIGURED__";
const DEFAULT_TIMEOUT_MS = 25000;
const RETRYABLE_STATUS = new Set([429, 503]);
const PER_IMAGE_OUTPUT_TOKENS = 512;
export const MAX_IMAGE_BYTES = 1_500_000;
const MAX_BASE64_CHARS = Math.ceil((MAX_IMAGE_BYTES * 4) / 3);

export const IGNORE_NAMES = [
  "BackgroundImage",
  "Image/Video",
  "Image",
  "Article Image",
  "Frame",
  "Frame 1",
  "Frame 2",
  "Rectangle",
  "Rectangle 1",
];

type RelayUrls = {
  authLoginUrl: string;
  responsesUrl: string;
};

type RateAwareError = Error & {
  rateInfo?: RateLimitInfo | null;
  status?: number;
};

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
      authLoginUrl: `${origin}/v1/auth/login`,
      responsesUrl: normalized,
    };
  }

  throw new Error(
    "Relay URL must be the full relay responses URL, for example https://relay.example.com/v1/tools/alt-text-generator-relay/responses."
  );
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
      lastError = err;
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

function buildPrompt(item: ProcessableItem, ignoreNames: string[]): string {
  const name = item.nodeName && !ignoreNames.includes(item.nodeName) ? item.nodeName : "";
  const frame = item.frameName && !ignoreNames.includes(item.frameName) ? item.frameName : "";

  const contextParts = [];
  if (name) contextParts.push(`nodeName: ${name}`);
  if (frame) contextParts.push(`frameName: ${frame}`);

  const context = contextParts.length ? `Context: ${contextParts.join(", ")}.` : "";
  const ignoreLine = `ignoreNames: ${JSON.stringify(ignoreNames)}. If nodeName or frameName is in this list, ignore it.`;
  const baseLines = [
    "You are generating short, plain alt text for a design image.",
    "Think of reading the page aloud over the phone: describe purpose or function, not visuals.",
    `nodeId: ${item.nodeId}`,
    context,
    ignoreLine,
    "Constraints:",
    "- alt must be a single sentence",
    "- alt must be 8-12 words minimum and rich in detail",
    "- include key subject, action, and context",
    "- aim for 80-125 characters",
    "- minimum 30-40 characters",
    "- maximum about 250 characters",
    "- no formatting, no quotes inside the alt",
    "- put the most important information first",
    "- keep it concise; if it needs more than a short phrase/sentence, it is too long",
    "- use punctuation for clarity",
    "- avoid words like 'image', 'picture', or 'icon' unless needed for disambiguation",
    "- for logos, use '<Brand> logo'",
    "- for icons, ensure the meaning or action is clear without nearby text",
  ];

  return [...baseLines, "Return only the alt text. Do not include JSON or markdown."]
    .filter(Boolean)
    .join("\n");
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

function buildRelayLoginError(status: number, body: string, headers: Headers): RateAwareError {
  const { baseMessage, parsed } = getRelayErrorBaseMessage(body);
  const retryAfterSeconds =
    parseRetryAfter(headers) ??
    (typeof parsed?.details?.retryAfterSeconds === "number"
      ? parsed.details.retryAfterSeconds
      : null);

  const error = new Error(baseMessage) as RateAwareError;
  error.status = status;

  if (status === 400) {
    error.message = "Relay login request was invalid. Enter your BBC email and relay password.";
    return error;
  }

  if (status === 401) {
    error.message = "Relay login failed. Use your BBC email and the shared relay password.";
    return error;
  }

  if (status === 429) {
    error.message =
      retryAfterSeconds != null
        ? `Relay login is temporarily rate limited. Retry in about ${retryAfterSeconds}s.`
        : "Relay login is temporarily rate limited. Retry shortly.";
    return error;
  }

  error.message = `Relay login failed (${status}): ${baseMessage}`;
  return error;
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
    error.message = "Relay session is missing, invalid, or expired (401). Sign in again.";
    return error;
  }

  if (status === 403) {
    if (code === "token_cap_exceeded") {
      error.message =
        "Relay quota reached (403 token cap exceeded). Try later or contact the API admin.";
    } else {
      error.message =
        "Relay access denied (403). Ensure proxy project key and permissions are active.";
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

  error.message = `Relay error ${status}: ${baseMessage}`;
  return error;
}

export async function loginToRelay(
  email: string,
  password: string
): Promise<RelayLoginResponse> {
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedPassword = password.trim();
  if (!trimmedEmail || !trimmedPassword) {
    throw new Error("Relay login requires both email and password.");
  }

  const { authLoginUrl } = resolveRelayUrls();
  const res = await fetchWithRetry(
    authLoginUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: trimmedEmail,
        password: trimmedPassword,
      }),
    },
    1
  );

  if (!res.ok) {
    const text = await res.text();
    throw buildRelayLoginError(res.status, text, res.headers);
  }

  const data = await res.json().catch(() => null);
  const token = maybeString(data?.token);
  const expiresAt = maybeString(data?.expiresAt);
  const expiresAtMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;

  if (!token || !token.startsWith("st.")) {
    throw new Error("Relay login returned an invalid session token.");
  }
  if (!expiresAt || Number.isNaN(expiresAtMs)) {
    throw new Error("Relay login returned an invalid session expiry.");
  }

  return { token, expiresAt };
}

export async function generateAltText(
  item: ProcessableItem,
  config: RelayConfig
): Promise<RelayResponse> {
  assertImagePayloadSize(item.imageBytes);

  const imageBase64 = bytesToBase64(item.imageBytes);
  const prompt = buildPrompt(item, IGNORE_NAMES);
  const { responsesUrl } = resolveRelayUrls();

  const body = {
    model: config.model,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: prompt },
          { type: "input_image", image_url: `data:image/png;base64,${imageBase64}` },
        ],
      },
    ],
    temperature: 0,
    max_output_tokens: PER_IMAGE_OUTPUT_TOKENS,
  };

  const res = await fetchWithRetry(
    responsesUrl,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.sessionToken}`,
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
