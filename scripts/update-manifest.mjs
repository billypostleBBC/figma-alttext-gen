import fs from "fs";
import path from "path";
import { resolveRelayConfig } from "./relay-config.mjs";

const root = process.cwd();
const manifestPath = path.join(root, "manifest.json");
const relayConfig = resolveRelayConfig();
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.networkAccess = manifest.networkAccess || {};
manifest.networkAccess.allowedDomains = [relayConfig.allowedDomain];
manifest.networkAccess.devAllowedDomains = relayConfig.devAllowedDomains;
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log(`[update-manifest] source=${relayConfig.source}`);
console.log(`[update-manifest] relayResponsesUrl=${relayConfig.responsesUrl}`);
console.log(`[update-manifest] allowedDomains=${relayConfig.allowedDomain}`);
console.log(
  `[update-manifest] devAllowedDomains=${
    relayConfig.devAllowedDomains.length > 0
      ? relayConfig.devAllowedDomains.join(",")
      : "(none)"
  }`
);
