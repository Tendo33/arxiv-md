# Architecture

本页描述的是当前仓库中的真实实现，而不是项目历史上曾经存在过的方案。

## 先看结论

这个扩展的核心不是“万能论文转换器”，而是一个围绕 arXiv 摘要页构建的双工作流浏览器扩展：

1. `标准模式`
   官方 arXiv HTML，再 ar5iv，后台拉取清洗并转为 Markdown -> 两者都不可用时提示用户选择存 PDF 或 PDF 解析
2. `PDF 解析模式`
   后台创建任务 -> 提交并轮询 MinerU / PaddleOCR -> 交付结果 -> 在 Popup 中管理任务

## 运行时分层

### 1. Manifest 与入口

- `src/manifest.json`
- `webpack.config.js`

职责：

- 定义 Manifest V3 权限、host permissions、popup、options 页面和 content script 注入范围
- 指定构建入口：`background`、`content`、`popup`、`settings`、`batch`、`welcome`（及 Chrome 下的 `offscreen`）

### 2. 内容脚本层

- `src/content/index.js` 负责初始化、语言和消息
- `src/content/page-buttons.js` 注入「保存 Markdown」「下载 PDF」「BibTeX」，放在 Shadow DOM 里，样式来自共用的 `@utils/page-ui`
- `src/content/progress-ui.js` 显示进度和结果卡片：带操作按钮的卡片保留到手动关闭，其他已完成卡片 10 秒后收起（`page-ui.js` 的 `STAY_MS`，悬停/焦点暂停）；右下角的成功卡片盖着正文，一律 10 秒后收起

职责：

- 判断当前是否为 arXiv 摘要页，并把标签标题改成论文标题
- 在 `Submission history` 下方注入按钮
- 提取页面元数据并发消息给后台协调转换
- 显示进度、提示、结果和错误状态
- 复制 BibTeX，请求失败时用页面元数据生成一条记录

### 3. 后台 Service Worker

- `src/background/index.js`、`src/background/task-handlers.js`、`src/background/deliver.js`、`src/background/parse-task-runner.js`

职责：

- 接收 `CONVERT_PAPER`、`DOWNLOAD_PDF`、`START_PDF_TASK`、`GET_TASKS` 等消息
- 调度主转换器、批量队列与本机 MCP WebSocket Bridge
- 管理 PDF 解析任务队列、重复任务检测、重试、删除与 keep-alive alarm
- 负责文件投递（笔记文件夹、MCP 知识库、离屏 `<a download>` 下载）、桌面通知与安装欢迎页

### 4. 核心转换层

- `src/core/converter/index.js`
- `src/core/html-paper.js`
- `src/core/converter/ar5iv-converter.js`、`src/core/converter/paper-markdown.js`
- `src/core/markdown/*`（`markdown-convert.js`、`ar5iv-math.js`、`ar5iv-structure.js`、`ar5iv-elements.js`、`ar5iv-turndown-rules.js`、`paper-assets.js` 等纯转换逻辑）
- `packages/pdf-parse-core/src/*`（MinerU / PaddleOCR provider、错误归一与 ZIP 输出）

职责拆分：

- `converter/index.js`
  决定走标准模式还是 PDF 解析模式（后台任务启动通过 `setParseTaskStarter` 依赖注入，无反向循环依赖）
- `html-paper.js`
  先请求官方 `https://arxiv.org/html/{id}`，不可用时再请求 ar5iv。可用的响应必须不是摘要页重定向，并且包含 `article.ltx_document`
- `ar5iv-converter.js` / `paper-markdown.js` / `src/core/markdown/*`
  抓取选中的 HTML，在后台通过 `linkedom` + `convertAr5ivDocument` 直接完成清洗与 Markdown 转换（与 `to-md-mcp` 离线网关复用同一套转换代码），使得弹窗关闭后导出仍可在后台继续
- `packages/pdf-parse-core/` + `src/background/parse-task-runner.js`
  统一提交、轮询并交付 MinerU / PaddleOCR 解析结果

### 5. 任务与状态层

- `src/core/task-manager.js`
- `src/utils/storage.js`

职责拆分：

- `task-manager.js`
  管理 PDF 解析任务，存 `chrome.storage.local`
- `storage.js`
  管理同步设置、统计和语言，默认走 `chrome.storage.sync`（各 PDF 后端 API Key 单独存于本机 `chrome.storage.local`）

### 6. UI 层

- `src/ui/popup/*`（`popup.js`、`page-context.js`、`task-list.js`），骨架是共用的 `@utils/popup-app`
- `src/ui/settings/*`（`settings.js`、`pdf-actions.js`），骨架是共用的 `@utils/settings-app`
- `src/ui/batch/batch.js`、`src/ui/welcome/welcome.js`
- `src/config/locales.js`

职责：

- Popup：当前页导出操作、复制 / BibTeX / Obsidian 交接、最近导出列表与 PDF 解析任务中心
- Settings：保存去处、导出格式、PDF 后端与 Token 测试、MCP Bridge（复用 `@utils/mcp-panel`）、语言、通知与统计
- `locales.js`：中英文文案

