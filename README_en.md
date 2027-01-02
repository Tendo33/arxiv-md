<div align="center">

<img src="docs/assets/hero.webp" alt="arXiv to Markdown" width="100%" />

<br />

<h3>Save the arXiv paper you’re reading as clean Markdown, or take it to your AI with a question. Math, tables and references come along.</h3>

<p>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/chrome-web-store/v/pphdggfbjddgdljndgdablkhbdpbfnbd?style=flat&label=Chrome%20Web%20Store&labelColor=0D1117&color=E0524B&logo=googlechrome&logoColor=E5E7EB" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/badge/Chrome-121%2B-1F2937?style=flat&labelColor=0D1117&logo=googlechrome&logoColor=E5E7EB" alt="Chrome 121+" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-1F2937?style=flat&labelColor=0D1117" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1F2937?style=flat&labelColor=0D1117" alt="MIT License" /></a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#highlights">Highlights</a> &nbsp;·&nbsp;
  <a href="#gallery">Gallery</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#reference">Reference</a>
</p>

<sub><a href="README.md">简体中文</a> &nbsp;/&nbsp; <strong>English</strong></sub>

<br />
<br />

<img src="docs/assets/showcase.en.webp" alt="arXiv to Markdown Showcase" width="100%" />

<sub>In-page export buttons and toolbar popup on an arXiv abstract page (the page behind the popup was captured with the Chinese UI; the extension follows your browser language and your light or dark theme)</sub>

</div>

---

## What you paste when you ask an AI

Ask “Core idea” on “Attention Is All You Need”, and this is what goes into the AI (shortened here):

<!-- ask-sample -->
```text
Explain the core idea in plain words: what problem it solves, what the key insight is, and why it works.

---

# Attention Is All You Need …
### 3.2.1 Scaled Dot-Product Attention …
$$ \mathrm{Attention}(Q,K,V)=\mathrm{softmax}(\frac{QK^{T}}{\sqrt{d_{k}}})V\tag{1} $$ …
### 6.1 Machine Translation …
| Model | BLEU / EN-DE | BLEU / EN-FR |
| --- | --- | --- |
| Transformer (big) | **28.4** | **41.8** | …

---

This is an excerpt. Left out: Acknowledgements; References. If the answer depends on any of them, say so.
```
<!-- /ask-sample -->

Formulas are LaTeX, tables stay tables, and what was left out is named, so the AI does not take an excerpt for the whole.

---

## Highlights

- **Take It to Your AI With a Question** — Click a ready-made question (“Core idea”, “Is it reliable?”, “Reproduce it”) or write your own. Content and question are copied together and the AI site you chose opens: paste and ask. The sections it needs come along, and what is left out is named. Several tabs can be compared at once. No API key, and the extension never sends anything for you.
- **Official HTML First, Graceful Fallback** — Adds **Save Markdown**, **Download PDF**, and **Copy BibTeX** buttons under `Submission history` on arXiv abstract pages. Standard mode converts arXiv's official HTML first, falls back to ar5iv, and when neither exists saves the text of the PDF, read on your device, and says that formulas and tables may be incomplete (Chrome). Parse the PDF when you need the formulas. PDFs are named after the paper title.
- **Look Before You Save** — "View & pick parts" in the popup opens the rendered paper in a new tab. Untick the sections you don't need, open anything left out to read it first, watch the word count, then copy or save just that selection.
- **Math & Academic Structure Intact** — Keeps LaTeX as `$...$` / `$$...$$`, converts tables to GFM (merged-cell tables without math stay HTML), and turns in-text citations into `[^n]` footnotes that show the reference on hover. Supports optional YAML frontmatter (`title`, `arxiv_id`, `source`, `authors`, `year`) and one-click BibTeX copy.
- **Copy Directly to AI or Notes** — "Copy Markdown" in both the toolbar popup and the post-export result card writes straight to your clipboard without downloading a file—ready for Obsidian, Logseq, Zotero, or an LLM prompt. Cards with action buttons stay until you close them; other finished cards hide after 10 seconds (paused on hover or focus). In the bottom right corner, where the card covers the text, a successful save always hides after 10 seconds.
- **Save straight into your notes** — Pick your notes folder once in Settings; after that, **Save to …** writes the `.md` file and its images (in `images/`) there. If the browser withdraws access, one click in the popup restores it. Browsers that can't write to a folder, such as Firefox, can use **Save to Obsidian** instead (enter your vault name), with a ZIP download for images.
- **Batch export** — Open **Batch export** under **More** at the bottom of the popup, paste IDs, links or a reference list, or add your open paper tabs. Papers are converted one by one in the background with 3 seconds between requests; pause, continue and retry at any time, even after closing the page.
- **Agent / MCP Local Bridge (Optional, Zero Extra Permissions)** — Disabled by default; connects to loopback `ws://127.0.0.1:17390` with a Pairing Token. Use the unified [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) router (`npx -y to-md-mcp`, manages arXiv + Zhihu + Journal in one MCP config).
- **Optional PDF Parsing (PaddleOCR / MinerU)** — For papers without an HTML version, supply your own API key to parse PDFs in the background via PaddleOCR (default, with a free quota) or MinerU. Results go into your notes folder or download as a ZIP with images, with live progress in the popup.
- **Five Entry Points & Bilingual Themes** — Trigger exports from in-page buttons, the toolbar popup, right-click menus, `Alt+Shift+M`, or the floating button on PDF and HTML pages (also on abstract pages once the buttons are out of view). Built-in English and Chinese UI with light and dark theme support.
- **Local-First, Zero Server** — No backend and no analytics. Standard mode runs entirely inside your browser talking only to arXiv and ar5iv; PDF provider API keys remain strictly on-device in `chrome.storage.local` and never sync.

