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
3. Review and edit the suggestions.

For setup and API key instructions, see `GETTING-STARTED.md`.
For release history, see `RELEASE-NOTES.md`.

## Alt-Text Best Practice (Short Principles)
- Context matters more than literal description.
- Convey purpose, not just appearance.
- Decorative images should not get alt text.
- Avoid redundancy and repeated nearby text.
- Keep it short and specific.

Authoritative guidance:
- https://www.w3.org/WAI/tutorials/images/
- https://www.w3.org/TR/WCAG/#non-text-content
- https://www.w3.org/WAI/tutorials/images/decision-tree/

## Data Privacy & Security
Running the plugin sends image data to a third‑party AI service to generate text. Assume processing happens outside your local environment. Do not use this plugin for confidential, embargoed, or sensitive imagery.

## Appropriate Use
Best for:
- Design‑time exploration and QA before build.
- Assets that are near‑final and not sensitive.
- Raising accessibility awareness within design teams.

Not for:
- Bulk, unattended alt‑text generation at publish time.
- Compliance sign‑off.
- Replacing accessibility specialists or editorial review.