## 当前模块地图

| 模块 | 关键文件 | 作用 |
| --- | --- | --- |
| 页面入口 | `src/content/index.js`、`page-buttons.js`、`progress-ui.js` | 摘要页按钮注入、进度与结果卡片 |
| HTML 转 Markdown | `src/core/markdown/ar5iv-math.js`、`ar5iv-structure.js`、`ar5iv-elements.js`、`ar5iv-turndown-rules.js`、`paper-assets.js`、`markdown-convert.js` | 公式、版面清理、图片地址和 Turndown 规则 |
| 删除守卫 | `src/core/deleted-task-guard.js` | 把已删除的解析任务 id 记在 `chrome.storage.local` |
| 后台协调 | `src/background/index.js`、`task-handlers.js`、`deliver.js`、`batch-queue.js` | 消息路由、转换调度、PDF 任务管理、批量队列与文件投递 |
| 标准模式 | `src/core/html-paper.js`、`src/core/converter/ar5iv-converter.js`、`paper-markdown.js`、`src/core/bibtex.js` | HTML 来源选择、获取清洗、Markdown / BibTeX 生成 |
| PDF 解析内核 | `packages/pdf-parse-core/`、`src/background/parse-task-runner.js` | 统一 MinerU / PaddleOCR 提交、轮询、归一与交付 |
| 元数据与输出选项 | `src/core/metadata-extractor.js`、`src/core/export-options.js`、`src/core/status-error.js` | 论文元数据提取、Front Matter、文件名模板（`generateFilename`）与状态文案 |
| 通用工具 | `src/utils/storage.js`、`async.js`、`chrome-downloads.js`、`dom.js` 及 `to-md-mcp/shared` 同步模块 | 设置读写、超时原语、下载/离屏桥接、剪贴板、来源校验与安全 DOM 构造 |
| 本地任务队列 | `src/core/task-manager.js` | 读写 `chrome.storage.local` |
| Popup | `src/ui/popup/popup.js`、`page-context.js`、`task-list.js` | 导出主流程、复制/BibTeX/Obsidian 交接与任务列表 |
| 设置页 | `src/ui/settings/settings.js`、`pdf-actions.js` | 模式、PDF 后端、MCP Bridge、语言、通知与统计 |

## 两条主链路

### 标准模式链路

1. 内容脚本在摘要页注入按钮（或用户在 Popup 点击导出）
2. 内容脚本提取元数据并发消息给后台
3. 后台调用 `converter.convert()`
4. `converter` 读取同步设置，判断当前为 `fast`
5. `html-paper.js` 用 GET 依次检查官方 HTML 和 ar5iv，停在第一份包含 `article.ltx_document` 的页面
6. `paper-markdown.js` 在后台用 `linkedom` 清洗页面结构（将标题换行收成一行），并调用 `convertAr5ivDocument` 按最终 URL 解析图片并生成 Markdown
7. `deliver.js` 将结果写入笔记文件夹、本地 MCP 知识库或触发浏览器下载；frontmatter 的 `source` 为 `arxiv-html` 或 `ar5iv`
8. 如果两份 HTML 都不可用，返回 `NO_HTML` / `EMPTY_HTML`，由界面提示用户选择下载 PDF 或走 PDF 解析

### PDF 解析模式链路

1. 用户在设置页启用 `always`（或在缺 HTML 时主动点击 PDF 解析）
2. 后台检查当前后端 Key 和重复任务
3. `task-manager` 创建一条本地任务记录
4. `parse-task-runner.js` 调用 `pdf-parse-core` 对应 provider（PaddleOCR 或 MinerU）提交任务
5. 后台轮询任务状态并持续更新本地任务进度（配合 keep-alive alarm 防止 SW 休眠断连）
6. 任务完成后写入笔记文件夹或打包下载 ZIP
7. Popup 通过 `GET_TASKS` 展示任务状态并提供重试、下载与清理操作

## 为什么 HTML -> Markdown 在后台完成

后台通过 `linkedom` 构建惰性 DOM 并直接运行 `convertAr5ivDocument`（`paper-markdown.js`）：

- 弹窗关闭或页面切换后，后台导出与批量队列仍能继续完成并写入笔记文件夹
- 扩展后台与 `to-md-mcp` 离线网关运行完全相同的一份转换代码，保证产出一致

## 存储模型

### `chrome.storage.sync`

由 `src/utils/storage.js` 管理，主要包括：

- 转换模式与选中的 PDF 后端标识（注：各后端 API Key 只存于本设备 `chrome.storage.local` 的 `providerKeys`，不跨设备同步）
- 语言
- 是否显示通知
- 是否显示自动转换提示
- 是否包含 Markdown 元数据
- 使用统计

### `chrome.storage.local`

由 `src/core/task-manager.js` 与共享存储模块管理，主要包括：

- PDF 解析任务列表、状态、进度、结果链接与下载记录 ID
- 各 PDF 后端 API Key（`providerKeys`）与本机 MCP 连接配置
- 批量导出队列与最近导出记录

## 网络边界

当前代码会访问这些外部地址：

