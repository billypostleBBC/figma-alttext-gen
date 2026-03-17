import crypto from "node:crypto";
import http from "node:http";

const RELAY_HOST = String(process.env.RELAY_HOST || process.env.HOST || "0.0.0.0").trim();
const RELAY_PORT = Number(process.env.RELAY_PORT || 8787);
const MAX_BODY_BYTES = Number(process.env.RELAY_MAX_BODY_BYTES || 4_000_000);
const RELAY_SESSION_TTL_HOURS = Number(process.env.RELAY_SESSION_TTL_HOURS || 24);
const relayPassword = String(
  process.env.RELAY_SHARED_PASSWORD || process.env.RELAY_PASSWORD || ""
).trim();
const relayEmailDomainAllowlist = new Set(
  String(process.env.RELAY_EMAIL_DOMAIN_ALLOWLIST || "bbc.co.uk,bbc.com")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
);
const openaiBaseUrl = String(
  process.env.OPENAI_BASE_URL || process.env.PROXY_BASE_URL || "http://localhost:3000/proxy/v1"
).replace(/\/+$/, "");
const toolToken = String(process.env.OPENAI_API_KEY || process.env.PROXY_TOOL_TOKEN || "").trim();

if (!toolToken) {
  console.error(
    "Missing OPENAI_API_KEY. Export the SW API Proxy tool token before starting the relay."
  );
  process.exit(1);
}

if (!relayPassword) {
  console.error(
    "Missing RELAY_SHARED_PASSWORD. Export the shared relay password before starting the relay."
  );
  process.exit(1);
}

if (!Number.isFinite(RELAY_PORT) || RELAY_PORT < 1 || RELAY_PORT > 65535) {
  console.error(`Invalid RELAY_PORT: ${process.env.RELAY_PORT}`);
  process.exit(1);
}

if (!Number.isFinite(RELAY_SESSION_TTL_HOURS) || RELAY_SESSION_TTL_HOURS <= 0) {
  console.error(`Invalid RELAY_SESSION_TTL_HOURS: ${process.env.RELAY_SESSION_TTL_HOURS}`);
  process.exit(1);
}

if (!RELAY_HOST) {
  console.error("Invalid RELAY_HOST/HOST.");
  process.exit(1);
}

function resolveProxyResponsesUrl(baseUrl) {
  if (baseUrl.endsWith("/proxy/v1/responses")) {
    return baseUrl;
  }
  if (baseUrl.endsWith("/proxy/v1")) {
    return `${baseUrl}/responses`;
  }
  return `${baseUrl}/proxy/v1/responses`;
}

const proxyResponsesUrl = resolveProxyResponsesUrl(openaiBaseUrl);
const sessions = new Map();

function writeJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.end(JSON.stringify(payload));
}

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hasAllowedRelayDomain(email) {
  const domain = normalizeEmail(email).split("@")[1];
  return Boolean(domain && relayEmailDomainAllowlist.has(domain));
}

function createRelaySession(email) {
  const token = `st.${crypto.randomBytes(8).toString("hex")}.${crypto
    .randomBytes(16)
    .toString("hex")}`;
  const expiresAtMs = Date.now() + RELAY_SESSION_TTL_HOURS * 60 * 60_000;
  sessions.set(token, {
    email,
    expiresAtMs,
  });
  return {
    token,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

function resolveRelaySessionEmail(req) {
  const authHeader = String(req.headers.authorization || "");
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return null;
  }

  const session = sessions.get(match[1]);
  if (!session) {
    return null;
  }

  if (!session.expiresAtMs || session.expiresAtMs <= Date.now()) {
    sessions.delete(match[1]);
    return null;
  }

  return session.email;
}

function getResponsesRoute(url) {
  if (url === "/responses") {
    return { toolSlug: "local-relay" };
  }
  const match = String(url || "").match(/^\/v1\/tools\/([^/]+)\/responses$/);
  return match && match[1] ? { toolSlug: decodeURIComponent(match[1]) } : null;
}

async function readRequestBody(req) {
  let body = "";
  req.setEncoding("utf8");
  req.on("data", (chunk) => {
    body += chunk;
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      req.destroy(new Error("PAYLOAD_TOO_LARGE"));
    }
  });

  await new Promise((resolve, reject) => {
    req.on("end", resolve);
    req.on("error", reject);
  });

  if (!body.trim()) {
    throw new Error("EMPTY_BODY");
  }

  return body;
}

