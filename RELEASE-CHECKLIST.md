# Alt Text Generator — Pilot Release Checklist

## Before Publish
- [ ] Update `manifest.json` with the assigned Figma plugin ID.
- [ ] Confirm `networkAccess.allowedDomains` includes `https://generativelanguage.googleapis.com`.
- [ ] Ensure `package.json` version is incremented.
- [ ] Add a release entry to `RELEASE-NOTES.md`.
- [ ] Run `npm run build`.
- [ ] Spot-check `dist/code.js` and `ui/index.html` are updated.

## Pilot QA
- [ ] Single image fill selection generates alt text.
- [ ] Multiple selections: only image fills processed; others skipped with reasons.
- [ ] Mixed fills are skipped with reason.
- [ ] Invalid API key shows a clear error and allows re-entry.
- [ ] Rate limit shows a cooldown message and recovers after reset.
- [ ] Cancel mid-run stops generation and UI recovers.
- [ ] Large batch updates progress and remains responsive.

## Publish (Private Org)
- [ ] Use Figma desktop app Publish flow.
- [ ] Publish to your organization (private).
- [ ] Install from Org plugins list and smoke test.

## Pilot Rollout
- [ ] Share install instructions and constraints with testers.
- [ ] Confirm informal feedback channel and who to contact.
