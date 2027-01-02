# Privacy Policy

**Last updated: 2026-12-22**

## Overview

`arXiv to Markdown` is a browser extension for arXiv abstract pages. It does not operate a project-owned backend service, but it does communicate with third-party services that are required for paper retrieval and optional conversion features.

## What The Extension Stores

The extension uses two Chrome storage areas.

### `chrome.storage.sync`

Used for settings and lightweight preferences, including:

- conversion mode
- selected PDF parsing provider
- language
- notification preference
- auto-convert prompt preference
- PDF floating button preference
- Markdown metadata preference, filename template, front matter preset, custom tags, BibTeX append preference, and local image saving preference
- theme preference (light / dark / system)
- Obsidian vault name and folder, if you fill them in
- usage statistics

Usage statistics are counters only and are never sent to a project server.

These settings, including usage statistics, live in `chrome.storage.sync`: if you use browser account sync, your browser vendor syncs them through your browser account across devices. Provider credentials are not stored here and never sync (see below).

### `chrome.storage.local`

Used for:

- API keys for the PDF parsing provider you choose (PaddleOCR, MinerU). Keys are never synced and are sent only to the matching provider. Older versions kept the MinerU token in `chrome.storage.sync`; the update moves it here: it is copied to `chrome.storage.local` and then deleted from `chrome.storage.sync`. Because keys never sync, your other devices will not receive it; if they still have your chosen provider (that choice does sync) but no key, Settings and the popup ask you to re-enter the key on that device.

It also holds PDF parsing task state, including:

- task IDs
- task status and progress
- related arXiv metadata
- result ZIP URLs
- download IDs
- error messages
- ids of PDF parsing tasks you deleted, so a restarted background worker does not download them

**Recent exports**: the last 20 papers you exported, for the list in the popup. Each entry has only the title, whether it succeeded, the time, and the browser's download number so the file can be shown in its folder.

This data is local to the browser profile that created it.

**Notes folder**: if you choose a folder in Settings, the browser gives the extension access to that folder only. The extension keeps the browser's reference to it in its own local storage (IndexedDB), writes the notes and images you save into it, and does not read your existing notes or send anything about the folder anywhere. "Turn off" in Settings removes the reference; the browser can also withdraw access at any time.

**Export progress and results** (page address, title, saved file name, error code; never the article text) are kept on your device for the 20 most recent pages, so the popup can show them after it is reopened.

**What an AI chat was given about a paper**: the page's address and identifiers, the AI site, the number of the tab it was opened in, the time, and a fingerprint (a short number) of each part that was copied. Never the text or the question. It lets the next question go back to the same chat without repeating what was given. It is kept in the browser's memory (`chrome.storage.session`), not used after 6 hours, and gone when the browser closes.

**A question that has not been asked yet** (its words, the paper ID or address, and which other open papers were to come along) is kept in the browser's memory (`chrome.storage.session`) so you can go on after closing the popup, signing in or reloading the page. It is never written to disk by the extension, and is forgotten once asked, after 30 minutes, or when the browser closes.

**Batch export** keeps its list (paper IDs, titles, saved file names, error codes) on your device so it can continue after an interruption. It stays until you clear the list. Adding open tabs reads only the addresses and titles of your arxiv.org tabs, when you open the batch page.

**Save images locally**: when it is on, the extension downloads the figures of the paper you export from arXiv / ar5iv, without cookies.

**Papers you just opened**: on an abstract page the extension checks whether arXiv has an HTML version. It keeps that page in the browser's cache on your device, so exporting or asking about the paper does not download it again. On arXiv's HTML pages it takes the copy your browser already has. At most 12 papers are kept, and none is used after two hours; expired copies are removed when the next one is stored.

**Preview**: the preview page shows the paper you opened it from. Your browser loads its figures from arXiv / ar5iv. Nothing is stored, and closing the tab discards it.

**Save to Obsidian** (shown only after you enter a vault name) writes the paper's Markdown to your device clipboard and opens an `obsidian://` link that contains the vault name, folder and note name. The link is handled by the Obsidian app on your device; the extension sends nothing to a server for this.

