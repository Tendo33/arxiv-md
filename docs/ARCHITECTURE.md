# Architecture

本页描述的是当前仓库中的真实实现，而不是项目历史上曾经存在过的方案。

## 先看结论

这个扩展的核心不是“万能论文转换器”，而是一个围绕 arXiv 摘要页构建的双工作流浏览器扩展：

1. `标准模式`
   官方 arXiv HTML，再 ar5iv，拉取与清洗 -> 页面内 Markdown 转换 -> 两者都失败时回退到 PDF
2. `PDF 解析模式`
   后台创建任务 -> 轮询 MinerU -> 下载 ZIP -> 在 Popup 中管理任务

## 运行时分层

### 1. Manifest 与入口

- `src/manifest.json`
- `webpack.config.js`

职责：

- 定义 Manifest V3 权限、host permissions、popup、options 页面和 content script 注入范围
- 指定四个构建入口：`background`、`content`、`popup`、`settings`

### 2. 内容脚本层

- `src/content/index.js` 负责初始化、语言和消息
- `src/content/page-buttons.js` 注入 `Markdown`、`PDF`、`BibTeX`
- `src/content/progress-ui.js` 显示进度和结果卡片：带操作按钮的卡片保留到手动关闭，其他已完成卡片 10 秒后收起（`SUCCESS_VISIBLE_MS`，悬停/焦点暂停）
- `src/content/markdown-convert.js` 在页面里调用 `@core/markdown/*` 把 HTML 转成 Markdown
- `src/content/page-download.js` 触发文本或 Blob 下载

职责：

- 判断当前是否为 arXiv 摘要页，并把标签标题改成论文标题
- 在 `Submission history` 下方注入按钮
- 提取页面元数据
- 显示进度、提示和错误状态
- 在真实浏览器 DOM 环境中执行 HTML -> Markdown 转换
- 复制 BibTeX，请求失败时用页面元数据生成一条记录

为什么这层很重要：

- Turndown、DOMParser、页面内下载链接都更适合在内容脚本环境里执行
- 标准模式的 Markdown 真正生成位置就在这里

### 3. 后台 Service Worker

- `src/background/index.js`

职责：

- 接收 `CONVERT_PAPER`、`DOWNLOAD_PDF`、`GET_TASKS` 等消息
- 调度主转换器
- 管理 MinerU 队列、重复任务检测、重试与删除
- 负责桌面通知和安装时打开欢迎设置页

这是控制面，不是最终 Markdown 的生成地点。

### 4. 核心转换层

- `src/core/converter/index.js`
- `src/core/html-paper.js`
- `src/core/converter/ar5iv-converter.js`
- `src/core/pdf-parse.js` 与 `packages/pdf-parse-core/src/providers/mineru.js`

职责拆分：

- `index.js`
  决定走标准模式还是 PDF 解析模式
- `html-paper.js`
  先请求官方 `https://arxiv.org/html/{id}`，不可用时再请求 ar5iv。可用的响应必须不是摘要页重定向，并且包含 `article.ltx_document`
- `ar5iv-converter.js`
  抓取选中的 HTML、用 `linkedom` 清洗结构，然后把 HTML 和最终页面 URL 发回内容脚本做 Markdown 转换
- `packages/pdf-parse-core/src/providers/mineru.js`（由 `src/core/pdf-parse.js` 编排）
  创建 MinerU 任务、轮询状态、下载 ZIP

### 5. 任务与状态层

- `src/core/task-manager.js`
- `src/utils/storage.js`

职责拆分：

- `task-manager.js`
  只管理 MinerU 任务，存 `chrome.storage.local`
- `storage.js`
  管理同步设置、统计和语言，默认走 `chrome.storage.sync`

### 6. UI 层

- `src/ui/popup/*`
- `src/ui/settings/*`
- `src/config/locales.js`

职责：

- Popup：MinerU 任务中心
- Settings：模式、Token、语言、通知、统计
- `locales.js`：中英文文案

## 当前模块地图

