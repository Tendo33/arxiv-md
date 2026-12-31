# FAQ

本页根据当前代码实现整理，默认以中文说明为主。英文读者建议先看 [README_en.md](../README_en.md)。

## 基础使用

### 1. 按钮会出现在什么页面？

按钮会注入到 `https://arxiv.org/abs/*` 这类摘要页，并插在 `Submission history` 下方。项目虽然也给 `pdf/*` 页面加载了 content script，但当前按钮注入逻辑只在摘要页执行。

### 2. 「保存 Markdown」按钮到底会做什么？

这取决于设置页里的默认模式：

- `标准模式`：先尝试官方 arXiv HTML，再尝试 ar5iv；两者都没有时，Chrome 在本机读出 PDF 里的文字存成 Markdown，并写明公式、表格可能不全；读不出来（例如扫描版）或在 Firefox 里，会说明原因，由你选择下载按标题命名的 PDF 或提交 PDF 解析
- `PDF 解析模式`：把 PDF 交给设置页里选中的解析后端，后台异步处理。默认后端是
  `PaddleOCR`（星河，免费额度）：后台先下载 PDF 再以 multipart 上传，上限 50 MB；
  选 `MinerU` 时只提交 arXiv PDF 链接，由对方拉取

按钮副标题会显示当前模式：标准模式是 `HTML`，PDF 解析模式是 `PDF 解析 · <所选后端>`。

### 3. `PDF` 按钮和「没有 HTML 版」时的「下载 PDF」是一回事吗？

是的，它们都走后台统一下载通道，把原始 arXiv PDF 按论文标题（默认 `标题 (年份).pdf`，跟随你的文件名模板）保存。区别只在触发时机：页面 `PDF` 按钮直接下载 PDF，而没有 HTML 版、PDF 文字也读不出来时，提示卡让你在「下载 PDF」和「PDF 解析」之间自己选。

## 转换效果

### 4. Markdown 会保留哪些内容？

当前实现重点保留这些内容：

- LaTeX 公式
- 章节标题
- 引用标记
- 图注、定理、证明等结构块
- 复杂表格的 HTML 结构

其中复杂表格会保留为 HTML 表格，而不是强行转成纯 Markdown 表格，这样能减少合并单元格丢失的问题。

### 5. 图片会一起下载到本地吗？

可选。默认关闭「图片存到本地」时，图片保留为远程链接（官方 HTML 在 `arxiv.org`，ar5iv 在 `ar5iv.labs.arxiv.org`）；在设置页开启「图片存到本地」（或选好笔记文件夹并开启）后，导出会把论文图片一并保存到 `images/`（浏览器直接下载时打包成 ZIP，直接存进笔记文件夹时写进 `images/` 子目录；复制 Markdown 始终保留在线链接）。

### 6. Markdown 文件头里会包含元数据吗？

默认会。设置页里有 `Include metadata` 开关。开启后，导出的 Markdown 顶部会带 YAML frontmatter，包含标题、arXiv ID、来源、作者、年份等字段。

## 模式与任务

### 7. 标准模式是不是“HTML -> PDF 解析后端 -> PDF”的自动降级？

不是。当前实现里：

- 标准模式：`官方 arXiv HTML -> ar5iv -> PDF 里的文字`；最后一步只在 Chrome 里有，在本机完成，结果写明来自 PDF。都不行时说明原因，并提供「下载 PDF」与「PDF 解析」入口
- PDF 解析模式：单独的手动模式，需要所选后端的 Key

也就是说，标准模式不会在 HTML 失败后自动切到第三方 PDF 解析后端，也不会静默把 PDF 伪装成 Markdown 导出成功。

### 8. Popup 里会显示哪些记录？

Popup 顶部显示当前页面的导出状态与动作，「最近导出」列出最近保存的 20 篇论文（可在文件夹中显示下载文件），下方任务列表专门追踪异步 PDF 解析后台任务（PaddleOCR / MinerU）。