---

## Quick Start

### Install

- **Chrome**: install from the [Chrome Web Store](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd). Requires Chrome 121 or later.
- **Edge / Firefox**: planned, not yet listed.
- **Load from source**:

```bash
git clone https://github.com/Tendo33/arxiv-md.git
cd arxiv-md
npm install
npm run build
```

Open `chrome://extensions`, enable Developer mode, click **Load unpacked**, and select `dist/`.

### Usage

1. Open any arXiv paper, e.g. <https://arxiv.org/abs/1706.03762>.
2. Click **Save Markdown** on the page, or use **Download PDF** / **Copy BibTeX** for title-named PDFs and citations.
3. Or click the toolbar icon to choose **Export Markdown**, **Copy Markdown**, **PDF parsing**, or **Download PDF**.

| Entry point | What it does |
| --- | --- |
| **Page buttons** | Under `Submission history`: Save Markdown, Download PDF, Copy BibTeX |
| **Toolbar popup** | Export buttons, Copy Markdown, and the PDF parsing task list |
| **Shortcut** | `Alt+Shift+M` (`Option+Shift+M` on macOS) exports the current paper from its abstract, PDF, or HTML page. If the popup shows "No shortcut set", click Set or open `chrome://extensions/shortcuts` |
| **Context menu** | On a paper page: "Export paper as Markdown" and (once keyed) "Export with PDF parsing"; on an arXiv link: "Export linked arXiv paper as Markdown" |
| **Floating button** | Bottom-right on `arxiv.org/pdf/*` and `arxiv.org/html/*`, and on abstract pages while the page buttons are out of view (no scrolling on phones). Point at “Ask AI” for ready-made questions: one click copies the text and opens your AI site. Can be turned off in Settings |
| **Listing pages** | Open the popup on an arXiv listing, search or author page and choose "Pick papers" to tick papers for batch export |

> [!TIP]
> Pasting a paper straight into an AI assistant? Use **Copy Markdown** from the popup or the in-page result card to copy straight to your clipboard without saving a file.

---

## Gallery

<div align="center">

<img src="docs/screenshots/ask.en.png" alt="Preview page: choosing a question ticks the parts to bring" width="820" />

<sub><strong>Look first, then ask AI</strong> — Choose a question and the sections it needs are ticked; the bar says how much comes along</sub>

<br />
<br />

<img src="docs/screenshots/page-entry.png" alt="In-page buttons and result card" width="820" />

<sub><strong>In-page buttons &amp; result card</strong> — export Markdown, download title-named PDFs, or copy straight from the abstract page</sub>

<br />
<br />

<img src="docs/screenshots/markdown-output.png" alt="Exported Markdown file" width="820" />

<sub><strong>Exported Markdown</strong> — YAML frontmatter, LaTeX math, tables, and citations preserved</sub>

<br />
<br />

<img src="docs/screenshots/popup.en.png" alt="Toolbar popup" width="360" />

<sub><strong>Toolbar popup</strong> — Save and copy in the upper half, ask AI in the lower half</sub>

<br />
<br />

<img src="docs/screenshots/settings.png" alt="Settings page" width="760" />

<sub><strong>Settings page</strong> — pick your notes folder once, then save notes and images in one click</sub>

</div>

---

## Architecture

