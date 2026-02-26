# Release Notes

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

