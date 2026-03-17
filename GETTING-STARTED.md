# Alt Text Generator — Pilot Getting Started

This is a private Figma org plugin for generating concise, descriptive alt text for image fills.

## Install (Private Org)
1. In the Figma desktop app, open the plugin details page for **Alt Text Generator**.
2. Click **Install** (available to org members once published privately).

## Build Configuration (Required)
This plugin now calls the shared relay. Configure the full relay responses URL at build time:

```bash
RELAY_BASE_URL="https://relay.example.com/v1/tools/alt-text-generator-relay/responses" npm run build
```

If `RELAY_BASE_URL` is missing, the plugin fails closed with a configuration error during generation.
`RELAY_BASE_URL` should be the full shared relay `.../v1/tools/<tool-slug>/responses` endpoint.

## Production Path
This plugin is a distributed client. The production pattern is:
1. Use the existing shared relay for the environment.
2. Create or find this tool in the proxy admin dashboard.
3. Build the plugin with the derived relay responses URL for that tool.

Provision the tool against SW API Proxy using the onboarding runbook at:
`/Users/PostlBW1/BBC Dropbox/Billy Postle/BBC Storyworks Design/4 Product Design/Tools/SW API Proxy/docs/tool-onboarding.md`

Do not:
- Build a distributed plugin against `localhost`
- Point the plugin directly at `/proxy/v1`
- Embed a tool bearer token in the plugin bundle
- Deploy a separate production relay for this plugin

This repo includes a minimal relay server that exposes:
- `GET /healthz`
- `POST /v1/auth/login`
- `POST /v1/tools/:toolSlug/responses`

You can run it locally for development:

```bash
RELAY_SHARED_PASSWORD="shared-relay-password" \
OPENAI_BASE_URL="https://<proxy-host>/proxy/v1" \
OPENAI_API_KEY="<tool bearer token>" \
npm run relay:server
```

## Local Development Only
`localhost` is valid only on the same machine running the relay.

```bash
RELAY_SHARED_PASSWORD="shared-relay-password" \
OPENAI_BASE_URL="https://<proxy-host>/proxy/v1" \
OPENAI_API_KEY="<tool bearer token>" \
npm run relay:local

RELAY_BASE_URL="http://localhost:8787/v1/tools/alt-text-generator-relay/responses" npm run build
```

Legacy `PROXY_BASE_URL` / `PROXY_TOOL_TOKEN` env names still work for local development, but the current contract is `OPENAI_BASE_URL`, `OPENAI_API_KEY`, and `RELAY_SHARED_PASSWORD`.

## Use the Plugin
1. Select one or more layers that use **image fills**.
2. Run **Alt Text Generator**.
3. Sign in with your BBC email and the shared relay password.
4. Tick the preflight confirmation checkbox.
5. Click **Generate Alt Text**.

## What Data Is Sent
To generate alt text, the plugin sends to the shared relay:
- The selected image bytes (the image fill)
- Optional context: the node name and frame name

The shared relay then calls the SW API Proxy `POST /proxy/v1/responses` endpoint server-side.

## If Something Fails
- **Relay URL not configured**: Rebuild with `RELAY_BASE_URL` set.
- **Relay login failed**: Use your BBC email and the shared relay password.
- **Relay session expired**: Sign in again, then retry generation.
- **401/403 from relay generation**: Contact the API admin to verify tool status, project key configuration, and quota.
- **429 from relay**: Wait briefly and retry.
- **Distributed build points at localhost**: Rebuild with the shared relay responses URL.
- **No image fills**: The plugin skips unsupported layers and shows a skip reason.

## Known Constraints (Pilot)
- Only layers with **image fills** are processed.
- Mixed fills are skipped.
- Large batches may take longer; you can cancel mid-run.
- Oversized images are automatically downsampled before API calls.
- If an image is still too large after downsampling, generation fails for that item with a size warning.