- `arxiv.org`
- `export.arxiv.org`
- `ar5iv.labs.arxiv.org`
- `mineru.net`
- `cdn-mineru.openxlab.org.cn`
- `paddleocr.aistudio-app.com`（`host_permissions`，安装 / 更新时授予，只在使用 PaddleOCR 时访问；`declarativeNetRequestWithHostAccess` 同样安装时授予，仅用于去掉发往该域名请求的 `Origin` 头）
- `*.bj.bcebos.com`（`host_permissions`，安装 / 更新时授予：PaddleOCR 的 JSONL 结果和图片放在百度对象存储的签名链接上）

其中最关键的边界差异是：

- 标准模式：先从 `arxiv.org/html` 拉 HTML，没有可转换正文时再从 ar5iv 拉，然后本地转 Markdown
- PDF 解析模式：把论文和当前后端（MinerU 或 PaddleOCR）的 Key 发给该后端——MinerU 收 arXiv PDF 链接；PaddleOCR 收 arXiv PDF 文件本身（multipart 上传，≤50 MB，即 50,000,000 字节），非 arXiv 的 PDF 只发链接；PaddleOCR 结果写入笔记文件夹，或打包成 ZIP（`<论文标题>.md` + `images/<sha256>.<ext>`）；Key 只存于本设备 `chrome.storage.local`；使用时不弹确认，有 Key 就直接发送（1.2.2 起）

## 最容易误读的几点

### 1. Popup 区分「最近导出」与「PDF 解析任务」

标准模式等最近导出展示在「最近导出」精简列表中，异步 PDF 解析任务（含进度、重试与清理）单独在解析任务列表中管理。

### 2. 标准模式不会自动静默切到第三方 PDF 解析

标准模式在缺少 HTML 正文时不会在未告知用户的情况下直接把论文发往第三方后端，而是交由用户明确选择保存 PDF 或启动 PDF 解析。

### 3. 表格：colspan 走 GFM，只有 rowspan 回退 HTML

GFM 表格没有合并单元格。`colspan` 可以拆成「内容 + 空格子」表达，所以走 GFM；
`rowspan` 无法用格子补齐，仍保留 HTML。这条规则不是审美选择：GitHub / Obsidian
不在原始 HTML 块里解析 `$…$`，表格一旦回退 HTML，里面的公式就全部变成源码。
同理，单元格里的块级公式会降级成行内（分式用 `\dfrac`），否则整张表被迫回退。

### 4. 公式必须能在 MathJax（Obsidian / GitHub）里渲染，不只是 KaTeX

这是最容易漏的一条：KaTeX 认识 `\bm`、`\textnormal`，但 MathJax 默认不加载
`bm` 宏，一条公式里出现就会整条报错。用户看到的是「公式渲染不出来」，
而本地的 KaTeX 校验全部通过，所以必须单独守。

输出侧的三条约束（`tests/ar5iv-latex-compat.test.js` 与
`tests/paper-fixtures.test.js` 有对应断言）：

- `\bm{…}` → `\boldsymbol{…}`；`\textnormal` / `\textsc` → `\text`
- 不使用 `\tag` 以外的编号写法，且 `\tag` 只放在 display 公式里
- 一条多行公式必须是单个 `$$…$$`（多行用 `\begin{aligned}`），
  不能按 `<td>` 摊平成多个块

## 扩展点建议

如果后续要继续迭代，最安全的切入点通常有这些：

- 在 `src/core/converter/index.js` 增加新的转换分支
- 在 `src/core/markdown/ar5iv-turndown-rules.js` 或 `ar5iv-math.js` 增加预处理和 Turndown 规则
- 在 `src/ui/popup/` 扩展 PDF 解析任务操作
- 在 `src/utils/storage.js` 和 `src/ui/settings/` 增加新的设置项

## 依赖分层与自动化边界约束

代码库采用单向分层依赖，由 `eslint.config.js`（`no-restricted-imports` + `no-unused-vars: error`）与基于 `@babel/core` AST 解析的 `tests/architecture-boundaries.test.js` 在每次 `npm run lint` 和 `npm test` 时强制校验：

- **最底层**：`src/config/`、`packages/pdf-parse-core/`（禁止反向依赖插件业务代码）
- **通用工具层**：`src/utils/`（仅可依赖 `config/` 与 `pdf-parse-core/`，禁止反向依赖 `core/`、`background/`、`content/`、`ui/`、`offscreen/`）
- **领域核心层**：`src/core/`（零 `content/`、`ui/`、`offscreen/` 依赖；仅 `converter/index.js -> background/deliver.js` 保留唯一登记例外）
- **运行壳层**：`src/background/`、`src/content/`、`src/ui/`、`src/offscreen/`（彼此隔离，仅通过消息与存储协议交互）
- **全局不变量**：零循环依赖（含动态 `import()`）、零未解析导入、零孤立源码模块。

## 深入阅读入口

- [docs/DEVELOPMENT.md](./DEVELOPMENT.md)
- [docs/mentor/README.md](./mentor/README.md)
- [docs/mentor/02-request-lifecycle.md](./mentor/02-request-lifecycle.md)
