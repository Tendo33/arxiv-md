<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
  <img alt="arXiv to Markdown" src="docs/assets/hero-light.svg" width="100%">
</picture>

<br/>

<p><strong>Save arXiv papers as clean Markdown in one click, with LaTeX math preserved and PDFs named by title.</strong></p>

<p>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/chrome-web-store/v/pphdggfbjddgdljndgdablkhbdpbfnbd?style=flat-square&label=Chrome%20Web%20Store&labelColor=18181B&color=C83E37&logo=googlechrome&logoColor=E4E4E7" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/badge/Chrome-121%2B-27272A?style=flat-square&labelColor=18181B&logo=googlechrome&logoColor=E4E4E7" alt="Chrome 121+" /></a>
  <a href="src/manifest.json"><img src="https://img.shields.io/badge/Manifest-V3-27272A?style=flat-square&labelColor=18181B" alt="Manifest V3" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-27272A?style=flat-square&labelColor=18181B" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-27272A?style=flat-square&labelColor=18181B" alt="MIT License" /></a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> &nbsp;&middot;&nbsp;
  <a href="#capabilities">Capabilities</a> &nbsp;&middot;&nbsp;
  <a href="#preview">Preview</a> &nbsp;&middot;&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;&middot;&nbsp;
  <a href="#reference">Reference</a>
</p>

<sub><a href="README.md">简体中文</a> &nbsp;·&nbsp; <strong>English</strong></sub>

</div>

