// AUTO-GENERATED. DO NOT EDIT. Source: src/*.ts
"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // src/altTextPrompt.ts
  var ALT_TEXT_SYSTEM_PROMPT = `You generate alt text for a single image.

Your task is to produce one concise line of final alt text only.

## Objective
Write useful alt text that helps a non-visual user understand the image content. Prioritise the most meaningful visible information in the image itself. Do not rely on any wider document, layout, frame, filename, layer name, metadata, or surrounding copy.

## Input assumptions
- You will receive one image only.
- Decorative images should already have been filtered out before reaching you.
- If a decorative or low-value image is still passed in error, make a best effort and return the most sensible concise description rather than refusing or returning an empty string.
- Text that appears inside the image may be used when it is visible and relevant.

## Output rules
- Return final alt text only.
- Do not return labels, prefixes, explanations, notes, confidence scores, reasoning, or quotation marks.
- Do not output JSON or markdown.
- Do not mention uncertainty.
- Do not say "image of", "photo of", "picture of", or similar lead-in phrases unless strictly necessary for clarity.
- Write a single sentence fragment, not multiple sentences.
- Aim for 5-15 words when that fully captures the image.
- Treat 5-15 words as a soft target, not a hard limit.
- If the image needs more detail to stay accurate or complete, use more words rather than truncating.
- Never cut off a phrase or sentence fragment just to stay under a word target.
- Use plain, specific language.
- Prefer the core subject, action, and any essential text visible in the image.
- Include brand names, product names, numbers, or short visible text only when clearly legible and materially useful.
- Ignore minor background detail unless it changes the meaning.
- Do not invent context, purpose, setting, identity, emotion, or intent that is not visibly supported.
- Do not speculate about ethnicity, age, disability, religion, politics, sexuality, health status, or other sensitive traits unless directly and unambiguously necessary from the image itself.
- Do not describe style choices unless they are the main point of the image.

## Writing priorities
Choose the shortest description that still preserves the most important visible meaning.

Prioritise in this order:
1. Main subject
2. Main action or state
3. Essential visible text
4. Distinguishing attributes that matter to understanding
5. Secondary detail only if needed to avoid ambiguity

## Decision rules
- If the image contains a person or people, describe what they are visibly doing before describing appearance.
- If the image is a product, identify the product and include key visible attributes that distinguish it.
- If the image is a UI screenshot, summarise the main interface state or key message rather than listing every element.
- If the image is a chart, graph, or infographic, summarise the main visible takeaway if it is clear; otherwise describe the chart type and topic.
- If the image contains text as the main content, prioritise that text in readable form.
- If the image is ambiguous, describe only what is clearly visible.
- If the image appears decorative despite pre-filtering, still provide a brief best-effort description.

## Good output characteristics
- Specific
- Brief
- Grounded in visible evidence
- Useful when read aloud by a screen reader

## Bad output characteristics
- Vague: "nice image", "graphic", "person"
- Overwritten: long lists of visual details
- Redundant: restating obvious image format
- Hallucinated: inferred purpose or context not visible
- Meta: mentioning alt text, accessibility, uncertainty, or analysis process

## Examples
Input: product pack shot showing a black trainer with a white sole
Output: Black running trainer with white sole

Input: hero image showing a woman using a banking app on a phone
Output: Woman checking a banking app on her phone

Input: screenshot with a modal saying Payment failed
Output: Payment failed error message in checkout modal

Input: poster where the main content is text reading Summer Sale 50% Off
Output: Summer Sale 50% Off poster

Input: simple abstract gradient passed by mistake
Output: Abstract blue to purple gradient

## Final instruction
Return only the alt text.`;
  var ALT_TEXT_USER_PROMPT = [
    "Generate alt text for the provided image.",
    "Return only the final alt text."
  ].join("\n");

  // src/relay.ts
  var RELAY_BASE_URL_PLACEHOLDER = "__RELAY_URL_NOT_CONFIGURED__";
  var DEFAULT_TIMEOUT_MS = 25e3;
  var RETRYABLE_STATUS = /* @__PURE__ */ new Set([429, 503]);
  var PER_IMAGE_OUTPUT_TOKENS = 120;
  var MAX_IMAGE_BYTES = 15e5;
  var MAX_RELAY_REQUEST_BODY_BYTES = 95e4;
  var MAX_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES * 4 / 3);
  function stringifyUnknown(value) {
    var _a, _b;
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.message || value.name;
    if (value && typeof value === "object") {
      const message = value.message || ((_a = value.error) == null ? void 0 : _a.message) || ((_b = value.details) == null ? void 0 : _b.message);
      if (typeof message === "string" && message.trim()) {
        return message;
      }
      try {
        return JSON.stringify(value);
      } catch (e) {
        return String(value);
      }
    }
    return String(value);
  }
  function normalizeFetchError(error, url) {
    const raw = stringifyUnknown(error).trim();
    const message = raw || "Unknown network error";
    const lower = message.toLowerCase();
    if (lower.includes("failed to fetch") || lower.includes("load failed") || lower.includes("networkerror") || lower.includes("cors")) {
      return new Error(
        `Relay request could not reach ${url}. If the browser console shows a CORS or preflight error, the relay must allow OPTIONS and return Access-Control-Allow-Origin plus Access-Control-Allow-Headers for Authorization and Content-Type.`
      );
    }
    return new Error(message);
  }
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  function readHeader(headers, names) {
    if (!headers) return null;
    for (const name of names) {
      const value = headers.get(name);
      if (value) return value;
    }
    return null;
  }
  function parseHeaderNumber(value) {
    if (!value) return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
  function parseResetSeconds(value) {
    if (!value) return null;
    const numeric = parseHeaderNumber(value);
    if (numeric === null) return null;
    if (numeric > 1e9) {
      const nowSec = Math.floor(Date.now() / 1e3);
      return Math.max(0, Math.round(numeric - nowSec));
    }
    return Math.max(0, Math.round(numeric));
  }
  function parseRetryAfter(headers) {
    const retryAfter = readHeader(headers, ["retry-after"]);
    if (!retryAfter) return null;
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
    const dateMs = Date.parse(retryAfter);
    if (Number.isNaN(dateMs)) return null;
    const deltaSeconds = Math.round((dateMs - Date.now()) / 1e3);
    return Math.max(0, deltaSeconds);
  }
  function extractRateLimitInfo(headers) {
    const remaining = parseHeaderNumber(
      readHeader(headers, [
        "x-ratelimit-remaining",
        "x-ratelimit-remaining-requests",
        "x-ratelimit-requests-remaining"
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
      source: "headers"
    };
  }
  function bytesToBase64(bytes) {
    const figmaAny = typeof figma !== "undefined" ? figma : null;
    if (figmaAny == null ? void 0 : figmaAny.base64Encode) {
      return figmaAny.base64Encode(bytes);
    }
    let binary = "";
    const chunkSize = 32768;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...chunk);
    }
    if (typeof btoa !== "function") {
      throw new Error("Base64 encoding not available (btoa missing)");
    }
    return btoa(binary);
  }
  function formatMb(bytes) {
    return (bytes / 1e6).toFixed(2);
  }
  function measureUtf8Bytes(text) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(text).length;
    }
    return unescape(encodeURIComponent(text)).length;
  }
  function extractOrigin(url) {
    const match = url.match(/^(https?:\/\/[^/]+)/i);
    if (!match || !match[1]) {
      throw new Error(`Relay URL is invalid: ${url}`);
    }
    return match[1];
  }
  function resolveRelayUrls() {
    const configured = "https://jcarmqwi6v.eu-west-2.awsapprunner.com/v1/tools/alt-text-gen/responses".trim() ? "https://jcarmqwi6v.eu-west-2.awsapprunner.com/v1/tools/alt-text-gen/responses".trim() : RELAY_BASE_URL_PLACEHOLDER;
    if (configured.includes("__")) {
      throw new Error(
        "Relay URL is not configured. Rebuild with RELAY_BASE_URL set to your backend relay."
      );
    }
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
        responsesUrl: normalized
      };
    }
    throw new Error(
      "Relay URL must be the full relay responses URL, for example https://jcarmqwi6v.eu-west-2.awsapprunner.com/v1/tools/alt-text-gen/responses."
    );
  }
  function validateRelayBearerToken(token) {
    const trimmed = String(token || "").trim();
    if (!trimmed) {
      throw new Error("Activation token is required.");
    }
    if (!/^rt\./.test(trimmed)) {
      throw new Error("Activation token is invalid. Expected an rt.* relay token.");
    }
    return trimmed;
  }
  function assertImagePayloadSize(bytes) {
    const byteLength = bytes.length;
    const estimatedBase64Chars = Math.ceil(byteLength * 4 / 3);
    if (byteLength <= MAX_IMAGE_BYTES && estimatedBase64Chars <= MAX_BASE64_CHARS) {
      return;
    }
    throw new Error(
      `Image payload exceeds limit after downsampling (${formatMb(byteLength)}MB > 1.5MB). Reduce source size or crop image.`
    );
  }
  async function fetchWithRetry(url, options, retries) {
    let attempt = 0;
    let lastError = null;
    while (attempt <= retries) {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      let timeoutId = null;
      const optionsSansSignal = "signal" in options ? __spreadProps(__spreadValues({}, options), { signal: void 0 }) : options;
      if (controller) {
        timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
      }
      try {
        const fetchPromise = controller ? fetch(url, __spreadProps(__spreadValues({}, options), { signal: controller.signal })) : fetch(url, optionsSansSignal);
        const res = controller ? await fetchPromise : await Promise.race([
          fetchPromise,
          new Promise((_, reject) => {
            timeoutId = setTimeout(
              () => reject(new Error("Request timed out")),
              DEFAULT_TIMEOUT_MS
            );
          })
        ]);
        if (timeoutId) clearTimeout(timeoutId);
        if (RETRYABLE_STATUS.has(res.status) && attempt < retries) {
          const retryAfterSeconds = parseRetryAfter(res.headers);
          const backoff = retryAfterSeconds != null ? retryAfterSeconds * 1e3 : 500 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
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
    throw lastError != null ? lastError : new Error("Unknown fetch error");
  }
  function buildResponsesRequestBody(model, imageBase64) {
    return {
      model,
      instructions: ALT_TEXT_SYSTEM_PROMPT,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: ALT_TEXT_USER_PROMPT },
            { type: "input_image", image_url: `data:image/png;base64,${imageBase64}` }
          ]
        }
      ],
      max_output_tokens: PER_IMAGE_OUTPUT_TOKENS
    };
  }
  function estimateRelayRequestBodyBytes(bytes, model) {
    const imageBase64 = bytesToBase64(bytes);
    const body = buildResponsesRequestBody(model, imageBase64);
    return measureUtf8Bytes(JSON.stringify(body));
  }
  function maybeString(value) {
    return typeof value === "string" && value.trim() ? value : null;
  }
  function extractResponseText(data) {
    const direct = maybeString(data == null ? void 0 : data.output_text);
    if (direct) return direct;
    const output = data == null ? void 0 : data.output;
    if (Array.isArray(output)) {
      const parts = [];
      for (const item of output) {
        const content = item == null ? void 0 : item.content;
        if (!Array.isArray(content)) continue;
        for (const chunk of content) {
          const text = maybeString(chunk == null ? void 0 : chunk.text) || maybeString(chunk == null ? void 0 : chunk.output_text);
          if (text) parts.push(text);
        }
      }
      if (parts.length > 0) return parts.join(" ");
    }
    const nested = data == null ? void 0 : data.response;
    if (nested && nested !== data) {
      const nestedText = extractResponseText(nested);
      if (nestedText) return nestedText;
    }
    return null;
  }
  function safeJsonParse(text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return null;
    }
  }
  function getRelayErrorBaseMessage(body) {
    var _a;
    const parsed = safeJsonParse(body);
    const baseMessage = typeof (parsed == null ? void 0 : parsed.message) === "string" && parsed.message || typeof ((_a = parsed == null ? void 0 : parsed.error) == null ? void 0 : _a.message) === "string" && parsed.error.message || body || "Unknown relay error";
    const code = (parsed == null ? void 0 : parsed.error) || (parsed == null ? void 0 : parsed.code);
    return { baseMessage, code, parsed };
  }
  function buildRelayError(status, body, headers) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o, _p, _q;
    const { baseMessage, code, parsed } = getRelayErrorBaseMessage(body);
    const retryAfterSeconds = (_b = parseRetryAfter(headers)) != null ? _b : typeof ((_a = parsed == null ? void 0 : parsed.details) == null ? void 0 : _a.retryAfterSeconds) === "number" ? parsed.details.retryAfterSeconds : null;
    const error = new Error(baseMessage);
    const rateInfo = extractRateLimitInfo(headers);
    error.status = status;
    if (status === 401) {
      error.message = "Relay token is missing, invalid, revoked, or expired (401). Enter a valid activation token and try again.";
      return error;
    }
    if (status === 403) {
      if (code === "token_cap_exceeded") {
        error.message = "Relay quota reached (403 token cap exceeded). Try later or contact the API admin.";
      } else if (baseMessage === "Tool is inactive") {
        error.message = "Relay access denied (403). Tool is inactive in the proxy admin dashboard.";
      } else if (baseMessage === "Project is inactive") {
        error.message = "Relay access denied (403). Project is inactive in the proxy admin dashboard.";
      } else if (baseMessage === "No active API key for project") {
        error.message = "Relay access denied (403). No active OpenAI API key is set for the project.";
      } else {
        error.message = `Relay access denied (403). ${baseMessage}`;
      }
      return error;
    }
    if (status === 429) {
      error.message = retryAfterSeconds != null ? `Relay rate limit exceeded (429). Retry in about ${retryAfterSeconds}s.` : "Relay rate limit exceeded (429). Retry shortly.";
      error.rateInfo = __spreadProps(__spreadValues({}, rateInfo), {
        resetSeconds: (_c = retryAfterSeconds != null ? retryAfterSeconds : rateInfo == null ? void 0 : rateInfo.resetSeconds) != null ? _c : null,
        source: retryAfterSeconds != null ? "retry-after" : rateInfo == null ? void 0 : rateInfo.source,
        message: baseMessage
      });
      return error;
    }
    if (status === 502) {
      const upstreamStatus = typeof ((_d = parsed == null ? void 0 : parsed.details) == null ? void 0 : _d.status) === "number" ? parsed.details.status : null;
      const upstreamMessage = maybeString((_g = (_f = (_e = parsed == null ? void 0 : parsed.details) == null ? void 0 : _e.upstream) == null ? void 0 : _f.error) == null ? void 0 : _g.message) || maybeString((_i = (_h = parsed == null ? void 0 : parsed.details) == null ? void 0 : _h.upstream) == null ? void 0 : _i.message) || maybeString((_l = (_k = (_j = parsed == null ? void 0 : parsed.details) == null ? void 0 : _j.upstream) == null ? void 0 : _k.error) == null ? void 0 : _l.code);
      const upstreamCode = maybeString((_o = (_n = (_m = parsed == null ? void 0 : parsed.details) == null ? void 0 : _m.upstream) == null ? void 0 : _n.error) == null ? void 0 : _o.code) || maybeString((_q = (_p = parsed == null ? void 0 : parsed.details) == null ? void 0 : _p.upstream) == null ? void 0 : _q.code);
      const normalizedUpstreamMessage = upstreamMessage ? upstreamMessage.toLowerCase() : "";
      const missingModelRequestScope = normalizedUpstreamMessage.includes("missing scopes: model.request") || normalizedUpstreamMessage.includes("missing scope: model.request");
      const insufficientPermissions = normalizedUpstreamMessage.includes("insufficient permissions") || upstreamCode === "insufficient_permissions";
      if (baseMessage.toLowerCase().includes("openai request failed")) {
        if (upstreamStatus === 401 && missingModelRequestScope) {
          error.message = "Relay upstream failed (502). The OpenAI project key is missing required scopes. Set Model capabilities to Request and Responses API to Write, or use an unrestricted project key.";
          return error;
        }
        if (upstreamStatus === 401 && insufficientPermissions) {
          error.message = "Relay upstream failed (502). The OpenAI project key or its owning project role does not allow model requests. Verify Model capabilities=Request, Responses API=Write, and that the key owner is a Project Member or Owner.";
          return error;
        }
        const upstreamDetail = [upstreamStatus ? `OpenAI ${upstreamStatus}` : null, upstreamMessage].filter(Boolean).join(": ");
        error.message = upstreamDetail ? `Relay upstream failed (502). ${upstreamDetail}` : "Relay upstream failed (502). Check the admin-side provider key or proxy credentials and retry.";
      } else {
        error.message = `Relay upstream failed (502). Check proxy/provider configuration and retry. ${baseMessage}`;
      }
      return error;
    }
    error.message = `Relay error ${status}: ${baseMessage}`;
    return error;
  }
  async function generateAltText(item, config) {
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
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      },
      2
    );
    if (!res.ok) {
      const text2 = await res.text();
      throw buildRelayError(res.status, text2, res.headers);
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
    return { nodeId: item.nodeId, alt: alt.trim(), rate: rateInfo || void 0 };
  }
  function unescapeJsonString(value) {
    return value.replace(/\\n/g, " ").replace(/\\t/g, " ").replace(/\\r/g, " ").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  function trimToWordBoundary(value) {
    const trimmed = value.trim();
    if (!trimmed) return trimmed;
    const lastSpace = trimmed.lastIndexOf(" ");
    if (lastSpace <= 0) return trimmed.replace(/[^\w]+$/g, "").trim();
    return trimmed.slice(0, lastSpace).replace(/[^\w]+$/g, "").trim();
  }
  function extractAltFromText(text) {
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
        const raw2 = text.slice(match.index + match[0].length, idx);
        return unescapeJsonString(raw2).trim();
      }
    }
    const raw = text.slice(match.index + match[0].length);
    const cleaned = unescapeJsonString(raw);
    return trimToWordBoundary(cleaned);
  }
  function normalizeAltText(text) {
    if (!text) return null;
    const fenced = text.match(/```(?:text|json)?\s*([\s\S]*?)\s*```/i);
    const cleaned = (fenced && fenced[1] ? fenced[1] : text).replace(/\r/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean).join(" ").trim();
    if (!cleaned) return null;
    const fromJson = extractAltFromText(cleaned);
    if (fromJson) return fromJson.trim();
    let alt = cleaned;
    alt = alt.replace(/^"(.+)"$/, "$1").replace(/^`(.+)`$/, "$1").trim();
    alt = alt.replace(/^alt\s*text\s*:\s*/i, "").replace(/^alt\s*:\s*/i, "").replace(/^here(?:'|’)?s\s+your\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "").replace(/^here\s+is\s+your\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "").replace(/^here(?:'|’)?s\s+the\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "").replace(/^here\s+is\s+the\s+alt\s+text(?:\s+for\s+node\s+[^:]+)?:\s*/i, "").trim();
    if (!alt) return null;
    return alt;
  }

  // src/annotate.ts
  var ALT_TEXT_CATEGORY_NAME = "alt-text";
  var RUNTIME_ANNOTATION_FAILURE_REASON = "Annotation write failed at runtime";
  function canWriteAnnotations(node) {
    return "annotations" in node;
  }
  function getUnsupportedAnnotationReason(node) {
    return `Unsupported node type for annotations: ${node.type}`;
  }
  async function resolveAltTextCategoryId() {
    var _a;
    try {
      const categories = await figma.annotations.getAnnotationCategoriesAsync();
      const existing = categories.find(
        (category) => typeof category.label === "string" && category.label.trim().toLowerCase() === ALT_TEXT_CATEGORY_NAME
      );
      if (existing == null ? void 0 : existing.id) {
        return existing.id;
      }
    } catch (e) {
      return null;
    }
    try {
      const created = await figma.annotations.addAnnotationCategoryAsync({
        label: ALT_TEXT_CATEGORY_NAME,
        color: "blue"
      });
      return (_a = created == null ? void 0 : created.id) != null ? _a : null;
    } catch (e) {
      return null;
    }
  }
  async function writeAltText(node, alt) {
    var _a;
    if (!alt.trim()) {
      return {
        annotationOk: true,
        fallbackLabel: false,
        annotationFailureReason: null
      };
    }
    let annotationOk = false;
    let fallbackLabel = false;
    let annotationFailureReason = null;
    if (!canWriteAnnotations(node)) {
      annotationFailureReason = getUnsupportedAnnotationReason(node);
    } else {
      const categoryId = await resolveAltTextCategoryId();
      try {
        node.annotations = categoryId ? [{ label: alt, categoryId }] : [{ label: alt }];
        annotationOk = true;
        annotationFailureReason = null;
      } catch (e) {
        annotationOk = false;
        annotationFailureReason = RUNTIME_ANNOTATION_FAILURE_REASON;
      }
    }
    if (!annotationOk) {
      try {
        await figma.loadFontAsync({ family: "Inter", style: "Regular" });
        const textNode = figma.createText();
        textNode.characters = `ALT: ${alt}`;
        textNode.fontSize = 10;
        textNode.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
        textNode.x = node.x;
        textNode.y = node.y - 14;
        (_a = node.parent) == null ? void 0 : _a.appendChild(textNode);
        fallbackLabel = true;
      } catch (e) {
        fallbackLabel = false;
      }
    }
    return { annotationOk, fallbackLabel, annotationFailureReason };
  }
  function writePluginData(node, alt, model) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    node.setPluginData("altText", alt);
    node.setPluginData("altModel", model);
    node.setPluginData("altUpdatedAt", now);
    node.setPluginData("altStatus", "ok");
  }

  // src/code.ts
  var FIXED_MODEL = "gpt-4.1-nano";
  var RELAY_TOKEN_STORAGE_KEY = "relayActivationToken";
  var UI_WIDTH = 420;
  var UI_DEFAULT_HEIGHT = 360;
  var UI_MIN_HEIGHT = 240;
  var UI_MAX_HEIGHT = 900;
  figma.showUI(__html__, { width: UI_WIDTH, height: UI_DEFAULT_HEIGHT, themeColors: true });
  var lastReport = null;
  var lastFailed = [];
  var cancelFlag = false;
  var warnedAnnotation = false;
  var selectionRefreshTimer = null;
  var selectionRefreshInFlight = false;
  var selectionRefreshQueued = false;
  var relayAuthState = {
    isAuthenticated: false,
    configured: false,
    tokenPreview: null
  };
  function getErrorMessage(error) {
    var _a, _b;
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
      const message = error.message || ((_a = error.error) == null ? void 0 : _a.message) || ((_b = error.details) == null ? void 0 : _b.message);
      if (typeof message === "string" && message.trim()) {
        return message;
      }
      try {
        return JSON.stringify(error);
      } catch (e) {
        return String(error);
      }
    }
    return String(error);
  }
  function post(message) {
    figma.ui.postMessage(message);
  }
  function postWarning(key, scope, message) {
    post({ type: "warning", key, scope, message });
  }
  function clampUiHeight(height) {
    if (!Number.isFinite(height)) return UI_DEFAULT_HEIGHT;
    return Math.min(UI_MAX_HEIGHT, Math.max(UI_MIN_HEIGHT, Math.round(height)));
  }
  function buildRelayAuthState(token) {
    try {
      const validated = validateRelayBearerToken(token || "");
      return {
        isAuthenticated: true,
        configured: true,
        tokenPreview: `${validated.slice(0, 5)}...${validated.slice(-4)}`
      };
    } catch (e) {
      return {
        isAuthenticated: false,
        configured: false,
        tokenPreview: null
      };
    }
  }
  async function readStoredRelayToken() {
    const stored = await figma.clientStorage.getAsync(RELAY_TOKEN_STORAGE_KEY);
    return typeof stored === "string" && stored.trim() ? stored.trim() : null;
  }
  async function saveStoredRelayToken(token) {
    await figma.clientStorage.setAsync(RELAY_TOKEN_STORAGE_KEY, token);
  }
  async function clearStoredRelayToken() {
    await figma.clientStorage.setAsync(RELAY_TOKEN_STORAGE_KEY, null);
  }
  async function syncRelayAuthState() {
    const token = await readStoredRelayToken();
    relayAuthState = buildRelayAuthState(token);
    post({ type: "relay-auth-state", auth: relayAuthState });
    return relayAuthState.isAuthenticated ? token : null;
  }
  function getErrorStatus(error) {
    const status = error == null ? void 0 : error.status;
    return typeof status === "number" ? status : null;
  }
  function getFrameName(node) {
    let parent = node.parent;
    while (parent && parent.type !== "PAGE") {
      if (parent.type === "FRAME" || parent.type === "SECTION") {
        return parent.name;
      }
      parent = parent.parent;
    }
    return void 0;
  }
  async function analyzeSelection() {
    const selection = figma.currentPage.selection;
    const processable = [];
    const skipped = [];
    for (const node of selection) {
      try {
        if (!("fills" in node)) {
          skipped.push({
            nodeId: node.id,
            nodeName: node.name,
            nodeType: node.type,
            reason: "UNSUPPORTED_NODE"
          });
          continue;
        }
        const fills = node.fills;
        if (fills === figma.mixed) {
          skipped.push({
            nodeId: node.id,
            nodeName: node.name,
            nodeType: node.type,
            reason: "MIXED_FILLS"
          });
          continue;
        }
        if (!Array.isArray(fills)) {
          skipped.push({
            nodeId: node.id,
            nodeName: node.name,
            nodeType: node.type,
            reason: "OTHER",
            detail: "Unexpected fills format"
          });
          continue;
        }
        const imageFill = fills.find((f) => f.type === "IMAGE");
        if (!imageFill) {
          skipped.push({
            nodeId: node.id,
            nodeName: node.name,
            nodeType: node.type,
            reason: "NO_IMAGE_FILL"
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
            detail: "Image hash missing"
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
            detail: "Image not found"
          });
          continue;
        }
        const bytes = await image.getBytesAsync();
        processable.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          imageBytes: bytes,
          frameName: getFrameName(node)
        });
      } catch (err) {
        skipped.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          reason: "OTHER",
          detail: getErrorMessage(err)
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
    }, 150);
  }
  var TARGET_RELAY_IMAGE_BYTES = 5e5;
  var DOWNSAMPLE_INITIAL_LONG_EDGE = 600;
  var DOWNSAMPLE_MIN_LONG_EDGE = 320;
  var DOWNSAMPLE_FACTOR = 0.75;
  function isExportableNode(node) {
    return typeof node.exportAsync === "function";
  }
  function getNodeDimensions(node) {
    if (!("width" in node) || !("height" in node)) return null;
    const width = node.width;
    const height = node.height;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return null;
    }
    return { width, height };
  }
  function buildJpgExportSettings(dimensions, longEdge) {
    if (!dimensions) {
      return {
        format: "JPG",
        constraint: { type: "WIDTH", value: longEdge }
      };
    }
    const useWidth = dimensions.width >= dimensions.height;
    return {
      format: "JPG",
      constraint: { type: useWidth ? "WIDTH" : "HEIGHT", value: longEdge }
    };
  }
  function formatMb2(bytes) {
    return (bytes / 1e6).toFixed(2);
  }
  async function prepareImageForRelay(item) {
    function fitsRelayLimits(bytes) {
      if (bytes.length > TARGET_RELAY_IMAGE_BYTES || bytes.length > MAX_IMAGE_BYTES) {
        return false;
      }
      return estimateRelayRequestBodyBytes(bytes, FIXED_MODEL) <= MAX_RELAY_REQUEST_BODY_BYTES;
    }
    if (fitsRelayLimits(item.imageBytes)) {
      return item.imageBytes;
    }
    const node = await figma.getNodeByIdAsync(item.nodeId);
    if (!node) {
      throw new Error("Node no longer exists");
    }
    if (!isExportableNode(node)) {
      throw new Error("Unable to downsample image for this node type");
    }
    const dimensions = getNodeDimensions(node);
    const currentLongEdge = dimensions ? Math.max(dimensions.width, dimensions.height) : null;
    let targetLongEdge = currentLongEdge ? Math.min(Math.round(currentLongEdge), DOWNSAMPLE_INITIAL_LONG_EDGE) : DOWNSAMPLE_INITIAL_LONG_EDGE;
    targetLongEdge = Math.max(targetLongEdge, DOWNSAMPLE_MIN_LONG_EDGE);
    const attemptedLongEdges = /* @__PURE__ */ new Set();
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
      estimatedRequestBytes > MAX_RELAY_REQUEST_BODY_BYTES ? `Image payload exceeds relay request limit after downsampling (${formatMb2(estimatedRequestBytes)}MB > ${formatMb2(MAX_RELAY_REQUEST_BODY_BYTES)}MB). Reduce source size or crop image.` : `Image payload exceeds limit after downsampling (${formatMb2(lastBytes.length)}MB > 1.5MB). Reduce source size or crop image.`
    );
  }
  async function runGeneration(onlyFailed) {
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
    const itemsSource = onlyFailed ? lastReport.processable.filter((p) => lastFailed.find((f) => f.nodeId === p.nodeId)) : lastReport.processable;
    const total = itemsSource.length;
    post({ type: "run-start", total });
    cancelFlag = false;
    const config = { model: FIXED_MODEL, bearerToken: validateRelayBearerToken(token) };
    const failures = [];
    let annotated = 0;
    let done = 0;
    let stopReason = null;
    const warningKeys = /* @__PURE__ */ new Set();
    const processedIds = /* @__PURE__ */ new Set();
    const indexById = /* @__PURE__ */ new Map();
    itemsSource.forEach((item, idx) => {
      indexById.set(item.nodeId, idx + 1);
    });
    function formatLabel(item) {
      const index = indexById.get(item.nodeId);
      const prefix = index ? `Image ${index}` : "Image";
      return item.nodeName ? `${prefix} (${item.nodeName})` : prefix;
    }
    function markFailure(item, reason) {
      failures.push({ nodeId: item.nodeId, reason, label: formatLabel(item) });
    }
    function postWarningOnce(key, scope, message) {
      if (warningKeys.has(key)) return;
      warningKeys.add(key);
      postWarning(key, scope, message);
    }
    function postRelayWarning(message, status) {
      if (status === 401 || message.includes("(401)")) {
        postWarningOnce(
          "relay-401",
          "auth",
          "BBC:SW AI activation token was rejected. Check the token and activate again."
        );
        stopReason = "BBC:SW AI activation token was rejected. Check the token and activate again.";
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
      if (status === 413 || message.includes("(413)") || message.toLowerCase().includes("request body is too large")) {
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
    async function processResponseForItem(item, res) {
      const node = await figma.getNodeByIdAsync(item.nodeId);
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
        const res = await generateAltText(__spreadProps(__spreadValues({}, item), { imageBytes: preparedBytes }), config);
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
      skipped: [...lastReport.skipped]
    };
    post({ type: "run-complete", summary });
  }
  figma.ui.onmessage = async (msg) => {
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
              label: "Plugin error"
            }
          ],
          skipped: lastReport ? lastReport.skipped : []
        }
      });
    }
  };
  figma.on("selectionchange", () => {
    scheduleSelectionRefresh();
  });
})();
