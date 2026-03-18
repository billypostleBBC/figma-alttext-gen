# Release Notes

## v0.1.4 - 2026-03-18

### Added
- Added `scripts/relay-config.mjs` so builds and manifest updates resolve the relay target from one validated source.
- Added structured warning keys/scopes and dynamic iframe resizing so auth and generation states stay usable inside Figma.

### Changed
- Defaulted builds to the production `figma-alt-text` relay URL and now reject partial or malformed `RELAY_BASE_URL` overrides at build time.
- Tightened image downsampling around the relay body limit and switched fallback exports to JPG to reduce oversized request failures.
- Refreshed the plugin UI and updated setup/release docs to match the shared-relay publishing flow.

### Why this release
- Removes release-time ambiguity around which relay target is baked into the plugin.
- Reduces avoidable generation failures caused by oversized images or misconfigured builds.
- Leaves the repo in a cleaner state for the next Figma version publish.

## v0.1.3 - 2026-02-16

### Added
- Added a pre-write annotation capability guard before assigning `node.annotations`.
- Added explicit annotation failure reasons from `writeAltText(...)`:
  - `Unsupported node type for annotations: <NODE_TYPE>`
  - `Annotation write failed at runtime`

### Changed
- Updated `writeAltText(...)` return shape to include `annotationFailureReason` for machine-readable failure handling.
- Updated `src/code.ts` callsite to receive the new `annotationFailureReason` field without changing user-facing warning behavior.

### Why this release
- Prevents unsupported-node annotation writes from failing implicitly.
- Makes annotation failures deterministic and easier to diagnose before broader rollout.
