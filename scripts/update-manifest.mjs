import fs from "fs";
import path from "path";

const root = process.cwd();
const manifestPath = path.join(root, "manifest.json");
const placeholderOrigin = "https://relay-not-configured.invalid";
const relayBaseUrl = process.env.RELAY_BASE_URL || "__RELAY_URL_NOT_CONFIGURED__";

function resolveOrigin(value) {
  if (!value || value.includes("__")) {
    return null;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLocalhost(origin) {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
}

const origin = resolveOrigin(relayBaseUrl);
const allowedDomain = origin && !isLocalhost(origin) ? origin : placeholderOrigin;
const devAllowedDomains = origin && isLocalhost(origin) ? [origin] : [];
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.networkAccess = manifest.networkAccess || {};
manifest.networkAccess.allowedDomains = [allowedDomain];
manifest.networkAccess.devAllowedDomains = devAllowedDomains;
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log(`[update-manifest] allowedDomains=${allowedDomain}`);
console.log(
  `[update-manifest] devAllowedDomains=${
    devAllowedDomains.length > 0 ? devAllowedDomains.join(",") : "(none)"
  }`
);
