<div align="center">

<img src="docs/assets/hero.webp" alt="arXiv to Markdown" width="100%" />

<br />

<h3>读 arXiv 论文时，一键存成干净的 Markdown，或者带着问题直接去问 AI。公式、表格和引用都在。</h3>

<p>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/chrome-web-store/v/pphdggfbjddgdljndgdablkhbdpbfnbd?style=flat&label=Chrome%20Web%20Store&labelColor=0D1117&color=E0524B&logo=googlechrome&logoColor=E5E7EB" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/badge/Chrome-121%2B-1F2937?style=flat&labelColor=0D1117&logo=googlechrome&logoColor=E5E7EB" alt="Chrome 121+" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-1F2937?style=flat&labelColor=0D1117" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1F2937?style=flat&labelColor=0D1117" alt="MIT License" /></a>
</p>

<p>
  <a href="#快速开始">快速开始</a> &nbsp;·&nbsp;
  <a href="#核心亮点">核心亮点</a> &nbsp;·&nbsp;
  <a href="#界面预览">界面预览</a> &nbsp;·&nbsp;
  <a href="#导出架构">导出架构</a> &nbsp;·&nbsp;
  <a href="#参考文档">参考文档</a>
</p>

<sub><strong>简体中文</strong> &nbsp;/&nbsp; <a href="README_en.md">English</a></sub>

<br />
<br />

<img src="docs/assets/showcase.webp" alt="arXiv to Markdown Showcase" width="100%" />

<sub>arXiv 摘要页内嵌导出按钮与工具栏弹窗（截图中的论文为演示页，界面随系统自动适配浅色与深色模式）</sub>

</div>

---

## 问 AI 时，粘贴出来是这样

在《Attention Is All You Need》上点「讲清思路」，粘贴到 AI 里的内容（中间省略了）：

<!-- ask-sample -->
```text
用我能听懂的话讲清楚这篇的核心思路：它要解决什么问题，关键想法是什么，为什么有效。

---

# Attention Is All You Need ……
### 3.2.1 Scaled Dot-Product Attention ……
$$ \mathrm{Attention}(Q,K,V)=\mathrm{softmax}(\frac{QK^{T}}{\sqrt{d_{k}}})V\tag{1} $$ ……
### 6.1 Machine Translation ……
| Model | BLEU / EN-DE | BLEU / EN-FR |
| --- | --- | --- |
| Transformer (big) | **28.4** | **41.8** | ……

---

以上是节选。没有带上的部分：Acknowledgements；References。如果回答要用到它们，请直接说明。
```
<!-- /ask-sample -->

公式是 LaTeX，表格还是表格，没带的部分也写明，AI 就不会拿节选当全文。

---

## 核心亮点

