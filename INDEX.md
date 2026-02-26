# Repo Index and Runtime Map

## 1) Repo index (key files)
- `manifest.json`: Figma plugin manifest; points main to `dist/code.js`, UI to `ui/index.html`, and allows Gemini domain.
- `package.json`: Build/dev scripts using `esbuild` and `scripts/inline-ui.mjs`.
- `src/code.ts`: Plugin controller runtime; handles UI messages, scans selection, runs generation, posts progress, writes results.
- `src/gemini.ts`: Gemini HTTP calls, prompt construction, timeout/retry logic, rate-limit parsing, and alt-text normalization.
- `src/annotate.ts`: Writes alt text into annotations; fallback text label; writes plugin metadata (`setPluginData`).
- `src/storage.ts`: Persists API key/model/validation/cooldown in `figma.clientStorage`.
- `src/types.ts`: Shared message contracts (`UiToPluginMessage`, `PluginToUiMessage`) and run/report types.
- `src/queue.ts`: Generic concurrent queue helper (currently not used by `src/code.ts`).
- `ui/ui.ts`: UI controller; sends plugin messages and renders status/progress/results/warnings.
- `ui/index.template.html`: UI template with CSS/JS inline placeholders.
- `ui/styles.css`: UI styling source.
- `ui/ui.js`: Bundled UI script output from `ui/ui.ts`.
- `ui/index.html`: Generated UI artifact with inlined CSS/JS for Figma iframe.
- `scripts/inline-ui.mjs`: Inlines `ui/styles.css` + `ui/ui.js` into `ui/index.template.html` to produce `ui/index.html`.
- `dist/code.js`: Bundled plugin controller output from `src/code.ts`.

## 2) Runtime flow (UI -> code.ts -> API -> write-back)
1. UI bootstraps and sends:
- `ui-ready` (`ui/ui.ts:336`)
- `scan-selection` (`ui/ui.ts:337`)

2. Plugin receives messages in `figma.ui.onmessage` (`src/code.ts:329`) and responds:
- on `ui-ready`: posts `api-key-status`, `cooldown-status`, and initial `selection-report` (`src/code.ts:331-343`).
- on `scan-selection`: runs selection analysis and posts `selection-report` (`src/code.ts:349-350`, `src/code.ts:148-159`).

3. User starts run from UI:
- UI sends `start-generate` with `{ model, onlyFailed }` (`ui/ui.ts:210`, `ui/ui.ts:216`).
- Plugin handles `start-generate` and calls `runGeneration(...)` (`src/code.ts:379-383`).

4. Generation lifecycle messaging:
- Plugin posts `run-start` (`src/code.ts:218`).
- For each item: calls `generateAltText(item, config)` (`src/code.ts:302`) which POSTs to Gemini `:generateContent` (`src/gemini.ts:261`, `src/gemini.ts:286-294`).
- Plugin posts `run-progress` per item (`src/code.ts:295`, `src/code.ts:308`).
- On warnings/rate-limit/annotation fallback, plugin posts `warning` and `cooldown-status` (`src/code.ts:205`, `src/code.ts:207`, `src/code.ts:252`, `src/code.ts:281-291`).
- Plugin posts `run-complete` summary (`src/code.ts:326`).

5. Write-back path in Figma:
- `writeAltText(node, alt)` attempts annotation write (`src/annotate.ts:31-47`).
- If annotation fails, creates fallback text node `ALT: ...` near target (`src/annotate.ts:51-61`).
- `writePluginData(node, alt, model)` stores metadata via plugin data fields (`src/annotate.ts:70-76`).

## 3) Exact change points requested

### (a) Alt-text prompt rules
- Primary prompt rules live in `buildPrompt(...)` at `src/gemini.ts:172-210`.
- Ignore-name behavior for context injection is controlled by `IGNORE_NAMES` at `src/gemini.ts:13-23`.
- Output cleanup guardrails are in `normalizeAltText(...)` at `src/gemini.ts:401-429`.

### (b) Batching limits
- Current runtime is sequential, one API request per selected image in loop `for (const item of itemsSource)` at `src/code.ts:298-310`.
- Per-request output token cap is `PER_IMAGE_OUTPUT_TOKENS = 512` at `src/gemini.ts:11` and used in `generationConfig.maxOutputTokens` (`src/gemini.ts:280-283`).
- Retry/backoff/timeouts that affect throughput are in `fetchWithRetry(...)` (`src/gemini.ts:111-170`) with retries set at call sites (`src/gemini.ts:251`, `src/gemini.ts:293`).
- Optional concurrent batching helper exists at `src/queue.ts:17-77` but is not currently wired in.

### (c) Where text is written into Figma
- Annotation write target: `node.annotations = ...` in `src/annotate.ts:45`.
- Fallback visible label: creates `TextNode` with `ALT: ...` in `src/annotate.ts:54-60`.
- Persisted node metadata: `node.setPluginData(...)` in `src/annotate.ts:72-75`.

## 4) Build commands from `package.json` (mental run only)
From `package.json:5-8`:
- `npm run build` executes:
  1. `esbuild src/code.ts --bundle --outfile=dist/code.js --format=iife --platform=browser --target=es2017 --banner:js="// AUTO-GENERATED. DO NOT EDIT. Source: src/*.ts"`
  2. `esbuild ui/ui.ts --bundle --outfile=ui/ui.js --format=iife --platform=browser --target=es2017`
  3. `node scripts/inline-ui.mjs`

- `npm run dev` executes:
  1. watch build for `src/code.ts` -> `dist/code.js`
  2. watch build for `ui/ui.ts` -> `ui/ui.js`
  3. `node scripts/inline-ui.mjs --watch`

Missing/unclear (exact file/line references):
- No `lint` script in `package.json` (`package.json:5-8`).
- No `test` script in `package.json` (`package.json:5-8`).
- If you want CI-grade validation, next file needed is `package.json` to add explicit `lint`/`test` commands (same location).

## 5) Five concrete next actions to improve reliability
1. Completed: Add a pre-write node type guard before `node.annotations` assignment in `src/annotate.ts` so unsupported node types fail predictably with explicit reason.
2. Wire an explicit concurrency cap (start with `1` default, configurable to `2`) in `src/code.ts` using `src/queue.ts` to control rate-limit risk without changing API semantics.
3. Completed: Added input-size guardrails before API call in `src/code.ts`/`src/gemini.ts` with iterative downsampling (1600px target, 768px floor, 1.5MB cap) to reduce timeout and payload failures.
4. Add deterministic failure categories in `src/code.ts` (rate-limit, timeout, node-missing, empty-response) for cleaner retry behavior and user guidance.
5. Add minimal smoke tests for prompt normalization and rate-limit parsing in `src/gemini.ts` plus one integration-like message contract test for `ui/ui.ts` <-> `src/code.ts` types.