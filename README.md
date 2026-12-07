<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
  <img alt="arXiv to Markdown" src="docs/assets/hero-light.svg" width="100%">
</picture>

<br/>

<p><strong>把 arXiv 论文一键保存为干净的 Markdown，保留 LaTeX 公式与结构，并自动按标题命名 PDF。</strong></p>

<p>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/chrome-web-store/v/pphdggfbjddgdljndgdablkhbdpbfnbd?style=flat-square&label=Chrome%20Web%20Store&labelColor=18181B&color=C83E37&logo=googlechrome&logoColor=E4E4E7" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd"><img src="https://img.shields.io/badge/Chrome-121%2B-27272A?style=flat-square&labelColor=18181B&logo=googlechrome&logoColor=E4E4E7" alt="Chrome 121+" /></a>
  <a href="src/manifest.json"><img src="https://img.shields.io/badge/Manifest-V3-27272A?style=flat-square&labelColor=18181B" alt="Manifest V3" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-27272A?style=flat-square&labelColor=18181B" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-27272A?style=flat-square&labelColor=18181B" alt="MIT License" /></a>
</p>

<p>
  <a href="#快速开始">快速开始</a> &nbsp;&middot;&nbsp;
  <a href="#核心能力">核心能力</a> &nbsp;&middot;&nbsp;
  <a href="#界面预览">界面预览</a> &nbsp;&middot;&nbsp;
  <a href="#导出架构">导出架构</a> &nbsp;&middot;&nbsp;
  <a href="#参考文档">参考文档</a>
</p>

<sub><strong>简体中文</strong> &nbsp;·&nbsp; <a href="README_en.md">English</a></sub>

</div>