### 9. PDF 解析任务的结果是什么格式？

有图片时是 ZIP 包（Markdown + 抽出的图片），没有图片时直接给 `.md`。任务完成后：

- 后台会触发下载
- Popup 中会保留任务卡片
- 你可以再次点击下载，或者复制结果链接

### 10. 为什么会提示“已有重复任务”？

PDF 解析任务会按 arXiv ID 查重。如果同一篇论文已有任务，页面会弹出确认框，让你决定是否强制再创建一个新任务。

## 设置与存储

### 11. 设置页里有哪些真正生效的选项？

当前代码实际使用的主要选项有：

- 转换模式（标准模式 / PDF 解析模式）
- PDF 解析后端（PaddleOCR / MinerU）
- 所选后端的 Key
- 是否显示桌面通知
- 是否在页面加载时显示自动转换提示
- 是否在 Markdown 中包含元数据
- 界面语言与主题（浅色 / 深色 / 跟随系统）
- 文件名模板、Front Matter 预设与自定义标签、附带 BibTeX、图片存到本地
- 笔记文件夹、Obsidian 库名与子目录、可选本地 MCP 桥接
- 是否显示页面上的 PDF 浮动按钮

### 12. 自动转换会直接开始跑任务吗？

不会。它的真实行为是“页面加载后显示一个自动转换提示框”，由你点击 `Start` 后才正式开始。

### 13. 数据存在哪里？

分成两类：

- `chrome.storage.sync`：设置、语言、统计、所选 PDF 解析后端
- `chrome.storage.local`：各后端的 Key（`providerKeys`）、任务队列、任务状态、结果链接

**Key 只存 `local`，不会进 `sync`**：旧版本曾把 MinerU Token 写进 `sync`，升级时会自动迁移到 `local` 并从 `sync` 删除。设置和统计在 `sync` 里，如果登录了浏览器同步账号，会跟随账号同步，而不是只留在单机。

## 故障排查

### 14. 为什么提示暂无 HTML 版本？

这表示官方 arXiv HTML 和 ar5iv 都没有可转换的论文正文，或者请求被重定向回摘要页。Chrome 里会改用 PDF 中的文字，公式、表格可能不全；读不出文字时不会生成 Markdown，由你选下载 PDF 或解析 PDF。有官方 HTML 的新论文不会因为 ar5iv 尚未收录而出现这条提示。

### 15. 为什么会报“扩展已更新或重载，请刷新页面后重试”？

这是内容脚本和后台 service worker 之间的连接失效了，常见于你刚重新构建并重载扩展。刷新当前 arXiv 页面后再试即可。

### 16. 后端 Key 测试失败怎么办？

先确认三件事：

- Key 已粘贴到设置页，且和**当前选中的后端**对应（换后端要填对应那一个的 Key）
- 网络能访问所选后端的域名：`https://paddleocr.aistudio-app.com`（PaddleOCR/星河）或
  `https://mineru.net`（MinerU）
- Key 没有过期或失效

设置页的“测试连接”本质上是拿这个 Key 去请求所选后端的接口，所以网络或鉴权问题都会直接反映在这里。
PaddleOCR 的 Key 在 `https://aistudio.baidu.com/account/accessToken` 获取，
MinerU 的在 `https://mineru.net/apiManage/token`。

### 17. PDF 下载失败时先查什么？

优先排查：

- 浏览器下载权限或下载目录限制
- 当前页面是否真的能访问对应的 arXiv PDF
- 是否有浏览器扩展或策略拦截下载

### 18. 哪里可以看更详细的实现说明？

从这几份文档开始最有效：

- [docs/ARCHITECTURE.md](./ARCHITECTURE.md)
- [docs/DEVELOPMENT.md](./DEVELOPMENT.md)
- [docs/mentor/README.md](./mentor/README.md)
