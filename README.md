# Alt Text Generator

## Purpose
Generate concise, descriptive alt text for image fills in Figma to support accessible design early. Output is a first draft and must be reviewed by a human.

## Plugin Summary
Alt Text Generator analyzes selected image fills in Figma and returns short alt‑text suggestions to help designers consider accessibility earlier. It speeds up baseline coverage and sparks better design conversations, but it does not understand page context, determine decorative status, or guarantee WCAG compliance. Treat every suggestion as a starting point that requires editing and review before handoff or publication.

## What It Does / Does Not Do
Does:
- Analyzes selected image nodes in Figma.
- Generates concise alt‑text suggestions.
- Writes suggestions back into the Figma file.
- Supports accessibility thinking during design.

Does not:
- Guarantee WCAG compliance.
- Understand page context, user intent, or surrounding copy.
- Decide whether an image is decorative.
- Replace accessibility review, QA, or editorial judgement.

## How to Use
1. Select one or more layers that use image fills.
2. Run the Alt Text Generator plugin.
3. Sign in with your BBC email and the shared relay password.
4. Review and edit the suggestions.

For setup and relay configuration instructions, see `GETTING-STARTED.md`.
For release history, see `RELEASE-NOTES.md`.

## Backend Contract
The plugin never talks to SW API Proxy directly. It signs into the shared relay, stores the short-lived `st.*` session locally in Figma client storage, and then sends generation requests with `Authorization: Bearer <relay session>`.

Production rule:
- This repo now defaults to the stable production relay URL for this plugin: `https://5z97x9cmtm.eu-west-2.awsapprunner.com/v1/tools/figma-alt-text/responses`.
- Use `npm run relay:config` before building if you want to confirm the exact resolved relay target.
- Override `RELAY_BASE_URL` only when you need a different environment or local relay, and it must be the full `.../v1/tools/<tool-slug>/responses` URL.
- Do not deploy a per-tool relay for production use.
- Keep `OPENAI_BASE_URL` and `OPENAI_API_KEY` only on trusted server infrastructure.
- The OpenAI project key behind the relay must allow `Model capabilities: Request` and `Responses API: Write`.

Local development:
- This repo includes a minimal relay server at `scripts/local-relay.mjs`.
- It exposes `GET /healthz`, `POST /v1/auth/login`, and `POST /v1/tools/:toolSlug/responses`.
- It can be run with `npm run relay:server` or `npm run relay:local`.

## Alt-Text Best Practice (Short Principles)
- This plugin defaults to literal visual description because it does not know the published page context.
- Describe what is directly visible in the image so a user can picture the scene.
- Do not infer venue names, locations, brands, or marketing claims unless they are visible in the image.
- Decorative images should not get alt text.
- Keep it short, specific, and concrete.

Authoritative guidance:
- https://www.w3.org/WAI/tutorials/images/
- https://www.w3.org/TR/WCAG/#non-text-content
- https://www.w3.org/WAI/tutorials/images/decision-tree/

## Data Privacy & Security
Running the plugin sends image data to the shared relay, which then calls SW API Proxy (`/proxy/v1/responses`) server-side. Assume processing happens outside your local environment. Do not use this plugin for confidential, embargoed, or sensitive imagery.

## Appropriate Use
Best for:
- Design‑time exploration and QA before build.
- Assets that are near‑final and not sensitive.
- Raising accessibility awareness within design teams.

Not for:
- Bulk, unattended alt‑text generation at publish time.
- Compliance sign‑off.
- Replacing accessibility specialists or editorial review.