**Ask an AI.** When you choose a question under “Ask an AI”, the question and the text go to your device clipboard and the AI site you selected opens in a new tab. The extension sends nothing to that site and puts none of the text in its address; pasting and sending are up to you. To offer asking about several papers at once, the popup reads the addresses and titles of the papers open in the same window; it reads their text only after you tick that box and choose a question. Your choice of site is stored on this device.

Copying BibTeX writes that citation to your device clipboard. The extension requests it from arXiv and does not send it to a project server.

## Network Requests

Depending on the feature you use, the extension may make requests to:

- `https://arxiv.org/*`
- `https://export.arxiv.org/*`
- `https://ar5iv.org/*`
- `https://ar5iv.labs.arxiv.org/*`
- `https://mineru.net/*`
- `https://cdn-mineru.openxlab.org.cn/*`
- `https://paddleocr.aistudio-app.com/*` and its result-file domain `https://*.bj.bcebos.com/*`, only when you use PaddleOCR

On the preview page, a reference that has no link of its own has one to Google Scholar. Nothing is sent until you click it; then your browser opens Google Scholar with the text of that reference as the search.

### Standard Mode

In standard mode, the extension:

- reads the current arXiv page
- fetches official arXiv HTML when the paper page contains a convertible article
- fetches ar5iv HTML when the official HTML page is missing or unusable
- may call the arXiv export API as metadata fallback

Markdown generation itself happens locally in the browser.

### PDF Parsing Mode

PDF parsing is used only when you choose "PDF high-quality parsing". The extension contacts the **single** provider you selected in Settings. It never switches providers automatically; on failure it only offers a button to open Settings.

What is sent depends on where the PDF is hosted and which provider you chose:

- **PDF hosted on arXiv** (`arxiv.org`, `export.arxiv.org`): PaddleOCR receives the PDF file itself (the extension downloads it from arXiv and uploads it, up to 50 MB, i.e. 50,000,000 bytes; larger files are not sent). MinerU receives only the PDF link and downloads the paper itself.
- **Any other PDF**: both providers receive only the PDF link, never the file.

**No confirmation prompt.** Choosing a provider and saving its key in Settings is your consent to send PDFs to that provider. From then on, every way of starting a parse (popup, right-click menu, floating button and keyboard shortcut) sends the PDF right away, whether or not it is hosted on arXiv, with no confirmation prompt and no runtime permission request. The extension does not check each paper's license, so don't start a PDF parse for papers you aren't allowed to share with a third party. Without a key, nothing is sent.

#### PaddleOCR (default)

The extension sends your access token and the model name to `paddleocr.aistudio-app.com`, operated by Baidu (AI Studio). For papers hosted on arXiv (`arxiv.org`, `export.arxiv.org`), the extension downloads the public PDF itself and uploads the PDF file (up to 50 MB), because AI Studio does not accept arXiv links. A PDF larger than 50 MB is stopped before upload: nothing is sent to AI Studio, and the extension suggests switching to MinerU, which takes the link; for any other PDF it sends only the PDF link (`fileUrl`) and does not upload the file. The parse result (Markdown text and figure images) is then downloaded from Baidu's storage domain `*.bj.bcebos.com`. Access to both domains is granted when you install or update the extension, but the extension contacts them only when you use PaddleOCR.

#### MinerU

MinerU is operated by 上海人工智能创新中心（上海人工智能实验室） (Shanghai Artificial Intelligence Innovation Center / Shanghai AI Laboratory), the operator named in its 「OpenDataLab」个人信息保护政策 (Chinese only): https://sso.openxlab.org.cn/protocol/privacy

The extension sends your MinerU bearer token, the PDF link for the selected paper, the model and language options, and the arXiv ID as task metadata to `mineru.net`. It does not upload the PDF file. MinerU processes the paper on its own service and returns a ZIP result URL (`cdn-mineru.openxlab.org.cn`), which the extension downloads. MinerU's domain access is unchanged from earlier versions and is granted at install.

