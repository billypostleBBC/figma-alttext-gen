# AGENTS.md — Figma Alt-Text Plugin

## What this repo is
A Figma plugin that generates alt text for selected image nodes and writes it back to the canvas (e.g. node description / annotation / text node).

## Key entrypoints
- manifest: manifest.json
- plugin controller (Figma sandbox): src/code.ts
- UI (iframe): ui/ui.ts + ui/index.template.html

## Data flow (important)
1) UI triggers generate request → postMessage to code.ts
2) code.ts collects selection + exports image bytes (or retrieves fills)
3) code.ts calls the backend relay, which calls SW API Proxy server-side
4) code.ts writes alt text back to nodes + notifies UI

## Commands
- Install: npm install
- Dev/build: npm run build
- Lint/tests: npm run lint / npm test (if present)

## Conventions
- Prefer existing patterns and naming.
- Avoid adding deps unless necessary.
- Keep Figma API calls defensive (selection can be empty, mixed nodes, etc.)

## “Don’t waste time” notes
- Ignore dist/, node_modules/, and any exported assets.
- If something is unclear, search the repo first (ripgrep) before guessing.