function parseJsonBody(body, res, message) {
  try {
    return JSON.parse(body);
  } catch {
    writeJson(res, 400, {
      error: "bad_request",
      message,
    });
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);
  const route = req.url || "/";
  const responsesRoute = getResponsesRoute(route);

  if (req.method === "OPTIONS" && (route === "/v1/auth/login" || responsesRoute)) {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === "GET" && route === "/healthz") {
    writeJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && route === "/v1/auth/login") {
    let body;
    try {
      body = await readRequestBody(req);
    } catch (error) {
      if (error instanceof Error && error.message === "PAYLOAD_TOO_LARGE") {
        writeJson(res, 413, {
          error: "payload_too_large",
          message: `Request body exceeds ${MAX_BODY_BYTES} bytes`,
        });
        return;
      }
      writeJson(res, 400, {
        error: "bad_request",
        message: "Request body is required",
      });
      return;
    }

    const parsed = parseJsonBody(body, res, "Request body must be valid JSON");
    if (!parsed) return;

    const email = normalizeEmail(parsed.email);
    const password = String(parsed.password || "");
    if (!email || !password) {
      writeJson(res, 400, {
        error: "bad_request",
        message: "Invalid login payload",
      });
      return;
    }

    if (!hasAllowedRelayDomain(email) || password !== relayPassword) {
      writeJson(res, 401, {
        error: "unauthorized",
        message: "Invalid relay credentials",
      });
      return;
    }

    writeJson(res, 200, createRelaySession(email));
    return;
  }

  if (req.method !== "POST" || !responsesRoute) {
    writeJson(res, 404, {
      error: "not_found",
      message: `Route ${req.method}:${route} not found`,
    });
    return;
  }

  if (!resolveRelaySessionEmail(req)) {
    writeJson(res, 401, {
      error: "unauthorized",
      message: "Missing or invalid bearer token",
    });
    return;
  }

  let body;
  try {
    body = await readRequestBody(req);
  } catch (error) {
    if (error instanceof Error && error.message === "PAYLOAD_TOO_LARGE") {
      writeJson(res, 413, {
        error: "payload_too_large",
        message: `Request body exceeds ${MAX_BODY_BYTES} bytes`,
      });
      return;
    }
    writeJson(res, 400, {
      error: "bad_request",
      message: "Request body is required",
    });
    return;
  }

  const parsedBody = parseJsonBody(body, res, "Request body must be valid JSON");
  if (!parsedBody) return;

  if (!parsedBody || typeof parsedBody !== "object" || typeof parsedBody.model !== "string") {
    writeJson(res, 400, {
      error: "bad_request",
      message: "Request must include a model.",
    });
    return;
  }

  try {
    const upstream = await fetch(proxyResponsesUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${toolToken}`,
        "Content-Type": "application/json",
      },
      body,
    });

    res.statusCode = upstream.status;
    res.setHeader(
      "Content-Type",
      upstream.headers.get("content-type") || "application/json; charset=utf-8"
    );

    const passthroughHeaders = [
      "retry-after",
      "x-ratelimit-remaining",
      "x-ratelimit-limit",
      "x-ratelimit-reset",
      "x-ratelimit-remaining-requests",
      "x-ratelimit-limit-requests",
      "x-ratelimit-reset-requests",
    ];

    for (const header of passthroughHeaders) {
      const value = upstream.headers.get(header);
      if (value) {
        res.setHeader(header, value);
      }
    }

    res.end(await upstream.text());
  } catch (error) {
    writeJson(res, 502, {
      error: "relay_upstream_unreachable",
      message: "Relay could not reach proxy /proxy/v1/responses",
      details: error instanceof Error ? error.message : String(error),
    });
  }
});

const listenHost = RELAY_HOST === "0.0.0.0" ? "localhost" : RELAY_HOST;

server.listen(RELAY_PORT, RELAY_HOST, () => {
  console.log(`[relay-server] listening on http://${listenHost}:${RELAY_PORT}`);
  console.log(`[relay-server] healthz http://${listenHost}:${RELAY_PORT}/healthz`);
  console.log(`[relay-server] login http://${listenHost}:${RELAY_PORT}/v1/auth/login`);
  console.log(
    `[relay-server] responses http://${listenHost}:${RELAY_PORT}/v1/tools/alt-text-generator-relay/responses`
  );
  console.log(`[relay-server] forwarding to ${proxyResponsesUrl}`);
});