- **带着问题去问 AI** — 点一个现成的问题（「讲清思路」「结论可靠吗」「怎么复现」），或自己写一个，内容和问题就一起复制好，并打开你选的 AI 网站，粘贴就能问。自动带上用得上的章节，没带的会写明，也能几个标签页一起比较。不需要 API Key，扩展不会替你发送。
- **官方 HTML 优先回退** — 在 arXiv 摘要页 `Submission history` 下方注入「保存 Markdown」「下载 PDF」「复制 BibTeX」按钮。标准模式优先转换官方 HTML，缺失时回退至 ar5iv；两者均没有 HTML 版时，在本机读出 PDF 里的文字存成 Markdown，并写明公式、表格可能不全（Chrome）；要完整公式再用 PDF 解析。PDF 按论文标题下载（如 `Attention Is All You Need (2017).pdf`）。
- **公式、表格与学术结构保留** — LaTeX 公式保留为 `$...$` / `$$...$$`，表格转为 GFM（不含公式的合并单元格表格保留 HTML）；正文引用转为脚注 `[^n]`，悬停即可看到参考文献。支持自定义文件名模板（`{title}`、`{id}`、`{author}`、`{date}`）、可选 YAML frontmatter（**标准** / **Obsidian** 预设，支持自定义标签）与 BibTeX 一键复制。
- **直接复制给 AI 或笔记工具** — 工具栏弹窗与导出后的页面结果卡片均提供「复制 Markdown」，无需落盘即可粘贴进 Obsidian、Logseq、Zotero 或大模型对话。带操作按钮的卡片保留到手动关闭，其他已完成卡片 10 秒后收起（悬停或聚焦时暂停计时）；右下角弹出的成功卡片会挡住正文，一律 10 秒后收起。
- **先看再存，只留需要的部分** — 弹窗里点「先看内容，挑章节」，在新标签页看完整内容（公式、表格、图片都渲染好），取消勾选不要的章节，或一键去掉参考文献和附录，再复制或保存；字数实时更新。
- **直接存进笔记库** — 在设置里选一次笔记文件夹，之后点「保存到 …」就把 `.md` 和图片写进去，图片放在 `images/`。浏览器收回权限时，弹窗里点一下即可恢复。Firefox 等不支持直接写文件夹的浏览器可以填 Obsidian 库名，用「存入 Obsidian」新建笔记，图片改用 ZIP 下载。
- **批量导出** — 弹窗底部「更多」里进入「批量导出」，粘贴编号、链接或参考文献，也可以一次加入已打开的论文标签页；后台逐篇转换，请求间隔 3 秒，可暂停、可重试，关掉页面也会继续。
- **Agent / MCP 本地桥接（可选，零新增权限）** — 默认关闭；开启后通过本机回环 `ws://127.0.0.1:17390` + Pairing Token 通信。使用统一零依赖包 [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp)（`npx -y to-md-mcp`，一条配置同时接管 arXiv / 知乎 / 期刊三插件）。
- **可选 PDF 解析（PaddleOCR / MinerU）** — 针对没有 HTML 版本的论文，填入自有 API Key 即可后台解析 PDF，支持默认 PaddleOCR（含免费额度）或 MinerU。结果存进笔记文件夹，或下载为含图片的 ZIP，弹窗实时追踪任务进度。
- **多个入口，一次点击** — 弹窗只有一个主按钮，点完就在原位变成进度和结果；还有页面按钮、右键菜单、快捷键 `Alt+Shift+M` 以及 PDF 页、HTML 阅读页右下角的悬浮按钮（摘要页的按钮滚出屏幕时也会出现）。原生支持中英文界面，浅色与深色模式均通过 WCAG AA 对比度校验。
- **本地运行与零自建服务器** — 无后端服务、无统计埋点。标准模式完全在浏览器本地执行，仅访问 arXiv 与 ar5iv；第三方解析服务的 API Key 仅存在本机 `chrome.storage.local`，不跨设备同步。

---

## 快速开始

### 安装

- **Chrome**：从 [Chrome 应用商店](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) 安装。需要 Chrome 121 或更高版本。
- **Edge / Firefox**：计划中，尚未上架。
- **从源码构建加载**：

```bash
git clone https://github.com/Tendo33/arxiv-md.git
cd arxiv-md
npm install
npm run build
```

打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择生成的 `dist/` 目录。

### 使用方式

1. 打开任意 arXiv 论文页，例如 <https://arxiv.org/abs/1706.03762>。
2. 点击页面上的「保存 Markdown」，或点击「下载 PDF」「复制 BibTeX」获取按标题命名的 PDF 与引用。
3. 也可点击工具栏图标，在弹窗里选择「导出 Markdown」「复制 Markdown」「PDF 解析」或「下载 PDF」。

| 入口 | 说明 |
| --- | --- |
| **页面按钮** | 摘要页 `Submission history` 下方：保存 Markdown、下载 PDF、复制 BibTeX |
| **工具栏弹窗** | 当前论文导出操作、复制 Markdown 与 PDF 解析任务列表 |
| **快捷键** | `Alt+Shift+M`（macOS 为 `Option+Shift+M`），在摘要页、PDF 页、HTML 页导出当前论文；弹窗显示「未设置快捷键」时点「去设置」或访问 `chrome://extensions/shortcuts` |
| **右键菜单** | 论文页：「导出论文为 Markdown」，填好 Key 后出现「用 PDF 解析导出」；arXiv 链接：「导出链接指向的论文为 Markdown」 |
| **悬浮按钮** | `arxiv.org/pdf/*` 和 `arxiv.org/html/*` 页右下角；摘要页的按钮不在屏幕内时也显示，手机上不用再往下翻。指到「问 AI」就列出现成的问题，点一个就复制好并打开你选的 AI 网站；摘要页的按钮下面也直接列着。可在设置中关闭 |
| **列表页挑选** | 在 arXiv 列表页、搜索结果页、作者页打开弹窗，点「挑选论文」勾选后批量导出 |