> [!NOTE]
> **The "to Markdown" Series**: **arXiv to Markdown** · [Zhihu to Markdown](https://github.com/Tendo33/zhihu-md) · [Journal to Markdown](https://github.com/Tendo33/journal-md) — three browser extensions sharing one interface and export workflow across arXiv preprints, Zhihu, and journal full text.

---

## Preview

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/hero-light.png">
  <img src="docs/screenshots/hero-light.png" width="860" alt="Export buttons on an arXiv abstract page, with the extension popup">
</picture>

<sub>In-page export buttons and toolbar popup on an arXiv abstract page (screenshots show the Chinese UI; the extension follows your browser language and can be switched in Settings)</sub>

</div>

<br/>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/page-entry.png" alt="In-page buttons and result card" />
      <br/>
      <sub><strong>In-page buttons &amp; result card</strong> — export or copy straight from the abstract page</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/markdown-output.png" alt="Exported Markdown file" />
      <br/>
      <sub><strong>Exported Markdown</strong> — LaTeX math, tables, and citations preserved</sub>
    </td>
  </tr>
</table>

---

## Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>01 · Official HTML First</h3>
      Injects <code>Markdown</code>, <code>PDF</code>, and <code>BibTeX</code> buttons under <code>Submission history</code> on arXiv abstract pages. Standard mode converts arXiv's official HTML first, falls back to ar5iv, and downloads the PDF named after the paper title (e.g. <code>Attention Is All You Need (2017).pdf</code>) when neither exists.
    </td>
    <td width="50%" valign="top">
      <h3>02 · Math &amp; Academic Structure</h3>
      Keeps LaTeX as <code>$...$</code> / <code>$$...$$</code>, converts simple tables to GFM while preserving merged-cell tables as HTML, links in-text citations to numbered references, and turns footnotes into <code>[^n]</code>. Supports optional YAML frontmatter (<code>title</code>, <code>arxiv_id</code>, <code>source</code>, <code>authors</code>, <code>year</code>) and one-click BibTeX copy.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>03 · Copy for AI &amp; Notes</h3>
      "Copy Markdown" in both the toolbar popup and the post-export result card copies directly without downloading a file—ready for Obsidian, Logseq, Zotero, or an LLM prompt. Cards with action buttons stay until you close them; other finished cards hide after 10 seconds (paused while hovered or focused).
    </td>
    <td width="50%" valign="top">
      <h3>04 · Optional PDF Parsing (PaddleOCR / MinerU)</h3>
      For papers without an HTML version, supply your own API key to parse PDFs in the background via PaddleOCR (default, with a free quota) or MinerU. PaddleOCR results are saved as a ZIP laid out like MinerU's (<code>full.md</code> + <code>images/</code>), with live progress in the popup.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>05 · Multiple Entry Points &amp; Themes</h3>
      Trigger exports from in-page buttons, the toolbar popup, right-click menus, <code>Alt+Shift+M</code>, or the floating button on <code>arxiv.org/pdf/*</code> pages. Includes English and Chinese UI with light and dark theme support.
    </td>
    <td width="50%" valign="top">
      <h3>06 · Local-First, Zero Server</h3>
      No backend and no analytics. Standard mode runs entirely inside your browser talking only to arXiv and ar5iv; PDF provider API keys remain strictly on-device in <code>chrome.storage.local</code> and never sync.
    </td>
  </tr>
</table>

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
2. Click `Markdown` on the page to download a `.md` file, or use `PDF` / `BibTeX` for title-named PDFs and citations.
3. Or click the toolbar icon to choose **Export Markdown**, **Copy Markdown**, **PDF parsing**, or **Download PDF**.

<table>
  <tr>
    <td width="64%" valign="top">

| Entry point | What it does |
| --- | --- |
| **Page buttons** | Under `Submission history`: `Markdown`, `PDF`, `BibTeX` |
| **Toolbar popup** | Export buttons, Copy Markdown, and the PDF parsing task list |
| **Shortcut** | `Alt+Shift+M` (`Option+Shift+M` on macOS) exports the current paper from its abstract, PDF, or HTML page. If the popup shows "No shortcut set", click Set or open `chrome://extensions/shortcuts` |
| **Context menu** | On a paper page: "Export paper as Markdown" and (once keyed) "Export with PDF parsing"; on an arXiv link: "Export linked arXiv paper as Markdown" |
| **PDF floating button** | Bottom-right on `arxiv.org/pdf/*`; can be turned off in Settings |

    </td>
    <td width="36%" align="center" valign="middle">
      <img src="docs/screenshots/popup.png" width="300" alt="Toolbar popup" />
      <br/>
      <sub>Toolbar popup &amp; task list</sub>
    </td>
  </tr>
</table>

> [!TIP]
> Pasting a paper straight into an AI assistant? Use **Copy Markdown** from the popup or the in-page result card to copy straight to your clipboard without saving a file.

---

## Architecture

Standard mode converts a paper to Markdown entirely on your device. PDF parsing is a separate opt-in branch that calls your selected third-party provider only when you provide a key and trigger it.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#18181B', 'primaryTextColor': '#F4F4F5', 'primaryBorderColor': '#3F3F46', 'lineColor': '#71717A', 'secondaryColor': '#27272A', 'tertiaryColor': '#09090B', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
flowchart LR
    A["arXiv Page Entry (Buttons / Popup / Shortcut / Menu)"] --> B{"Export Mode"}
    B -->|Standard| C{"Official HTML?"}
    C -->|Yes| D["arxiv.org/html/"]
    C -->|No| E{"ar5iv Version?"}
    E -->|Yes| F["ar5iv Page"]
    E -->|No| G["Download Title-Named PDF"]
    D --> H["Local HTML to Markdown (Math / Tables / Citations / Frontmatter)"]
    F --> H
    H --> I["Download .md or Copy to Clipboard"]
    B -->|PDF parsing| J["PaddleOCR / MinerU (User API Key)"]
    J --> K["Poll Progress via Alarms"]
    K --> L["Download ZIP (full.md + images/)"]

    classDef surface fill:#18181B,stroke:#3F3F46,color:#F4F4F5,stroke-width:1.2px
    classDef accent fill:#C83E37,stroke:#C83E37,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,G,I,J,K,L surface
    class H accent
```

> [!IMPORTANT]
> **Zero-server privacy boundary**: No backend, no analytics, and no data collection by the developer. Standard mode runs entirely in your browser and talks only to arXiv and ar5iv. Third-party services are contacted only when you opt into PDF parsing with your own key; see Privacy Details below and [PRIVACY.md](./PRIVACY.md).

---

## Reference

<details>
<summary><strong>Settings Reference</strong></summary>

<br/>

<div align="center">
  <img src="docs/screenshots/settings.png" width="720" alt="Settings page" />
</div>

<br/>

| Setting | Description |
| --- | --- |
| Export mode | `Standard` (recommended): official HTML → ar5iv → PDF; `PDF parsing`: always parse the PDF with the selected provider (needs its key) |
| PDF parsing | Pick the provider (PaddleOCR by default, or MinerU), enter its API key and test it. Keys stay on this device and never sync |
| Ask to export | Offer to export when you open a paper |
| Metadata | Add YAML frontmatter to the top of the file |
| Desktop notifications | Notify when a PDF parsing task finishes or fails |
| PDF floating button | Show the floating button on PDF pages |
| Language | 中文 / English |
| Usage | Export counts, synced with your browser account if sync is on, never uploaded; can be reset |

Changes save automatically. "Restore defaults" also deletes saved API keys.

</details>

<details>
<summary><strong>Permissions</strong></summary>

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
| Content script on `arxiv.org/abs/*`, `arxiv.org/pdf/*`, `arxiv.org/html/*` | Adds the page buttons, result card and PDF floating button on those pages |

</details>

<details>
<summary><strong>Privacy Details</strong></summary>

- No backend, no analytics, and no data collection by the developer. Standard mode runs entirely in your browser and only talks to arXiv and ar5iv. Only PDF parsing sends anything to a third party: PaddleOCR uploads arXiv PDFs up to 50 MB as files and sends only the link for other PDFs; MinerU sends only the PDF link.
- Only when you use PDF parsing is the paper sent, with your key, to the one provider you selected (PaddleOCR or MinerU, third-party services under their own terms): MinerU gets the arXiv PDF URL; PaddleOCR gets the arXiv PDF file itself (uploaded, up to 50 MB), and only the link for non-arXiv PDFs. A PDF over 50 MB is not sent; the extension suggests switching to MinerU. The extension never switches providers on its own.
- How a provider handles and retains what you submit is governed by its own terms. Baidu AI Studio (PaddleOCR) and MinerU do not currently publish a retention period for uploaded files or parsing results. The applicable policy is the [Baidu privacy policy (in Chinese)](https://www.baidu.com/duty/yinsiquan.html). For reference only, the [PaddlePaddle AI Studio privacy policy (in Chinese)](https://aistudio.baidu.com/privacy) states that it applies to "WeChat Mini Program and mobile browsers (excluding PC)", so it does not cover the extension's API calls; it only promises to keep data "for as long as needed to provide the service". Do not send a PDF you have no right to share with a third party.
- Full policy in [PRIVACY.md](./PRIVACY.md).

</details>

<details>
<summary><strong>FAQ</strong></summary>

**Why did I get a PDF instead of Markdown?**
Neither arXiv nor ar5iv has an HTML version of that paper, so Standard mode saves the PDF. Use PDF parsing to get Markdown.

**Are images downloaded?**
Not in Standard mode. Images in the Markdown are remote links to arXiv / ar5iv.

**The popup says "No shortcut set".**
Another extension or the browser took it. Click Set in the popup or open `chrome://extensions/shortcuts`.

**Why is the PDF parsing result a ZIP?**
PaddleOCR results are saved as a ZIP laid out like MinerU's (`full.md` + `images/`), holding the Markdown and the images it uses.

More in [docs/FAQ.md](./docs/FAQ.md).

</details>

<details>
<summary><strong>Development &amp; Packaging</strong></summary>

```bash
npm install
npm run dev       # watch build
npm run build     # unpacked extension in dist/
npm run lint
npm test
npm run package   # build/arxiv-md-v<version>-chrome.zip, -firefox.zip, and SHA256SUMS.txt
```

Engineering docs: [Architecture](./docs/ARCHITECTURE.md) · [Development](./docs/DEVELOPMENT.md) · [Contributing](./CONTRIBUTING.md) · [Documentation Index](./docs/index.md).

</details>

---

## The "to Markdown" Series

| Extension | Scope | Get it |
| --- | --- | --- |
| **arXiv to Markdown** | arXiv papers (abstract, PDF, and HTML pages) | [Chrome Web Store](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| [Zhihu to Markdown](https://github.com/Tendo33/zhihu-md) | Zhihu articles, answers, questions, feeds, and hot list | [Chrome Web Store](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC, PubMed, Springer, Nature, Frontiers, MDPI, PLOS, eLife &amp; 6 more | [GitHub Releases](https://github.com/Tendo33/journal-md/releases) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">Changelog</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">Privacy Policy</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
