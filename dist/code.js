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

  // src/storage.ts
  var KEY_API = "geminiApiKey";
  var KEY_VALID = "geminiApiKeyValid";
  var KEY_MODEL = "geminiModel";
  var KEY_COOLDOWN = "geminiCooldownUntil";
  async function getApiKey() {
    return await figma.clientStorage.getAsync(KEY_API);
  }
  async function setApiKey(apiKey) {
    await figma.clientStorage.setAsync(KEY_API, apiKey);
  }
  async function clearApiKey() {
    await figma.clientStorage.deleteAsync(KEY_API);
    await figma.clientStorage.deleteAsync(KEY_VALID);
  }
  async function getApiKeyValid() {
    const val = await figma.clientStorage.getAsync(KEY_VALID);
    return Boolean(val);
  }
  async function setApiKeyValid(valid) {
    await figma.clientStorage.setAsync(KEY_VALID, valid);
  }
  async function getModel() {
    return await figma.clientStorage.getAsync(KEY_MODEL);
  }
  async function setModel(model) {
    await figma.clientStorage.setAsync(KEY_MODEL, model);
  }
  async function getCooldownUntilDate() {
    return await figma.clientStorage.getAsync(KEY_COOLDOWN);
  }
  async function setCooldownUntilDate(dateKey) {
    await figma.clientStorage.setAsync(KEY_COOLDOWN, dateKey);
  }
  async function clearCooldownUntilDate() {
    await figma.clientStorage.deleteAsync(KEY_COOLDOWN);
  }

  // src/gemini.ts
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
          let backoff = 500 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
          if (res.status === 429) {
            const retryAfter = res.headers.get("retry-after");
            const retryAfterSeconds = retryAfter ? Number(retryAfter) : NaN;
            if (!Number.isNaN(retryAfterSeconds) && retryAfterSeconds > 0) {
              backoff = retryAfterSeconds * 1e3;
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
    return [
      ...baseLines,
      "Return only the alt text. Do not include JSON or markdown."
    ].filter(Boolean).join("\n");
  }
  function extractResponseText(data) {
    var _a, _b, _c;
    const candidate = (_a = data == null ? void 0 : data.candidates) == null ? void 0 : _a[0];
    const parts = (_b = candidate == null ? void 0 : candidate.content) == null ? void 0 : _b.parts;
    if (Array.isArray(parts)) {
      const textParts = parts.map((p) => typeof (p == null ? void 0 : p.text) === "string" ? p.text : "").filter(Boolean);
      if (textParts.length > 0) {
        return textParts.join("");
      }
    }
    const directText = (_c = candidate == null ? void 0 : candidate.content) == null ? void 0 : _c.text;
    if (typeof directText === "string" && directText.trim()) return directText;
    const topText = data == null ? void 0 : data.text;
    if (typeof topText === "string" && topText.trim()) return topText;
    return null;
  }
  async function validateApiKey(config) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent?key=${config.apiKey}`;
    const body = {
      contents: [
        {
          parts: [{ text: "Return only the text: ok" }]
        }
      ]
    };
    const res = await fetchWithRetry(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      },
      1
    );
    return res.ok;
  }
  async function generateAltText(item, config) {
    var _a, _b, _c, _d;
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
                data: imageBase64
              }
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: PER_IMAGE_OUTPUT_TOKENS
      }
    };
    const res = await fetchWithRetry(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      },
      3
    );
    if (!res.ok) {
      const rateInfo2 = extractRateLimitInfo(res.headers);
      const text2 = await res.text();
      if (res.status === 429) {
        const retryAfterSeconds = parseRetryAfter(res.headers);
        const retryDelay = parseRetryDelaySeconds(text2);
        const errorMessage = extractErrorMessage(text2);
        const resetSeconds = (_b = (_a = retryAfterSeconds != null ? retryAfterSeconds : retryDelay) != null ? _a : rateInfo2 == null ? void 0 : rateInfo2.resetSeconds) != null ? _b : null;
        const rateError = new Error(
          retryDelay ? `Gemini rate limit exceeded. Retry in ${retryDelay}s.` : "Gemini rate limit exceeded. Please wait and retry."
        );
        const mergedRateInfo = rateInfo2 || resetSeconds != null ? __spreadProps(__spreadValues({}, rateInfo2), {
          resetSeconds,
          source: retryAfterSeconds ? "retry-after" : rateInfo2 == null ? void 0 : rateInfo2.source,
          message: errorMessage != null ? errorMessage : rateInfo2 == null ? void 0 : rateInfo2.message
        }) : null;
        if (!mergedRateInfo && errorMessage) {
          rateError.rateInfo = {
            message: errorMessage,
            source: "error-message"
          };
        } else {
          rateError.rateInfo = mergedRateInfo;
        }
        if (retryDelay) {
          throw rateError;
        }
        throw rateError;
      }
      throw new Error(`Gemini error ${res.status}: ${text2}`);
    }
    const rateInfo = extractRateLimitInfo(res.headers);
    const data = await res.json();
    const text = extractResponseText(data);
    if (typeof text !== "string") {
      const finishReason = (_d = (_c = data == null ? void 0 : data.candidates) == null ? void 0 : _c[0]) == null ? void 0 : _d.finishReason;
      console.warn("[Gemini] Missing text in response", {
        nodeId: item.nodeId,
        finishReason,
        raw: data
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
  function parseRetryDelaySeconds(text) {
    var _a, _b, _c;
    try {
      const data = JSON.parse(text);
      const retryInfo = (_c = (_b = (_a = data == null ? void 0 : data.error) == null ? void 0 : _a.details) == null ? void 0 : _b.find) == null ? void 0 : _c.call(
        _b,
        (d) => (d == null ? void 0 : d["@type"]) === "type.googleapis.com/google.rpc.RetryInfo"
      );
      const delay = retryInfo == null ? void 0 : retryInfo.retryDelay;
      if (typeof delay === "string") {
        const match2 = delay.match(/(\d+(?:\.\d+)?)s/);
        if (match2) return Math.ceil(Number(match2[1]));
      }
    } catch (e) {
    }
    const match = text.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
    if (match) return Math.ceil(Number(match[1]));
    return null;
  }
  function extractErrorMessage(text) {
    var _a;
    try {
      const data = JSON.parse(text);
      const message = (_a = data == null ? void 0 : data.error) == null ? void 0 : _a.message;
      return typeof message === "string" && message.trim() ? message.trim() : null;
    } catch (e) {
      return null;
    }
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
  figma.showUI(__html__, { width: 420, height: 640, themeColors: true });
  var lastReport = null;
  var lastFailed = [];
  var cancelFlag = false;
  var warnedAnnotation = false;
  var selectionRefreshTimer = null;
  var selectionRefreshInFlight = false;
  var selectionRefreshQueued = false;
  function post(message) {
    figma.ui.postMessage(message);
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
  function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  function getTomorrowDateKey() {
    const date = /* @__PURE__ */ new Date();
    date.setDate(date.getDate() + 1);
    return toDateKey(date);
  }
  function isCooldownActive(untilDate) {
    if (!untilDate) return false;
    const today = toDateKey(/* @__PURE__ */ new Date());
    return today < untilDate;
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
  async function prepareImageForGemini(item) {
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
  async function runGeneration(model, onlyFailed) {
    if (!lastReport) return;
    const apiKey = await getApiKey();
    if (!apiKey) return;
    const cooldownUntil = await getCooldownUntilDate();
    if (isCooldownActive(cooldownUntil)) {
      post({ type: "cooldown-status", untilDate: cooldownUntil });
      post({
        type: "warning",
        message: "Rate limit hit. Please wait until tomorrow to generate again."
      });
      return;
    }
    const itemsSource = onlyFailed ? lastReport.processable.filter((p) => lastFailed.find((f) => f.nodeId === p.nodeId)) : lastReport.processable;
    const total = itemsSource.length;
    post({ type: "run-start", total });
    cancelFlag = false;
    const config = { apiKey, model };
    const failures = [];
    let annotated = 0;
    let done = 0;
    let warnedDownsampled = false;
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
    async function handleRateStatusFromError(err) {
      var _a;
      const rateInfo = (_a = err == null ? void 0 : err.rateInfo) != null ? _a : null;
      const message = err instanceof Error ? err.message : String(err);
      const looksRateLimited = message.toLowerCase().includes("rate limit") || message.includes("429");
      if (rateInfo || looksRateLimited) {
        const untilDate = getTomorrowDateKey();
        await setCooldownUntilDate(untilDate);
        post({ type: "cooldown-status", untilDate });
        cancelFlag = true;
      }
      return { rateInfo, looksRateLimited, message };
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
      if (cancelFlag) break;
      processedIds.add(item.nodeId);
      try {
        const preparedBytes = await prepareImageForGemini(item);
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
      skipped: [...lastReport.skipped]
    };
    post({ type: "run-complete", summary });
  }
  figma.ui.onmessage = async (msg) => {
    try {
      if (msg.type === "ui-ready") {
        const apiKey = await getApiKey();
        const valid = await getApiKeyValid();
        const model = await getModel() || "gemini-2.5-flash";
        let cooldownUntil = await getCooldownUntilDate();
        if (!isCooldownActive(cooldownUntil)) {
          await clearCooldownUntilDate();
          cooldownUntil = null;
        }
        post({ type: "api-key-status", saved: Boolean(apiKey), valid: Boolean(valid) });
        post({ type: "cooldown-status", untilDate: cooldownUntil });
        post({ type: "selection-report", report: { processable: [], skipped: [] } });
        if (model) {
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
        const config = { apiKey: msg.apiKey, model: msg.model };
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
