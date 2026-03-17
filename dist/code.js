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

  // src/relay.ts
  var RELAY_BASE_URL_PLACEHOLDER = "__RELAY_URL_NOT_CONFIGURED__";
  var DEFAULT_TIMEOUT_MS = 25e3;
  var RETRYABLE_STATUS = /* @__PURE__ */ new Set([429, 503]);
  var PER_IMAGE_OUTPUT_TOKENS = 512;
  var MAX_IMAGE_BYTES = 15e5;
  var MAX_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES * 4 / 3);
  var IGNORE_NAMES = [
    "BackgroundImage",
    "Image/Video",
    "Image",
    "Article Image",
    "Frame",
    "Frame 1",
    "Frame 2",
    "Rectangle",
    "Rectangle 1"
  ];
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
  function extractOrigin(url) {
    const match = url.match(/^(https?:\/\/[^/]+)/i);
    if (!match || !match[1]) {
      throw new Error(`Relay URL is invalid: ${url}`);
    }
    return match[1];
  }
  function resolveRelayUrls() {
    const configured = "https://5z97x9cmtm.eu-west-2.awsapprunner.com/v1/tools/alt-text-gen/responses".trim() ? "https://5z97x9cmtm.eu-west-2.awsapprunner.com/v1/tools/alt-text-gen/responses".trim() : RELAY_BASE_URL_PLACEHOLDER;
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
        authLoginUrl: `${origin}/v1/auth/login`,
        responsesUrl: normalized
      };
    }
    throw new Error(
      "Relay URL must be the full relay responses URL, for example https://relay.example.com/v1/tools/alt-text-generator-relay/responses."
    );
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
    throw lastError != null ? lastError : new Error("Unknown fetch error");
  }
  function buildPrompt(item, ignoreNames) {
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
      "- for icons, ensure the meaning or action is clear without nearby text"
    ];
    return [...baseLines, "Return only the alt text. Do not include JSON or markdown."].filter(Boolean).join("\n");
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
  function buildRelayLoginError(status, body, headers) {
    var _a, _b;
    const { baseMessage, parsed } = getRelayErrorBaseMessage(body);
    const retryAfterSeconds = (_b = parseRetryAfter(headers)) != null ? _b : typeof ((_a = parsed == null ? void 0 : parsed.details) == null ? void 0 : _a.retryAfterSeconds) === "number" ? parsed.details.retryAfterSeconds : null;
    const error = new Error(baseMessage);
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
      error.message = retryAfterSeconds != null ? `Relay login is temporarily rate limited. Retry in about ${retryAfterSeconds}s.` : "Relay login is temporarily rate limited. Retry shortly.";
      return error;
    }
    error.message = `Relay login failed (${status}): ${baseMessage}`;
    return error;
  }
  function buildRelayError(status, body, headers) {
    var _a, _b, _c;
    const { baseMessage, code, parsed } = getRelayErrorBaseMessage(body);
    const retryAfterSeconds = (_b = parseRetryAfter(headers)) != null ? _b : typeof ((_a = parsed == null ? void 0 : parsed.details) == null ? void 0 : _a.retryAfterSeconds) === "number" ? parsed.details.retryAfterSeconds : null;
    const error = new Error(baseMessage);
    const rateInfo = extractRateLimitInfo(headers);
    error.status = status;
    if (status === 401) {
      error.message = "Relay session is missing, invalid, or expired (401). Sign in again.";
      return error;
    }
    if (status === 403) {
      if (code === "token_cap_exceeded") {
        error.message = "Relay quota reached (403 token cap exceeded). Try later or contact the API admin.";
      } else {
        error.message = "Relay access denied (403). Ensure proxy project key and permissions are active.";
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
    error.message = `Relay error ${status}: ${baseMessage}`;
    return error;
  }
  async function loginToRelay(email, password) {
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
          password: trimmedPassword
        })
      },
      1
    );
    if (!res.ok) {
      const text = await res.text();
      throw buildRelayLoginError(res.status, text, res.headers);
    }
    const data = await res.json().catch(() => null);
    const token = maybeString(data == null ? void 0 : data.token);
    const expiresAt = maybeString(data == null ? void 0 : data.expiresAt);
    const expiresAtMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
    if (!token || !token.startsWith("st.")) {
      throw new Error("Relay login returned an invalid session token.");
    }
    if (!expiresAt || Number.isNaN(expiresAtMs)) {
      throw new Error("Relay login returned an invalid session expiry.");
    }
    return { token, expiresAt };
  }
  async function generateAltText(item, config) {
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
            { type: "input_image", image_url: `data:image/png;base64,${imageBase64}` }
          ]
        }
      ],
      temperature: 0,
      max_output_tokens: PER_IMAGE_OUTPUT_TOKENS
    };
    const res = await fetchWithRetry(
      responsesUrl,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.sessionToken}`,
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
  var FIXED_MODEL = "gpt-4.1-mini";
  var RELAY_SESSION_STORAGE_KEY = "relaySession";
  figma.showUI(__html__, { width: 420, height: 760, themeColors: true });
  var lastReport = null;
  var lastFailed = [];
  var cancelFlag = false;
  var warnedAnnotation = false;
  var selectionRefreshTimer = null;
  var selectionRefreshInFlight = false;
  var selectionRefreshQueued = false;
  var relayAuthState = {
    isAuthenticated: false,
    isExpired: false,
    email: null,
    expiresAt: null
  };
  function post(message) {
    figma.ui.postMessage(message);
  }
  function buildSignedOutAuthState(partial) {
    return __spreadValues({
      isAuthenticated: false,
      isExpired: false,
      email: null,
      expiresAt: null
    }, partial);
  }
  function isStoredRelaySession(value) {
    if (!value || typeof value !== "object") return false;
    const candidate = value;
    return typeof candidate.email === "string" && typeof candidate.expiresAt === "string" && typeof candidate.token === "string" && candidate.token.startsWith("st.");
  }
  function parseExpiryMs(expiresAt) {
    const timestamp = Date.parse(expiresAt);
    return Number.isNaN(timestamp) ? null : timestamp;
  }
  async function clearStoredRelaySession() {
    await figma.clientStorage.setAsync(RELAY_SESSION_STORAGE_KEY, null);
  }
  async function saveStoredRelaySession(session) {
    await figma.clientStorage.setAsync(RELAY_SESSION_STORAGE_KEY, session);
  }
  async function readStoredRelaySession() {
    const stored = await figma.clientStorage.getAsync(RELAY_SESSION_STORAGE_KEY);
    if (!isStoredRelaySession(stored)) {
      if (stored != null) {
        await clearStoredRelaySession();
      }
      return {
        auth: buildSignedOutAuthState(),
        session: null
      };
    }
    const expiresAtMs = parseExpiryMs(stored.expiresAt);
    if (expiresAtMs == null) {
      await clearStoredRelaySession();
      return {
        auth: buildSignedOutAuthState(),
        session: null
      };
    }
    if (expiresAtMs <= Date.now()) {
      await clearStoredRelaySession();
      return {
        auth: buildSignedOutAuthState({
          isExpired: true,
          email: stored.email,
          expiresAt: stored.expiresAt
        }),
        session: null
      };
    }
    return {
      auth: {
        isAuthenticated: true,
        isExpired: false,
        email: stored.email,
        expiresAt: stored.expiresAt
      },
      session: stored
    };
  }
  async function syncRelayAuthState() {
    const { auth, session } = await readStoredRelaySession();
    relayAuthState = auth;
    post({ type: "relay-auth-state", auth });
    return session;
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
          detail: String(err)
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
  var DOWNSAMPLE_INITIAL_LONG_EDGE = 1600;
  var DOWNSAMPLE_MIN_LONG_EDGE = 768;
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
  function buildPngExportSettings(dimensions, longEdge) {
    if (!dimensions) {
      return {
        format: "PNG",
        constraint: { type: "WIDTH", value: longEdge }
      };
    }
    const useWidth = dimensions.width >= dimensions.height;
    return {
      format: "PNG",
      constraint: { type: useWidth ? "WIDTH" : "HEIGHT", value: longEdge }
    };
  }
  function formatMb2(bytes) {
    return (bytes / 1e6).toFixed(2);
  }
  async function prepareImageForRelay(item) {
    if (item.imageBytes.length <= MAX_IMAGE_BYTES) {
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
      `Image payload exceeds limit after downsampling (${formatMb2(lastBytes.length)}MB > 1.5MB). Reduce source size or crop image.`
    );
  }
  async function runGeneration(onlyFailed) {
    if (!lastReport) return;
    const session = await syncRelayAuthState();
    if (!session) {
      post({
        type: "warning",
        message: relayAuthState.isExpired ? "Saved relay session expired. Sign in again before generating alt text." : "Sign in to the relay before generating alt text."
      });
      return;
    }
    const itemsSource = onlyFailed ? lastReport.processable.filter((p) => lastFailed.find((f) => f.nodeId === p.nodeId)) : lastReport.processable;
    const total = itemsSource.length;
    post({ type: "run-start", total });
    cancelFlag = false;
    const config = { model: FIXED_MODEL, sessionToken: session.token };
    const failures = [];
    let annotated = 0;
    let done = 0;
    let warnedDownsampled = false;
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
    function postWarningOnce(key, message) {
      if (warningKeys.has(key)) return;
      warningKeys.add(key);
      post({ type: "warning", message });
    }
    async function handleRelayAuthFailure() {
      await clearStoredRelaySession();
      await syncRelayAuthState();
      const warningMessage = "Relay session expired or was rejected. Sign in again before retrying.";
      postWarningOnce("relay-401", warningMessage);
      stopReason = warningMessage;
      return warningMessage;
    }
    function postRelayWarning(message, status) {
      if (status === 401 || message.includes("(401)")) {
        postWarningOnce("relay-401", "Relay session expired or was rejected. Sign in again.");
        return;
      }
      if (status === 403 || message.includes("(403)")) {
        postWarningOnce(
          "relay-403",
          "Relay access was denied or quota was reached. Contact the StoryWorks API admin."
        );
        return;
      }
      if (status === 429 || message.includes("(429)")) {
        postWarningOnce("relay-429", "Relay rate limit hit. Wait briefly and retry.");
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
        post({
          type: "warning",
          message: "Unable to write annotations. Run this plugin from Dev Mode to enable annotations. A small ALT label was placed near the node as a fallback."
        });
      } else if (!annotationOk && fallbackLabel) {
        post({
          type: "warning",
          message: "Annotations could not be written. A small ALT label was placed near the node as a fallback."
        });
      }
      done += 1;
      post({ type: "run-progress", done, total, status: `Processed ${item.nodeId}` });
    }
    for (const item of itemsSource) {
      if (cancelFlag || stopReason) break;
      processedIds.add(item.nodeId);
      try {
        const preparedBytes = await prepareImageForRelay(item);
        if (!warnedDownsampled && preparedBytes !== item.imageBytes) {
          warnedDownsampled = true;
          post({
            type: "warning",
            message: "Some large images were downsampled before generation for reliability."
          });
        }
        const res = await generateAltText(__spreadProps(__spreadValues({}, item), { imageBytes: preparedBytes }), config);
        await processResponseForItem(item, res);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const status = getErrorStatus(err);
        if (status === 401) {
          const authFailureMessage = await handleRelayAuthFailure();
          markFailure(item, authFailureMessage);
        } else {
          postRelayWarning(message, status);
          markFailure(item, message);
        }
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
      if (msg.type === "scan-selection") {
        await refreshSelectionReport();
      }
      if (msg.type === "relay-login") {
        const email = msg.email.trim().toLowerCase();
        const session = await loginToRelay(email, msg.password);
        await saveStoredRelaySession(__spreadProps(__spreadValues({}, session), { email }));
        await syncRelayAuthState();
      }
      if (msg.type === "relay-logout") {
        await clearStoredRelaySession();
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
      const message = err instanceof Error ? err.message : String(err);
      if (msg.type === "relay-login" || msg.type === "relay-logout" || msg.type === "ui-ready") {
        await syncRelayAuthState();
        post({ type: "warning", message });
        return;
      }
      if (msg.type === "scan-selection") {
        post({ type: "warning", message });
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
