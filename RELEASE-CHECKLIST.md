# Alt Text Generator — Pilot Release Checklist

## Before Publish
- [ ] Update `manifest.json` with the assigned Figma plugin ID.
- [ ] Confirm the default relay URL still matches the tool's `relayResponsesUrl` in proxy admin.
- [ ] If you are targeting another environment or tool slug, set `RELAY_BASE_URL` explicitly.
- [ ] Run `npm run relay:config` and confirm the resolved responses URL is the intended environment for this build.
- [ ] Confirm `RELAY_BASE_URL` is not `localhost` for the distributed build.
- [ ] Confirm the shared relay URL includes `/v1/tools/<tool-slug>/responses`.
- [ ] Confirm `networkAccess.allowedDomains` matches the relay origin.
- [ ] Ensure `package.json` version is incremented.
- [ ] Add a release entry to `RELEASE-NOTES.md`.
- [ ] Run `npm run build`.
- [ ] Spot-check `dist/code.js` and `ui/index.html` are updated.

## Pilot QA
- [ ] Plugin opens with an activation token field instead of email/password sign-in.
- [ ] Generation works after entering a valid activation token.
- [ ] Invalid or revoked relay token surfaces a clear activation warning.
- [ ] Single image fill selection generates alt text.
- [ ] Multiple selections: only image fills processed; others skipped with reasons.
- [ ] Mixed fills are skipped with reason.
- [ ] Invalid `RELAY_BASE_URL` override fails the build with a clear configuration error.
- [ ] Shared relay `GET /healthz` returns `{ "ok": true }`.
- [ ] Relay is backed by SW API Proxy `POST /proxy/v1/responses`, not a raw provider key in the plugin.
- [ ] Distributed client is configured with a shared relay URL, not a proxy bearer token.
- [ ] Relay `401` / `403` / `429` errors surface clear, actionable warnings.
- [ ] Upstream OpenAI permission errors mention the required key scopes (`Model capabilities: Request`, `Responses API: Write`).
- [ ] Cancel mid-run stops generation and UI recovers.
- [ ] Large batch updates progress and remains responsive.

## Publish (Private Org)
- [ ] Use Figma desktop app Publish flow.
- [ ] Publish to your organization (private).
- [ ] Install from Org plugins list and smoke test.

## Pilot Rollout
- [ ] Share install instructions and constraints with testers.
- [ ] Confirm informal feedback channel and who to contact.