Standard mode converts a paper to Markdown entirely on your device. PDF parsing is a separate opt-in branch that calls your selected third-party provider only when you provide a key and trigger it.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#111827', 'primaryTextColor': '#F3F4F6', 'primaryBorderColor': '#374151', 'lineColor': '#6B7280', 'secondaryColor': '#1F2937', 'tertiaryColor': '#0D1117', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
flowchart LR
    A["arXiv Page Entry (Buttons / Popup / Shortcut / Menu)"] --> B{"Export Mode"}
    B -->|Standard| C{"Official HTML?"}
    C -->|Yes| D["arxiv.org/html/"]
    C -->|No| E{"ar5iv Version?"}
    E -->|Yes| F["ar5iv Page"]
    E -->|No| G["You choose: download or parse the PDF"]
    D --> H["Local HTML to Markdown (Math / Tables / Citations / Frontmatter)"]
    F --> H
    H --> I["Download .md or Copy to Clipboard"]
    B -->|PDF parsing| J["PaddleOCR / MinerU (User API Key)"]
    J --> K["Poll Progress via Alarms"]
    K --> L["Notes folder or ZIP download"]

    classDef surface fill:#111827,stroke:#374151,color:#F3F4F6,stroke-width:1.2px
    classDef accent fill:#E0524B,stroke:#E0524B,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,G,I,J,K,L surface
    class H accent