> [!TIP]
> 想把论文内容直接喂给 AI 对话？在弹窗或页面结果卡片里点击「复制 Markdown」即可一步写入剪贴板，不产生多余下载文件。

---

## 界面预览

<div align="center">

<img src="docs/screenshots/ask.png" alt="预览页：选好问题后自动勾选要带的部分" width="820" />

<sub><strong>先看内容，再问 AI</strong> — 选一个问题，用得上的章节自动勾好，顶栏写明带了多少</sub>

<br />
<br />

<img src="docs/screenshots/page-entry.png" alt="页面内按钮与结果卡片" width="820" />

<sub><strong>页面内按钮与结果卡片</strong> — 摘要页直接导出 .md、按标题下载 PDF 或复制 Markdown</sub>

<br />
<br />

<img src="docs/screenshots/markdown-output.png" alt="导出的 Markdown 文件" width="820" />

<sub><strong>导出产物</strong> — 保留 YAML frontmatter、LaTeX 公式、表格与引用结构</sub>

<br />
<br />

<img src="docs/screenshots/popup.png" alt="工具栏弹窗" width="360" />

<sub><strong>工具栏弹窗</strong> — 上半部分保存和复制，下半部分问 AI</sub>

<br />
<br />

<img src="docs/screenshots/settings.png" alt="设置页" width="760" />

<sub><strong>设置页</strong> — 选好笔记文件夹，之后一次点击就把正文和图片存进去</sub>

</div>

---

## 导出架构

标准模式完全在浏览器本地完成 HTML → Markdown 转换；PDF 解析为独立的可选支路，仅在你配置 Key 并主动触发时调用所选第三方服务。

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#111827', 'primaryTextColor': '#F3F4F6', 'primaryBorderColor': '#374151', 'lineColor': '#6B7280', 'secondaryColor': '#1F2937', 'tertiaryColor': '#0D1117', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
flowchart LR
    A["arXiv 页面入口 (按钮 / 弹窗 / 快捷键 / 右键)"] --> B{"导出方式"}
    B -->|标准模式| C{"存在官方 HTML?"}
    C -->|有| D["arxiv.org/html/"]
    C -->|无| E{"存在 ar5iv?"}
    E -->|有| F["ar5iv 页面"]
    E -->|无| G["由你选择：下载 PDF 或解析 PDF"]
    D --> H["本地 HTML 转 Markdown (公式 / 表格 / 引用 / Frontmatter)"]
    F --> H
    H --> I["下载 .md 或复制剪贴板"]
    B -->|PDF 解析| J["PaddleOCR / MinerU (用户自有 API Key)"]
    J --> K["alarms 定时轮询任务进度"]
    K --> L["写入笔记文件夹或下载 ZIP"]

    classDef surface fill:#111827,stroke:#374151,color:#F3F4F6,stroke-width:1.2px
    classDef accent fill:#E0524B,stroke:#E0524B,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,G,I,J,K,L surface
    class H accent
