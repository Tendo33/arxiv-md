# arxiv-md

Browser extension (Chrome/Edge MV3 + Firefox) that converts arXiv papers (HTML / ar5iv / PDF OCR fallback) into clean Markdown with LaTeX math, tables, and references intact.

## Architecture & Enforced Layer Boundaries

Import direction is strictly enforced by `eslint.config.js` (`no-restricted-imports`):

- `packages/pdf-parse-core/src/` — Upstream PDF OCR core (PaddleOCR / MinerU / normalizers / ZIP). Zero extension imports. **Single source of truth** synced byte-for-byte into `journal-md/vendor/pdf-parse-core/src/` (verified by `to-md-mcp` `npm run check:parity`).
- `src/config/` — Static constants, locales, PDF provider labels. No imports from `core`, `utils`, `background`, `content`, or `ui`.
- `src/utils/` — Shared infrastructure (`storage.js`, `logger.js`, `dom.js`, `chrome-downloads.js`) + byte-synced copies from `to-md-mcp/shared/`. Never imports `core`, `background`, `content`, or `ui`.
- `src/core/` — Domain logic: `arxiv-ids.js`, `arxiv-api.js`, `bibtex.js`, `export-options.js`, `paper-export.js`, `html-paper.js`, `status-error.js`, `task-manager.js`, `markdown/*` (pure HTML→Markdown conversion), `converter/*`. Must not import `content` or `ui` (only legacy `src/core/converter/index.js` orchestrates `@background/deliver`).
- `src/background/`, `src/content/`, `src/ui/`, `src/offscreen/` — Entrypoint layers. Must not cross-import each other (`content` ↮ `background` ↮ `ui`).

## Cross-Repo Contracts (Single Source of Truth)

- **Shared modules (`to-md-mcp/shared/`)**: Do **not** hand-edit copies of `mcp-protocol.js`, `mcp-connection.js`, `mcp-panel.js`, `folder-store.js`, `obsidian-uri.js`, `export-jobs.js`, `save-panel.js`, `recent-exports.js`, `toolbar.js`, `ui-dom.js`, `page-ui.js`, `popup-app.js`, `settings-app.js`, `preview-page.js`, `note-parts.js`, `note-ask.js`, `ask-box.js`, `ask-many.js`, `note-render.js`, `diagnostics.js`, `welcome.js`, `blob-download.js`, `offscreen-download.js`, `clipboard.js`, `sender-guards.js`, `fetch-timeout.js`, `unzip.js`, `parsed-pdf.js`, or the shared stylesheets (`ui.css`, `popup.css`, `settings.css`, `preview.css`, `welcome.css`) in `src/ui/shared/`. Edit in `../to-md-mcp/shared/`, then run `npm run sync:shared` and `npm run check:parity` in `../to-md-mcp`. Per-extension identity lives only in `src/utils/mcp-identity.js`.
- **Offline conversion bundle**: `../to-md-mcp/scripts/cores/index.js` imports `src/core/paper-export.js`, `src/core/converter/paper-markdown.js`, `src/core/markdown/markdown-convert.js`, and `src/core/export-options.js`. After changing those, run `npm run build:cores` and `npm run check:parity` in `../to-md-mcp`.
- **MCP RPC (`17390`)**: `export_paper`, `export_active_tab`, `get_active_tab_info` (`src/background/mcp-bridge.js`).

## Commands

```bash
npm run lint                  # ESLint (including layer boundary checks)
npm run build                 # Chrome/Edge production build -> dist/
npm run build:firefox         # Firefox build -> dist-firefox/
npm run verify:dist:chrome    # Verify Chrome manifest & offscreen assets
npm run verify:dist:firefox   # Verify Firefox manifest & no offscreen permission
npm test                      # Jest unit/integration suite
npm run check:keys            # Verify no literal API keys or tokens
```