| 模块 | 关键文件 | 作用 |
| --- | --- | --- |
| 页面入口 | `src/content/index.js` | 注入按钮、处理进度、接收后台消息 |
| HTML 转 Markdown | `src/core/markdown/ar5iv-math.js`、`ar5iv-structure.js`、`ar5iv-elements.js`、`ar5iv-turndown-rules.js`、`paper-assets.js` + `src/content/markdown-convert.js` | 公式、版面清理、图片地址和 Turndown 规则 |
| 页面按钮 | `src/content/page-buttons.js`、`progress-ui.js` | 摘要页按钮、提示和进度 |
| 页面内下载 | `src/content/page-download.js` | 文本和 Blob 下载 |
| 删除守卫 | `src/core/deleted-task-guard.js` | 把已删除的 MinerU 任务 id 记在 `chrome.storage.local` |
| 后台协调 | `src/background/index.js` | 接消息、调度转换、管理 MinerU 任务 |
| 标准模式 | `src/core/html-paper.js`、`src/core/converter/ar5iv-converter.js` | HTML 来源选择、获取与清洗 |
| PDF 解析 / MinerU | `src/core/pdf-parse.js`、`packages/pdf-parse-core/src/providers/*` | 任务创建、轮询、ZIP 下载与多服务商适配 |
| 元数据提取 | `src/core/metadata-extractor.js` | 从摘要页或 export API 获取论文信息 |
| 设置与统计 | `src/utils/storage.js` | 读写 `chrome.storage.sync` |
| 本地任务队列 | `src/core/task-manager.js` | 读写 `chrome.storage.local` |
| Popup | `src/ui/popup/popup.js` | 查看、删除、重试、复制结果链接 |
| 设置页 | `src/ui/settings/settings.js` | 模式、Token、语言、通知、统计 |

## 两条主链路

### 标准模式链路

1. 内容脚本在摘要页注入按钮
2. 用户点击 `Markdown`
3. 内容脚本提取元数据并发消息给后台
4. 后台调用 `converter.convert()`
5. `converter` 读取同步设置，判断当前为 `fast`
6. `html-paper.js` 用 GET 依次检查官方 HTML 和 ar5iv，停在第一份包含 `article.ltx_document` 的页面
7. `linkedom` 在后台清洗页面结构，并把标题里的换行收成一行
8. 清洗后的 HTML 和该响应的最终 URL 发送回内容脚本
9. 内容脚本用 Turndown 和自定义规则生成 Markdown，图片按最终 URL 解析
10. 后台通知内容脚本触发下载。frontmatter 的 `source` 为 `arxiv-html` 或 `ar5iv`
11. 如果两份 HTML 都不可用或转换失败，后台直接回退到 PDF 下载

### PDF 解析模式链路

1. 用户在设置页启用 `always`
2. 点击 `Markdown`
3. 后台检查 Token 和重复任务
4. `task-manager` 创建一条本地任务记录
5. `pdf-parse-core`（MinerU provider）把 arXiv PDF URL 提交到 MinerU
6. 后台轮询任务状态并持续更新本地任务进度
7. 任务完成后下载 ZIP
8. Popup 通过 `GET_TASKS` 展示任务状态并提供二次操作

## 为什么 HTML -> Markdown 不放在后台里做完

这里有两个阶段：

1. 后台先用 `linkedom` 做 HTML 清洗
2. 内容脚本再在真实浏览器 DOM 环境中执行 Turndown 转换

这样做的原因是：

- 内容脚本拿得到更自然的浏览器 DOM API
- 下载文本文件也更适合在页面环境里触发
- 后台负责网络编排和状态管理，内容脚本负责最终渲染转换

## 存储模型

### `chrome.storage.sync`

由 `src/utils/storage.js` 管理，主要包括：

- 转换模式
- MinerU Token
- 语言
- 是否显示通知
- 是否显示自动转换提示
- 是否包含 Markdown 元数据
- 使用统计

### `chrome.storage.local`

由 `src/core/task-manager.js` 管理，主要包括：

- MinerU 任务列表
- 任务状态
- 任务进度
- 结果 ZIP 链接
- 下载记录 ID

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

### 1. Popup 不是全量任务历史

它只展示 MinerU 任务，不展示标准模式的成功记录。

### 2. 标准模式不会自动切到 MinerU

标准模式的回退目标只有 PDF。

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
- 在 `src/ui/popup/` 扩展 MinerU 任务操作
- 在 `src/utils/storage.js` 和 `src/ui/settings/` 增加新的设置项

## 深入阅读入口

- [docs/DEVELOPMENT.md](./DEVELOPMENT.md)
- [docs/mentor/README.md](./mentor/README.md)
- [docs/mentor/02-request-lifecycle.md](./mentor/02-request-lifecycle.md)
