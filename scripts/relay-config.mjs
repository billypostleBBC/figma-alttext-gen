import { pathToFileURL } from "url";

export const DEFAULT_PRODUCTION_RELAY_RESPONSES_URL =
  "https://5z97x9cmtm.eu-west-2.awsapprunner.com/v1/tools/figma-alt-text/responses";
export const PLACEHOLDER_ORIGIN = "https://relay-not-configured.invalid";

const RESPONSES_PATH_PATTERN = /\/v1\/tools\/[^/]+\/responses$/i;

function isLocalhostOrigin(origin) {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

export function normalizeRelayResponsesUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) {
    throw new Error("Relay responses URL is empty.");
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Relay URL is invalid: ${trimmed}`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Relay URL must start with http:// or https://: ${trimmed}`);
  }

  const normalized = trimmed.replace(/\/+$/, "");
  if (!RESPONSES_PATH_PATTERN.test(normalized)) {
    throw new Error(
      "Relay URL must be the full relay responses URL, for example https://5z97x9cmtm.eu-west-2.awsapprunner.com/v1/tools/figma-alt-text/responses."
    );
  }

  return normalized;
}

export function resolveRelayConfig(env = process.env) {
  const envOverride = String(env.RELAY_BASE_URL || "").trim();
  const source = envOverride ? "env" : "repo-default";
  const responsesUrl = normalizeRelayResponsesUrl(
    envOverride || DEFAULT_PRODUCTION_RELAY_RESPONSES_URL
  );
  const origin = new URL(responsesUrl).origin;
  const localhost = isLocalhostOrigin(origin);

  return {
    source,
    responsesUrl,
    origin,
    allowedDomain: localhost ? PLACEHOLDER_ORIGIN : origin,
    devAllowedDomains: localhost ? [origin] : [],
    defineValue: JSON.stringify(responsesUrl),
  };
}

function readFieldArg(argv) {
  const index = argv.indexOf("--field");
  return index >= 0 ? argv[index + 1] || "" : "";
}

function printField(config, field) {
  if (field === "responses-url") {
    process.stdout.write(config.responsesUrl);
    return;
  }
  if (field === "define-value") {
    process.stdout.write(config.defineValue);
    return;
  }
  if (field === "allowed-domain") {
    process.stdout.write(config.allowedDomain);
    return;
  }
  if (field === "dev-allowed-domains-json") {
    process.stdout.write(JSON.stringify(config.devAllowedDomains));
    return;
  }
  if (field === "source") {
    process.stdout.write(config.source);
    return;
  }

  throw new Error(`Unknown --field value: ${field}`);
}

function main() {
  const config = resolveRelayConfig();
  const field = readFieldArg(process.argv.slice(2));
  if (field) {
    printField(config, field);
    return;
  }

  console.log(`[relay-config] source=${config.source}`);
  console.log(`[relay-config] responsesUrl=${config.responsesUrl}`);
  console.log(`[relay-config] allowedDomain=${config.allowedDomain}`);
  console.log(
    `[relay-config] devAllowedDomains=${
      config.devAllowedDomains.length > 0 ? config.devAllowedDomains.join(",") : "(none)"
    }`
  );
}

const isCli = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isCli) {
  try {
    main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[relay-config] ${message}`);
    process.exit(1);
  }
}
