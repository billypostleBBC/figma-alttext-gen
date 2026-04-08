# Repo Index and Runtime Map

## Key Files
- `manifest.json`: Figma plugin manifest. `networkAccess` is generated from `RELAY_BASE_URL` by `scripts/update-manifest.mjs`.
- `src/code.ts`: Main Figma runtime. Scans the selection, reads the stored activation token from Figma client storage, calls the relay, and writes results back to the canvas.
- `src/relay.ts`: Builds the alt-text prompt, validates the activation token format, calls `POST /v1/tools/:toolSlug/responses`, parses SW API Proxy responses, and normalizes the returned alt text.
- `src/annotate.ts`: Writes alt text to Figma annotations and falls back to a nearby `ALT:` text node when annotations are unavailable.
- `src/types.ts`: Shared message and run-state types between the UI and plugin runtime.
- `ui/ui.ts`: UI controller for activation token entry, preflight, progress, warnings, retry, and completion.
- `ui/index.template.html`: Source HTML template for the iframe UI.
- `scripts/local-relay.mjs`: Legacy local relay helper for development experiments.
- `scripts/update-manifest.mjs`: Rewrites `manifest.json` network allowlists from the configured relay URL.

## Runtime Flow
1. The UI posts `scan-selection` or `start-generate` to `src/code.ts`.
2. `src/code.ts` reads and validates the user-supplied activation token from Figma client storage.
3. `src/code.ts` inspects the current selection and keeps only image-fill nodes.
4. Each selected image is exported or downsampled to stay under the payload cap.
5. `src/relay.ts` sends one authenticated request per image to `POST /v1/tools/:toolSlug/responses`.
6. The shared relay forwards the request to SW API Proxy `POST /proxy/v1/responses` using the server-side tool mapping for that relay token.
7. `src/code.ts` writes the returned alt text back to the node annotation or fallback text label and updates the UI with progress/warnings.

## Build and Local Dev
- Production default: `npm run build` uses `https://jcarmqwi6v.eu-west-2.awsapprunner.com/v1/tools/alt-text-gen/responses`.
- Use `npm run relay:config` to print the exact relay URL and manifest allowlist that will be baked into the next build.
- Local dev can use `http://localhost:8787/v1/tools/alt-text-gen/responses`, but that build is only valid on the machine running the relay.
- Generated artifacts are `dist/code.js`, `ui/ui.js`, and `ui/index.html`.