```

> [!IMPORTANT]
> **Zero-server privacy boundary**: No backend, no analytics, and no data collection by the developer. Standard mode runs entirely in your browser and talks only to arXiv and ar5iv. Third-party services are contacted only when you opt into PDF parsing with your own key; see Privacy Boundary below and [PRIVACY.md](./PRIVACY.md).

---

### Moving from the bundled `mcp/`

`mcp/bin.js` is gone from this repository. [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) does everything it did, with no clone needed:

1. In your AI client's config, replace `"command": "node", "args": ["…/arxiv-md/mcp/bin.js"]` with `"command": "npx", "args": ["-y", "to-md-mcp"]`.
2. `ARXIV_MD_PORT` and `ARXIV_MD_TOKEN` still work, so the key in the extension stays as it is.
3. Tools lost their prefix: `arxiv_save_paper` → `save_url`, `arxiv_read_paper` → `read_url`, `arxiv_save_active_tab` → `save_active_tab`, `arxiv_batch_save` → `batch_save` (the `papers` list is now `urls`), `arxiv_convert_html` → `convert_offline` (`html` is now `content`, with `format: "arxiv_html"`), `arxiv_bridge_status` → `bridge_status`.

## Reference

### Privacy Boundary

- No backend, no analytics, and no data collection by the developer. Standard mode runs entirely in your browser and only talks to arXiv and ar5iv. Only PDF parsing sends anything to a third party: PaddleOCR uploads arXiv PDFs up to 50 MB as files and sends only the link for other PDFs; MinerU sends only the PDF link.
- Only when you use PDF parsing is the paper sent, with your key, to the one provider you selected (PaddleOCR or MinerU, third-party services under their own terms): MinerU gets the arXiv PDF URL; PaddleOCR gets the arXiv PDF file itself (uploaded, up to 50 MB), and only the link for non-arXiv PDFs. A PDF over 50 MB is not sent; the extension suggests switching to MinerU. The extension never switches providers on its own.
- How a provider handles and retains what you submit is governed by its own terms. Baidu AI Studio (PaddleOCR) and MinerU do not currently publish a retention period for uploaded files or parsing results. The applicable policy is the [Baidu privacy policy (in Chinese)](https://www.baidu.com/duty/yinsiquan.html). For reference only, the [PaddlePaddle AI Studio privacy policy (in Chinese)](https://aistudio.baidu.com/privacy) states that it applies to "WeChat Mini Program and mobile browsers (excluding PC)", so it does not cover the extension's API calls; it only promises to keep data "for as long as needed to provide the service". Do not send a PDF you have no right to share with a third party.
- Full policy in [PRIVACY.md](./PRIVACY.md).

### Development & Packaging

```bash
npm install
npm run dev       # watch build
npm run build     # unpacked extension in dist/
npm run lint
npm test
npm run package   # build/arxiv-md-v<version>-chrome.zip, -firefox.zip, and SHA256SUMS.txt
```

Engineering docs: [Architecture](./docs/ARCHITECTURE.md) · [Development](./docs/DEVELOPMENT.md) · [Contributing](./CONTRIBUTING.md) · [Documentation Index](./docs/index.md).

<details>
<summary><strong>Settings &amp; Permissions Reference</strong></summary>

#### Settings

| Setting | Description |
| --- | --- |
| Export mode | `Standard` (recommended): official HTML → ar5iv → the text of the PDF (Chrome; formulas and tables may be incomplete); `PDF parsing`: always parse the PDF with the selected provider (needs its key) |
| Notes folder / Obsidian vault | Pick a folder once and the `.md` and images are written there; where the browser can't, enter your vault name to create the note |
| Save images locally | Save images with the note (on by default), or in a ZIP when downloading (off by default); copies keep online links |
| Filename template | `{title} ({year})` by default |
| PDF parsing | Pick the provider (PaddleOCR by default, or MinerU), enter its API key and test it. Keys stay on this device and never sync |
| Ask to export | Offer to export when you open a paper |
| Metadata | Add YAML frontmatter to the top of the file |
| Desktop notifications | Notify when a PDF parsing task finishes or fails |
| Floating button | Show the floating button on PDF and HTML pages, and on abstract pages while the page buttons are out of view |
| Language | Follow browser / 中文 / English |
| Usage | Export counts, synced with your browser account if sync is on, never uploaded; can be reset |

Changes save automatically. "Restore defaults" resets options only; it keeps your API keys, notes folder, Obsidian vault, pairing key and export history. After a failed export, "Copy diagnostics" in the popup copies only the extension version, page type, error code, route and duration.

#### Permissions

| Permission | Why |
| --- | --- |
| `storage` | Settings (including the selected PDF parsing provider) and usage statistics are kept in `chrome.storage.sync`, so they sync with your browser account if browser sync is on; provider API keys and PDF parsing task state stay in `chrome.storage.local` on this device. A MinerU token saved by an older version is moved to local storage (copied, then deleted from sync) |
| `downloads` | Saves Markdown, PDF or PDF parsing results |
| `offscreen` | Offscreen document support for background tasks |
| `activeTab` | Reads the arXiv page you are on so it can be converted |
| `clipboardWrite` | Writes the paper's Markdown to the clipboard from the popup |
| `notifications` | Desktop notice when a PDF parsing task finishes or fails |
| `alarms` | Wakes the background worker to poll running PDF parsing tasks |
| `contextMenus` | Adds the right-click menu items |
| `arxiv.org`, `export.arxiv.org` | Paper HTML, metadata and PDF |
| `ar5iv.org`, `ar5iv.labs.arxiv.org` | ar5iv fallback when official HTML is missing |
| `mineru.net`, `cdn-mineru.openxlab.org.cn` | Only when you use MinerU: submit tasks and download results |
| `paddleocr.aistudio-app.com` | Only when you use PaddleOCR: submit tasks |
| `*.bj.bcebos.com` | Only when you use PaddleOCR: PaddleOCR serves parse results and figures from this Baidu storage domain |
| `declarativeNetRequestWithHostAccess` | Only removes the `Origin` header on this extension's requests to `paddleocr.aistudio-app.com` |
| Content script on `arxiv.org/abs/*`, `arxiv.org/pdf/*`, `arxiv.org/html/*` | Adds the page buttons, result card and floating button on those pages |

</details>

<details>
<summary><strong>FAQ</strong></summary>

**Why did I get a PDF instead of Markdown?**
Neither arXiv nor ar5iv has an HTML version of that paper, so in Chrome the text of its PDF is read on your device and saved as Markdown. The note and the popup say that it comes from the PDF and that formulas and tables may be incomplete; for the full formulas, parse the PDF (with your own key). Scanned PDFs contain no text, and Firefox does not support this step: the popup then says why and lets you download or parse the PDF. A PDF is never reported as a successful Markdown export.

**Are images downloaded?**
Yes when you save to a notes folder: they go into `images/` next to the note. For downloads, turn on "Save images locally" to get a ZIP with the images. Copied Markdown always keeps the online arXiv / ar5iv links.

**The popup says "No shortcut set".**
Another extension or the browser took it. Click Set in the popup or open `chrome://extensions/shortcuts`.

**Why is the PDF parsing result a ZIP?**
The result is the Markdown plus the images it uses, so a download is a ZIP. With a notes folder, both are written there directly.

More in [docs/FAQ.md](./docs/FAQ.md).

</details>

---

## The "to Markdown" Series

Three browser extensions sharing one visual language and export workflow across arXiv preprints, Zhihu, and journal full text:

| Extension | Scope | Get it |
| --- | --- | --- |
| **arXiv to Markdown** | arXiv papers (abstract, PDF, and HTML pages) | [Chrome Web Store](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| [Zhihu to Markdown](https://github.com/Tendo33/zhihu-md) | Zhihu articles, answers, questions, feeds, and hot list | [Chrome Web Store](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC, PubMed, Springer, Nature, Frontiers, MDPI, PLOS, eLife &amp; 6 more | [Chrome Web Store](https://chromewebstore.google.com/detail/journal-to-markdown/dkkgncllehhjdfhmelmlpgnpopmgaggo) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">Changelog</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">Privacy Policy</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
