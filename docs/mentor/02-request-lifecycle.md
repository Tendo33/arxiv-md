# 02 Request Lifecycle

这页专门追一条请求从点击到结束的全路径。

## 路径一：标准模式 Markdown 导出

### Step 1：用户点击按钮

入口：

- `src/content/index.js -> handleConversionTrigger('markdown')`

这里会：

- 禁用按钮
- 显示进度 UI
- 从页面提取元数据
- 给后台发送 `CONVERT_PAPER`

### Step 2：后台接收消息

入口：

- `src/background/index.js -> handleConvertPaper()`

这里会：

- 构造进度回调
- 调用 `converter.convert(...)`
- 把后台阶段进度再发回当前 Tab

### Step 3：主转换器决定路线

入口：

- `src/core/converter/index.js -> convert()`

这里读取：

- 转换模式
- 是否包含 metadata
- 导出选项（文件名模板、frontmatter 样式、标签、BibTeX）

在标准模式下，会进入：

- `_convertWithTieredStrategy()`

### Step 4：HTML 来源选择和清洗

入口：

- `src/core/html-paper.js -> loadHtmlPaper()`
- `src/core/converter/ar5iv-converter.js -> convert()`

内部顺序：

1. 用 GET 先请求 `https://arxiv.org/html/{id}`，不可用时再请求 ar5iv
2. 可用页面必须返回 HTML，最终 URL 不是摘要页，并且包含 `article.ltx_document`
3. `convertPaperHtml()` 接过 HTML 和最终页面 URL，用 `linkedom` 清洗主内容

### Step 5：后台生成 Markdown

入口：

- `src/core/converter/paper-markdown.js -> convertPaperHtml()`
- `src/core/markdown/markdown-convert.js -> convertAr5ivDocument()`

这里会：

- 预处理数学元素、列表、ar5iv 结构和表格
- 配置 Turndown 规则
- 生成 Markdown
- 做一轮后处理
- 检查导出的章节数，明显少于原文时标为“可能不完整”

### Step 6：投递结果

入口：

- `src/background/deliver.js -> deliverNote()`
- `src/content/page-download.js -> handleFileDownload()`

目标有三种：笔记文件夹、本机 MCP 知识库、浏览器下载。设置过笔记文件夹时它是默认去处，写不进去会报错，不会悄悄改成下载。

单个 Markdown 的下载先交给内容脚本创建 `<a download>`；标签页已关或带图片打包 ZIP 时由后台下载。

### Step 7：失败时交给用户选择

如果两份 HTML 都不可用，或转换失败，`_convertWithTieredStrategy()` 返回错误码：

- `NO_HTML` / `EMPTY_HTML`：没有可用的 HTML 正文
- `SOURCE_BUSY`：来源限流、出错或连不上，不能断言没有 HTML
- `NETWORK_OFFLINE`：网络不可用

扩展不会自动改存 PDF。界面说明原因，由用户选择下载 PDF（`downloadPdf()`）或 PDF 解析。

## 路径二：PDF 解析后台任务

### Step 1：用户点击 Markdown

仍然从：

- `src/content/index.js -> handleConversionTrigger('markdown')`

开始，但此时设置里的模式是 `always`。

### Step 2：后台切到 PDF 解析

入口：

- `src/core/converter/index.js -> _convertWithMinerU()`

方法名沿用旧称，实际按设置里选中的后端（PaddleOCR 或 MinerU）处理。这里会：

- 检查所选后端的 Key
- 检查是否已有同 arXiv ID 的任务
- 创建任务或返回重复任务提示

### Step 3：任务入队

入口：

- `src/core/task-manager.js -> addTask()`

创建的任务会被持久化到 `chrome.storage.local`。

### Step 4：后台异步处理

入口：

- `src/background/parse-task-runner.js -> createParseTaskRunner()`
- `src/background/mineru-task-runner.js`（组装依赖，保留旧路径）

这里会：

- 把任务标记为 `processing`
- 调用 `packages/pdf-parse-core` 里对应 provider 的 `submit()`、`poll()`、`fetchResult()`
- 轮询进度并回写任务状态
- 完成后写入笔记文件夹或下载 ZIP，并记录结果

### Step 5：Popup 展示

入口：

- `src/ui/popup/popup.js -> loadTasks()`

Popup 的数据来源不是后台内存，而是后台通过 `GET_TASKS` 暴露的任务列表和统计。

## 哪些状态在哪一层变化

| 状态 | 更新位置 | 消费位置 |
| --- | --- | --- |
| 页面进度条 | 内容脚本 | 当前论文页 |
| 转换模式和所选后端 | 设置页 / `storage.sync` | 内容脚本、后台 |
| 统计数据 | 后台 / `storage.sync` | 设置页 |
| PDF 解析任务状态 | 后台 / `storage.local` | Popup |
| 桌面通知 | 后台 | 操作系统通知中心 |

## Trace 练习

自己做一次完整追踪：

1. 选择标准模式
2. 点击 `Markdown`
3. 记录控制台里最先出现的 5 条日志
4. 找出日志分别来自哪个文件
5. 再切到 PDF 解析模式重复一遍

只要你能把两条路径的第一个分叉点找出来，后续维护效率会高很多。