Parsing providers are third parties, and their own terms govern how they process and retain what you submit. Neither Baidu AI Studio (PaddleOCR) nor MinerU publishes a specific retention period for uploaded files or parse results. The applicable policy is the [Baidu privacy policy (in Chinese)](https://www.baidu.com/duty/yinsiquan.html) (百度隐私权保护声明). For reference, the [PaddlePaddle AI Studio privacy policy (in Chinese)](https://aistudio.baidu.com/privacy) (【飞桨AiStudio】隐私政策) states that it applies to access via "WeChat Mini Program and mobile browsers (excluding PC)" (「微信小程序、移动端浏览器（不含PC端）」), so it does not cover API calls made by this extension; it defers to the Baidu privacy policy for anything it doesn't address. That AI Studio policy says only that information is kept "for the period necessary to provide the service". Don't send PDFs you aren't allowed to share with a third party.

### Optional Local Agent / MCP Bridge (Loopback Only)

If you explicitly enable the optional **Agent / MCP & Direct Vault Save** bridge in Settings, the extension connects over WebSocket strictly to `ws://127.0.0.1:<port>` (default port `17390`) on your own computer so a local MCP server ([`to-md-mcp`](https://github.com/Tendo33/to-md-mcp)) can export papers or write Markdown directly to your local vault.

- **Off by default**: no local socket connection is attempted until you enable the bridge.
- **Loopback only**: requests never leave `127.0.0.1` and require no extra permissions.
- **Local-only credentials**: bridge configuration and pairing tokens are kept exclusively in `chrome.storage.local` (never synced) and stop immediately when disabled.

## What The Extension Does Not Do

- It does not send your browsing history to a project-owned server.
- It does not upload arbitrary local files from your machine.
- It does not require an account with this project.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `storage` | Save settings, statistics, and task state |
| `downloads` | Save Markdown, PDF, and PDF parsing results |
| `offscreen` | Chrome / Edge only: open a hidden local extension page to trigger Blob downloads with their intended filenames so other extensions cannot reset exported filenames to `download.md` |
| `activeTab` | Read metadata from the current arXiv page |
| `clipboardWrite` | Copy the paper's Markdown to the clipboard when you click Copy Markdown or Save to Obsidian in the popup |
| `notifications` | Show optional task and completion notifications |
| `alarms` | Periodically wake the background worker while PDF parsing tasks or batch exports are running; cleared when no task or batch is active |
| `contextMenus` | Add right-click menu items on arXiv abs/pdf/html pages and on links to arXiv papers (PDF parsing items appear only when a key is set for the selected provider) |
| `https://arxiv.org/*` | Read current paper pages, fetch official arXiv HTML, BibTeX citations, and arXiv PDFs |
| `https://export.arxiv.org/*` | Fetch arXiv metadata XML fallback and export-mirror PDFs |
| `https://ar5iv.org/*`, `https://ar5iv.labs.arxiv.org/*` | Fetch ar5iv HTML and figure images when official arXiv HTML is unavailable |
| `https://mineru.net/*`, `https://cdn-mineru.openxlab.org.cn/*` | Submit MinerU PDF parsing tasks and download result ZIPs; contacted only when you use MinerU |
| `https://paddleocr.aistudio-app.com/*` | Submit PaddleOCR parsing tasks; contacted only when you use PaddleOCR |
| `https://*.bj.bcebos.com/*` | Download the PaddleOCR parse result (Markdown and figure images) from Baidu's storage; contacted only when you use PaddleOCR |
| `declarativeNetRequestWithHostAccess` | Remove the `Origin` header on this extension's own requests to `paddleocr.aistudio-app.com` only |

All permissions are granted once, when you install or update the extension. The extension never asks for more permissions while you use it.

## Your Choices

You can:

- remove any provider key in Settings (without a key, nothing is sent to that provider)
- disable notifications
- clear completed or failed PDF parsing tasks from the popup
- uninstall the extension to remove its local extension data from the profile

If browser sync is enabled, synced settings may also need to be cleared from the same browser account.

## Open Source

This project is open source. You can inspect the current implementation here:

[https://github.com/Tendo33/arxiv-md](https://github.com/Tendo33/arxiv-md)

## Contact

If you have questions about privacy or data handling, please open an issue in the repository.
