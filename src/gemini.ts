/*
Notes:
- The UI provides a field to paste the Gemini API key.
- When the user clicks "Save & Validate", the key is saved in figma.clientStorage
  under the key "geminiApiKey" and a validation flag is stored in "geminiApiKeyValid".
*/
import { GeminiConfig, GeminiResponse, ProcessableItem, RateLimitInfo } from "./types";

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

function bytesToBase64(bytes: Uint8Array): string {
  // Prefer Figma's base64 encoder when available to avoid missing btoa in some runtimes.
  const figmaAny = typeof figma !== "undefined" ? (figma as unknown as { base64Encode?: (b: Uint8Array) => string }) : null;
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
        let backoff = 500 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        if (res.status === 429) {
          const retryAfter = res.headers.get("retry-after");
          const retryAfterSeconds = retryAfter ? Number(retryAfter) : NaN;
          if (!Number.isNaN(retryAfterSeconds) && retryAfterSeconds > 0) {
            backoff = retryAfterSeconds * 1000;
          }
        }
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

  return [
    ...baseLines,
    "Return only the alt text. Do not include JSON or markdown.",
  ]
    .filter(Boolean)
    .join("\n");
}

function extractResponseText(data: any): string | null {
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  if (Array.isArray(parts)) {
    const textParts = parts
      .map((p: any) => (typeof p?.text === "string" ? p.text : ""))
      .filter(Boolean);
    if (textParts.length > 0) {
      return textParts.join("");
    }
  }

  const directText = candidate?.content?.text;
  if (typeof directText === "string" && directText.trim()) return directText;

  const topText = data?.text;
  if (typeof topText === "string" && topText.trim()) return topText;

  return null;
}

export async function validateApiKey(config: GeminiConfig): Promise<boolean> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent?key=${config.apiKey}`;

  const body = {
    contents: [
      {
        parts: [{ text: "Return only the text: ok" }],
      },
    ],
  };

  const res = await fetchWithRetry(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    1
  );

  return res.ok;
}

export async function generateAltText(
  item: ProcessableItem,
  config: GeminiConfig
): Promise<GeminiResponse> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent?key=${config.apiKey}`;

  assertImagePayloadSize(item.imageBytes);
  const imageBase64 = bytesToBase64(item.imageBytes);
  const prompt = buildPrompt(item, IGNORE_NAMES);

  const body = {
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: "image/png",
              data: imageBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: PER_IMAGE_OUTPUT_TOKENS,
    },
  };

  const res = await fetchWithRetry(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    3
  );

  if (!res.ok) {
    const rateInfo = extractRateLimitInfo(res.headers);
    const text = await res.text();
    if (res.status === 429) {
      const retryAfterSeconds = parseRetryAfter(res.headers);
      const retryDelay = parseRetryDelaySeconds(text);
      const errorMessage = extractErrorMessage(text);
      const resetSeconds = retryAfterSeconds ?? retryDelay ?? rateInfo?.resetSeconds ?? null;
      const rateError = new Error(
        retryDelay
          ? `Gemini rate limit exceeded. Retry in ${retryDelay}s.`
          : "Gemini rate limit exceeded. Please wait and retry."
      );
      const mergedRateInfo: RateLimitInfo | null =
        rateInfo || resetSeconds != null
          ? {
              ...rateInfo,
              resetSeconds,
              source: retryAfterSeconds ? "retry-after" : rateInfo?.source,
              message: errorMessage ?? rateInfo?.message,
            }
          : null;
      if (!mergedRateInfo && errorMessage) {
        (rateError as { rateInfo?: RateLimitInfo | null }).rateInfo = {
          message: errorMessage,
          source: "error-message",
        };
      } else {
        (rateError as { rateInfo?: RateLimitInfo | null }).rateInfo = mergedRateInfo;
      }
      if (retryDelay) {
        throw rateError;
      }
      throw rateError;
    }
    throw new Error(`Gemini error ${res.status}: ${text}`);
  }

  const rateInfo = extractRateLimitInfo(res.headers);
  const data = await res.json();
  const text = extractResponseText(data);
  if (typeof text !== "string") {
    const finishReason = data?.candidates?.[0]?.finishReason;
    console.warn("[Gemini] Missing text in response", {
      nodeId: item.nodeId,
      finishReason,
      raw: data,
    });
    throw new Error(
      `Gemini response missing text${finishReason ? ` (finishReason: ${finishReason})` : ""}`
    );
  }

  const alt = normalizeAltText(text);
  if (!alt) {
    const snippet = text.slice(0, 200).replace(/\s+/g, " ").trim();
    throw new Error(`Gemini response was empty: ${snippet || "empty"}`);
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

function safeJsonParse(text: string): GeminiResponse {
  const cleaned = text
    .replace(/^\uFEFF/, "") // drop BOM
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");

  try {
    return JSON.parse(cleaned);
  } catch {
    // Remove trailing commas before } or ]
    const noTrailingCommas = cleaned.replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(noTrailingCommas);
    } catch {
      const snippet = cleaned.slice(0, 300).replace(/\s+/g, " ").trim();
      throw new Error(`Gemini response was not valid JSON: ${snippet || "empty"}`);
    }
  }
}

function safeJsonParseAny(text: string): unknown {
  const cleaned = text
    .replace(/^\uFEFF/, "") // drop BOM
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");

  try {
    return JSON.parse(cleaned);
  } catch {
    const noTrailingCommas = cleaned.replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(noTrailingCommas);
    } catch {
      const snippet = cleaned.slice(0, 300).replace(/\s+/g, " ").trim();
      throw new Error(`Gemini response was not valid JSON: ${snippet || "empty"}`);
    }
  }
}

function parseRetryDelaySeconds(text: string): number | null {
  try {
    const data = JSON.parse(text);
    const retryInfo = data?.error?.details?.find?.(
      (d: any) => d?.["@type"] === "type.googleapis.com/google.rpc.RetryInfo"
    );
    const delay = retryInfo?.retryDelay;
    if (typeof delay === "string") {
      const match = delay.match(/(\d+(?:\.\d+)?)s/);
      if (match) return Math.ceil(Number(match[1]));
    }
  } catch {
    // fall through to regex
  }

  const match = text.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  if (match) return Math.ceil(Number(match[1]));
  return null;
}

function extractErrorMessage(text: string): string | null {
  try {
    const data = JSON.parse(text);
    const message = data?.error?.message;
    return typeof message === "string" && message.trim() ? message.trim() : null;
  } catch {
    return null;
  }
}