```

> [!IMPORTANT]
> **零服务器与隐私边界**：扩展没有自己的服务器，开发者不收集你的数据，也没有统计或埋点。标准模式完全在你的浏览器里完成，只访问 arXiv 和 ar5iv。只有主动使用 PDF 解析时才会将内容发给你选定的第三方服务；详细说明见下方「隐私边界」与 [PRIVACY.md](./PRIVACY.md)。

---

### 从仓库内 `mcp/` 迁移

仓库自带的 `mcp/bin.js` 已删除，能力全部由 [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) 提供，不需要再克隆仓库：

1. 把 AI 客户端配置里的 `"command": "node", "args": ["…/arxiv-md/mcp/bin.js"]` 换成 `"command": "npx", "args": ["-y", "to-md-mcp"]`。
2. 原来的 `ARXIV_MD_PORT` / `ARXIV_MD_TOKEN` 环境变量继续有效，扩展里的密钥不用改。
3. 工具名去掉了前缀：`arxiv_save_paper` → `save_url`，`arxiv_read_paper` → `read_url`，`arxiv_save_active_tab` → `save_active_tab`，`arxiv_batch_save` → `batch_save`，列表参数 `papers` 改叫 `urls`，`arxiv_convert_html` → `convert_offline`（`html` 改叫 `content`，并加 `format: "arxiv_html"`），`arxiv_bridge_status` → `bridge_status`。

## 参考文档

### 隐私边界

- 扩展没有自己的服务器，开发者不收集你的数据，也没有统计或埋点。标准模式完全在你的浏览器里完成，只访问 arXiv 和 ar5iv。只有使用 PDF 解析时才会发给第三方：PaddleOCR 会上传 arXiv 上 50MB 以内的 PDF 文件，其他 PDF 只发链接；MinerU 只发 PDF 链接。
- 只有你主动使用 PDF 解析时，论文才会和你的 Key 一起发给你选定的那一个服务（PaddleOCR 或 MinerU，均为第三方服务，受其条款约束）：MinerU 收到 arXiv PDF 链接；PaddleOCR 收到 arXiv PDF 文件本身（上传，50 MB 以内），非 arXiv 的 PDF 只发链接；超过 50 MB 的 PDF 不会发送，扩展会提示改用 MinerU。扩展不会自动切换服务。
- 解析服务如何处理和保留你提交的内容由其自身条款决定。百度 AI Studio（PaddleOCR）和 MinerU 目前都没有公开上传文件和解析结果的具体保留期限；适用的政策是[百度隐私权保护声明（中文）](https://www.baidu.com/duty/yinsiquan.html)；[飞桨 AI Studio 隐私政策](https://aistudio.baidu.com/privacy)正文写明适用于「微信小程序、移动端浏览器（不含PC端）」，不覆盖插件的 API 调用，仅作参考，其中只写了"在提供服务所需的期限内保存"。请不要发送你无权分享给第三方的 PDF。
- 完整政策见 [PRIVACY.md](./PRIVACY.md)。

### 本地开发与构建

```bash
npm install
npm run dev       # 监听构建
npm run build     # 输出未打包扩展到 dist/
npm run lint
npm test
npm run package   # build/arxiv-md-v<version>-chrome.zip 与 -firefox.zip，外加 SHA256SUMS.txt
```

工程文档：[架构设计](./docs/ARCHITECTURE.md) · [开发与发版](./docs/DEVELOPMENT.md) · [贡献指南](./CONTRIBUTING.md) · [完整文档索引](./docs/index.md)。

<details>
<summary><strong>设置项与权限明细（Settings &amp; Permissions）</strong></summary>

#### 设置项

| 设置项 | 说明 |
| --- | --- |
| 导出方式 | `标准`（推荐）：官方 HTML → ar5iv → PDF 里的文字（Chrome，公式、表格可能不全）；`PDF 解析`：总是用选定的服务解析 PDF（需要对应的 Key） |
| 笔记文件夹 / Obsidian 库 | 选一次后直接写入 `.md` 和图片；浏览器不支持选文件夹时用 Obsidian 库名新建笔记 |
| 图片存到本地 | 存文件夹时一起保存图片（默认开启），下载时打成 ZIP（默认关闭）；复制保留在线链接 |
| 文件名模板 | 默认 `{title} ({year})` |
| PDF 解析 | 选择解析服务（默认 PaddleOCR，也可选 MinerU），填写并测试 API Key。Key 只存在本机，不会同步 |
| 询问是否导出 | 打开论文时询问是否导出 |
| 元数据 | 在文件开头写入 YAML frontmatter |
| 桌面通知 | PDF 解析任务完成或失败时通知 |
| 悬浮按钮 | 在 PDF 页、HTML 阅读页显示悬浮导出按钮；摘要页的按钮不在屏幕内时也显示 |
| 界面语言 | 跟随浏览器 / 中文 / English |
| 使用统计 | 导出次数，开启浏览器同步时随账号同步，不会上传，可重置 |

改动自动保存。「恢复默认」只重置选项，不动 API Key、笔记文件夹、Obsidian 库、配对密钥和导出记录。导出失败时可在弹窗里「复制诊断信息」，内容只有扩展版本、页面类型、错误码、路径和耗时。

#### 权限说明

| 权限 | 用途 |
| --- | --- |
| `storage` | 设置（含选定的 PDF 解析服务）和使用统计存在 `chrome.storage.sync`，开启浏览器同步时会随浏览器账号同步；各服务的 API Key 和 PDF 解析任务状态存在 `chrome.storage.local`，只留在本机。旧版本存在同步区的 MinerU Key 会移到本机（先复制到 local，再从同步区删除） |
| `downloads` | 把 Markdown、PDF 或 PDF 解析结果保存到本地 |
| `offscreen` | 后台离屏页面支持 |
| `activeTab` | 读取你当前打开的 arXiv 页面，用于导出 |
| `clipboardWrite` | 弹窗里的「复制 Markdown」把正文写进剪贴板 |
| `notifications` | PDF 解析任务完成或失败时发桌面通知 |
| `alarms` | PDF 解析任务进行中时定时唤醒后台、轮询进度 |
| `contextMenus` | 提供右键菜单入口 |
| `arxiv.org`、`export.arxiv.org` | 读取论文 HTML、元数据和 PDF |
| `ar5iv.org`、`ar5iv.labs.arxiv.org` | 官方 HTML 不可用时读取 ar5iv 版本 |
| `mineru.net`、`cdn-mineru.openxlab.org.cn` | 仅在你使用 MinerU 时提交任务、下载结果 |
| `paddleocr.aistudio-app.com` | 仅在你使用 PaddleOCR 时提交任务 |
| `*.bj.bcebos.com` | 仅在你使用 PaddleOCR 时访问；PaddleOCR 的解析结果和图片从这个百度存储域名下载 |
| `declarativeNetRequestWithHostAccess` | 只去掉本扩展发往 `paddleocr.aistudio-app.com` 的请求的 `Origin` 头 |
| 内容脚本：`arxiv.org/abs/*`、`arxiv.org/pdf/*`、`arxiv.org/html/*` | 在这些页面注入导出按钮、结果卡片和悬浮按钮 |

</details>

<details>
<summary><strong>常见问题（FAQ）</strong></summary>

**为什么有的论文导出的是 PDF？**
arXiv 和 ar5iv 都没有这篇论文的 HTML 版。Chrome 里会在本机读出 PDF 中的文字存成 Markdown，笔记和弹窗都会写明来自 PDF、公式和表格可能不全；要完整公式，点「从 PDF 解析」（需要自己的 Key）。扫描版 PDF 里没有文字，读不出来，Firefox 也不支持这一步：这时会说明原因，由你选「下载 PDF」或「从 PDF 解析」，不会把 PDF 当成导出成功。

**图片会下载到本地吗？**
选了笔记文件夹时会，图片放在笔记旁的 `images/`。直接下载时打开「图片存到本地」，会得到含图片的 ZIP。复制的 Markdown 始终用 arXiv / ar5iv 的在线链接。

**弹窗显示「未设置快捷键」？**
通常是被其他扩展或浏览器占用。点弹窗里的「去设置」，或打开 `chrome://extensions/shortcuts` 自行指定。

**PDF 解析的结果为什么是 ZIP？**
解析结果包含 Markdown 正文和它引用的图片，直接下载时打成一个 ZIP；选了笔记文件夹时会直接写进去。

更多解答见 [docs/FAQ.md](./docs/FAQ.md)。

</details>

---

## 「to Markdown」系列

三款扩展共享同一套界面语言与导出习惯，分别覆盖 arXiv 预印本、知乎与期刊论文全文：

| 扩展 | 适用场景 | 获取方式 |
| --- | --- | --- |
| **arXiv to Markdown** | arXiv 论文（摘要页、PDF、HTML） | [Chrome 应用商店](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| [Zhihu to Markdown](https://github.com/Tendo33/zhihu-md) | 知乎专栏文章、回答、问题、信息流、热榜 | [Chrome 应用商店](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC、PubMed、Springer、Nature、Frontiers、MDPI、PLOS、eLife 等 14 平台 | [Chrome 应用商店](https://chromewebstore.google.com/detail/journal-to-markdown/dkkgncllehhjdfhmelmlpgnpopmgaggo) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">更新日志</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">隐私声明</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
