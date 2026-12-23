# 03 Advanced Features

这页只讲最值得深挖的四个点。

## 1. HTML 清洗和 Markdown 转换都在后台完成

官方 `arxiv.org/html` 和 ar5iv 都是 LaTeXML 页面，所以共用同一套清洗和 Turndown 规则。来源选择在 `src/core/html-paper.js`。

当前分工是：

- 后台取回 HTML，用 `linkedom` 建 DOM 并清洗结构
- 后台直接跑 `convertAr5ivDocument()`，得到 Markdown
- `deliver.js` 决定写入笔记文件夹、交给本机 MCP 还是下载；内容脚本只负责点 `<a download>`

这样做的好处：

- 关掉 Popup 或切换页面，单篇导出和批量队列都会继续
- `to-md-mcp` 的离线转换复用同一份代码，两边产出一致

看这些入口最直观：

- `src/core/converter/paper-markdown.js -> cleanHtml()`
- `src/core/converter/paper-markdown.js -> convertPaperHtml()`
- `src/core/markdown/markdown-convert.js -> convertAr5ivDocument()`

调试提示：

- 如果拿到的 HTML 很怪，先看 `cleanHtml()`
- 如果 Markdown 结构坏了，优先查 `markdown-convert.js` 和 `ar5iv-turndown-rules.js`

## 2. 表格不是“尽量转 GFM”，而是“必要时保留 HTML”

旧直觉容易觉得 Markdown 表格更“纯”，但当前实现为了减少复杂表格损坏，专门加了保留 HTML table 的规则。

关键位置：

- `src/core/markdown/ar5iv-turndown-rules.js` 里的表格规则

这意味着：

- README、FAQ、产品文案都不该宣称“所有表格都转成了纯 Markdown 表格”
- 如果后续想增加“导出为 GFM 表格”的选项，最好做成显式开关，而不是直接替换默认行为

调试提示：

- 出现 colspan/rowspan 丢失时，先确认是不是某段预处理提前破坏了 table 结构

## 3. PDF 解析的真实复杂度在任务生命周期，而不是 API 调用本身

真正难的不是一次 `fetch`，而是这些状态问题：

- 重复任务检查
- 删除后阻断后续下载
- 重试时重置状态
- Popup 与后台状态保持一致

核心文件：

- `src/background/task-handlers.js`
- `src/background/parse-task-runner.js`
- `src/core/task-manager.js`
- `src/core/deleted-task-guard.js`
- `packages/pdf-parse-core/src/providers/`

特别要注意：

- `deleted-task-guard.js` 把已删除的任务 ID 记在 `chrome.storage.local`，防止任务删除后仍继续触发下载或通知
- Popup 不是主动订阅后台内存，而是依赖存储变化和重新拉取

调试提示：

- 任务状态怪异时，优先打印 `chrome.storage.local` 中的 `mineruTasks`（键名沿用旧称，PaddleOCR 任务也在里面）

## 4. 存储边界直接影响产品说明和隐私说明

这个仓库很容易把“本地处理”说得过满，但实际实现是分层的：

- 设置和统计在 `chrome.storage.sync`
- 任务在 `chrome.storage.local`
- 各解析后端的 Key 只存在本设备 `chrome.storage.local` 的 `providerKeys`，不跨设备同步
- PDF 解析模式会把论文 PDF 交给所选的第三方服务

这直接影响两类文档：

- `README*`
- `PRIVACY.md`

如果以后你改了以下内容，文档必须跟着改：

- Key 的存储位置
- 任务的存储位置
- 第三方服务列表
- host permissions

## 动手练习

选一个专题深挖：

1. 在 `src/core/markdown/ar5iv-math.js` 里追一遍公式恢复流程
2. 在 `src/background/parse-task-runner.js` 里追一遍任务状态流转
3. 在 `storage.js` 和 `task-manager.js` 里对比 sync/local 的职责边界

目标不是记住所有实现细节，而是形成“问题该去哪一层找”的感觉。