> [!NOTE]
> **「to Markdown」系列**：**arXiv to Markdown** · [Zhihu to Markdown](https://github.com/Tendo33/zhihu-md) · [Journal to Markdown](https://github.com/Tendo33/journal-md) — 三款扩展共享同一套界面与导出习惯，分别覆盖 arXiv 预印本、知乎与期刊论文全文。

---

## 界面预览

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/hero-light.png">
  <img src="docs/screenshots/hero-light.png" width="860" alt="arXiv 摘要页上的导出按钮和扩展弹窗">
</picture>

<sub>arXiv 摘要页内嵌导出按钮与工具栏弹窗（截图中的论文为演示页）</sub>

</div>

<br/>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/page-entry.png" alt="页面内按钮与结果卡片" />
      <br/>
      <sub><strong>页面内按钮与结果卡片</strong> — 摘要页直接导出与复制</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/markdown-output.png" alt="导出的 Markdown 文件" />
      <br/>
      <sub><strong>导出产物</strong> — 保留 LaTeX 公式、表格与引用结构</sub>
    </td>
  </tr>
</table>

---

## 核心能力

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>01 · 官方 HTML 优先回退</h3>
      在 arXiv 摘要页 <code>Submission history</code> 下方注入 <code>Markdown</code>、<code>PDF</code>、<code>BibTeX</code> 按钮。标准模式优先转换官方 HTML 版，缺失时回退至 ar5iv；两者均不可用时下载 PDF 并按论文标题命名（如 <code>Attention Is All You Need (2017).pdf</code>）。
    </td>
    <td width="50%" valign="top">
      <h3>02 · 公式、表格与学术结构保留</h3>
      LaTeX 公式保留为 <code>$...$</code> / <code>$$...$$</code>；简单表格转为 GFM，含合并单元格的表格保留 HTML；正文引用链接到参考文献，脚注转为 <code>[^n]</code>。支持可选 YAML frontmatter（<code>title</code>、<code>arxiv_id</code>、<code>source</code>、<code>authors</code>、<code>year</code>）与 BibTeX 一键复制。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>03 · 直接复制给 AI 或笔记工具</h3>
      工具栏弹窗与导出后的页面结果卡片均提供「复制 Markdown」，无需落盘即可粘贴进 Obsidian、Logseq、Zotero 或大模型对话。带操作按钮的卡片保留到手动关闭，其他已完成卡片 10 秒后收起（悬停或聚焦时暂停计时）。
    </td>
    <td width="50%" valign="top">
      <h3>04 · 可选 PDF 解析（PaddleOCR / MinerU）</h3>
      针对没有 HTML 版本的论文，填入自己的 API Key 即可后台解析 PDF，支持默认 PaddleOCR（含免费额度）或 MinerU。PaddleOCR 结果保存为与 MinerU 同样结构的 ZIP 包（<code>full.md</code> + <code>images/</code>），弹窗实时追踪任务进度。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>05 · 多入口与双语深浅主题</h3>
      覆盖页面按钮、工具栏弹窗、右键菜单、快捷键 <code>Alt+Shift+M</code> 以及 <code>arxiv.org/pdf/*</code> 右下角悬浮按钮。原生支持中英文界面，自适应浅色与深色模式。
    </td>
    <td width="50%" valign="top">
      <h3>06 · 本地运行与零自建服务器</h3>
      无后端服务、无统计埋点。标准模式完全在浏览器本地执行，仅访问 arXiv 与 ar5iv；第三方解析服务的 API Key 仅存在本机 <code>chrome.storage.local</code>，不跨设备同步。
    </td>
  </tr>
</table>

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
2. 点击页面上的 `Markdown` 按钮下载 `.md` 文件，或点击 `PDF` / `BibTeX` 获取按标题命名的 PDF 与引用。
3. 也可点击工具栏图标，在弹窗里选择「导出 Markdown」「复制 Markdown」「PDF 解析」或「下载 PDF」。

<table>
  <tr>
    <td width="64%" valign="top">

| 入口 | 说明 |
| --- | --- |
| **页面按钮** | 摘要页 `Submission history` 下方：`Markdown`、`PDF`、`BibTeX` |
| **工具栏弹窗** | 当前论文导出操作、复制 Markdown 与 PDF 解析任务列表 |
| **快捷键** | `Alt+Shift+M`（macOS 为 `Option+Shift+M`），在摘要页、PDF 页、HTML 页导出当前论文；弹窗显示「未设置快捷键」时点「去设置」或访问 `chrome://extensions/shortcuts` |
| **右键菜单** | 论文页：「导出论文为 Markdown」，填好 Key 后出现「用 PDF 解析导出」；arXiv 链接：「导出链接指向的论文为 Markdown」 |
| **PDF 悬浮按钮** | `arxiv.org/pdf/*` 页右下角，可在设置中关闭 |

    </td>
    <td width="36%" align="center" valign="middle">
      <img src="docs/screenshots/popup.png" width="300" alt="工具栏弹窗" />
      <br/>
      <sub>工具栏弹窗与任务列表</sub>
    </td>
  </tr>
</table>

> [!TIP]
> 想把论文内容直接喂给 AI 对话？在弹窗里点击「复制 Markdown」即可一步写入剪贴板，不产生多余下载文件。

---

## 导出架构

标准模式完全在浏览器本地完成 HTML → Markdown 转换；PDF 解析为独立的可选支路，仅在你配置 Key 并主动触发时调用所选第三方服务。

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#18181B', 'primaryTextColor': '#F4F4F5', 'primaryBorderColor': '#3F3F46', 'lineColor': '#71717A', 'secondaryColor': '#27272A', 'tertiaryColor': '#09090B', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
flowchart LR
    A["arXiv 页面入口 (按钮 / 弹窗 / 快捷键 / 右键)"] --> B{"导出方式"}
    B -->|标准模式| C{"存在官方 HTML?"}
    C -->|有| D["arxiv.org/html/"]
    C -->|无| E{"存在 ar5iv?"}
    E -->|有| F["ar5iv 页面"]
    E -->|无| G["下载按标题命名的 PDF"]
    D --> H["本地 HTML 转 Markdown (公式 / 表格 / 引用 / Frontmatter)"]
    F --> H
    H --> I["下载 .md 或复制剪贴板"]
    B -->|PDF 解析| J["PaddleOCR / MinerU (用户自有 API Key)"]
    J --> K["alarms 定时轮询任务进度"]
    K --> L["下载 ZIP (full.md + images/)"]

    classDef surface fill:#18181B,stroke:#3F3F46,color:#F4F4F5,stroke-width:1.2px
    classDef accent fill:#C83E37,stroke:#C83E37,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,G,I,J,K,L surface
    class H accent
```

> [!IMPORTANT]
> **零服务器与隐私边界**：扩展没有自己的服务器，开发者不收集你的数据，也没有统计或埋点。标准模式完全在你的浏览器里完成，只访问 arXiv 和 ar5iv。只有主动使用 PDF 解析时才会将内容发给你选定的第三方服务；详细传输规则与保留政策见下方「隐私说明」与 [PRIVACY.md](./PRIVACY.md)。

---

## 参考文档

<details>
<summary><strong>设置项说明（Settings）</strong></summary>

<br/>

<div align="center">
  <img src="docs/screenshots/settings.png" width="720" alt="设置页" />
</div>

<br/>

| 设置项 | 说明 |
| --- | --- |
| 导出方式 | `标准`（推荐）：官方 HTML → ar5iv → PDF；`PDF 解析`：总是用选定的服务解析 PDF（需要对应的 Key） |
| PDF 解析 | 选择解析服务（默认 PaddleOCR，也可选 MinerU），填写并测试 API Key。Key 只存在本机，不会同步 |
| 询问是否导出 | 打开论文时询问是否导出 |
| 元数据 | 在文件开头写入 YAML frontmatter |
| 桌面通知 | PDF 解析任务完成或失败时通知 |
| PDF 页悬浮按钮 | 在 PDF 页显示悬浮导出按钮 |
| 界面语言 | 中文 / English |
| 使用统计 | 导出次数，开启浏览器同步时随账号同步，不会上传，可重置 |

改动自动保存。「恢复默认」会同时删除已保存的 API Key。

</details>

<details>
<summary><strong>权限说明（Permissions）</strong></summary>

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
| 内容脚本：`arxiv.org/abs/*`、`arxiv.org/pdf/*`、`arxiv.org/html/*` | 在这些页面注入导出按钮、结果卡片和 PDF 页悬浮按钮 |

</details>

<details>
<summary><strong>隐私说明（Privacy Details）</strong></summary>

- 扩展没有自己的服务器，开发者不收集你的数据，也没有统计或埋点。标准模式完全在你的浏览器里完成，只访问 arXiv 和 ar5iv。只有使用 PDF 解析时才会发给第三方：PaddleOCR 会上传 arXiv 上 50MB 以内的 PDF 文件，其他 PDF 只发链接；MinerU 只发 PDF 链接。
- 只有你主动使用 PDF 解析时，论文才会和你的 Key 一起发给你选定的那一个服务（PaddleOCR 或 MinerU，均为第三方服务，受其条款约束）：MinerU 收到 arXiv PDF 链接；PaddleOCR 收到 arXiv PDF 文件本身（上传，50 MB 以内），非 arXiv 的 PDF 只发链接；超过 50 MB 的 PDF 不会发送，扩展会提示改用 MinerU。扩展不会自动切换服务。
- 解析服务如何处理和保留你提交的内容由其自身条款决定。百度 AI Studio（PaddleOCR）和 MinerU 目前都没有公开上传文件和解析结果的具体保留期限；适用的政策是[百度隐私权保护声明（中文）](https://www.baidu.com/duty/yinsiquan.html)；[飞桨 AI Studio 隐私政策](https://aistudio.baidu.com/privacy)正文写明适用于「微信小程序、移动端浏览器（不含PC端）」，不覆盖插件的 API 调用，仅作参考，其中只写了"在提供服务所需的期限内保存"。请不要发送你无权分享给第三方的 PDF。
- 完整声明见 [PRIVACY.md](./PRIVACY.md)。

</details>

<details>
<summary><strong>常见问题（FAQ）</strong></summary>

**为什么有的论文导出的是 PDF？**
arXiv 和 ar5iv 都没有这篇论文的 HTML 版本时，标准模式会保存 PDF。想要 Markdown 请用 PDF 解析。

**图片会下载到本地吗？**
标准模式不会。Markdown 里的图片是指向 arXiv / ar5iv 的远程链接。

**弹窗显示「未设置快捷键」？**
通常是被其他扩展或浏览器占用。点弹窗里的「去设置」，或打开 `chrome://extensions/shortcuts` 自行指定。

**PDF 解析的结果为什么是 ZIP？**
PaddleOCR 结果保存为与 MinerU 同样结构的 ZIP 包（`full.md` + `images/`），包含 Markdown 正文和它引用的图片。

更多解答见 [docs/FAQ.md](./docs/FAQ.md)。

</details>

<details>
<summary><strong>本地开发与构建（Development）</strong></summary>

```bash
npm install
npm run dev       # 监听构建
npm run build     # 输出未打包扩展到 dist/
npm run lint
npm test
npm run package   # build/arxiv-md-v<version>-chrome.zip 与 -firefox.zip，外加 SHA256SUMS.txt
```

更多工程文档：[架构设计](./docs/ARCHITECTURE.md) · [开发与发版](./docs/DEVELOPMENT.md) · [贡献指南](./CONTRIBUTING.md) · [完整文档索引](./docs/index.md)。

</details>

---

## 「to Markdown」系列

| 扩展 | 适用场景 | 获取方式 |
| --- | --- | --- |
| **arXiv to Markdown** | arXiv 论文（摘要页、PDF、HTML） | [Chrome 应用商店](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| [Zhihu to Markdown](https://github.com/Tendo33/zhihu-md) | 知乎专栏文章、回答、问题、信息流、热榜 | [Chrome 应用商店](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC、PubMed、Springer、Nature、Frontiers、MDPI、PLOS、eLife 等 14 平台 | [GitHub Releases](https://github.com/Tendo33/journal-md/releases) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">更新日志</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">隐私声明</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
