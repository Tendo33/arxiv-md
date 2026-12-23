# 00 Codebase Map

## 先建立整体图

这个仓库可以按“页面入口、后台协调、核心转换、任务状态、UI 展示”五层来读。

```text
arXiv Abstract Page
  -> content script
  -> background service worker
  -> converter / task manager
  -> popup + settings UI
  -> storage + downloads + notifications
```

## 顶层目录

```text
src/
├── background/
├── config/
├── content/
├── core/
├── ui/
└── utils/

docs/
├── ARCHITECTURE.md
├── DEVELOPMENT.md
├── FAQ.md
└── mentor/
```

## 每一层先读什么

### 1. 入口与边界

先读：

- `src/manifest.json`
- `webpack.config.js`

你会知道：

- 哪些脚本会被打包
- content script 注入到哪些页面
- popup 和 settings 页面如何挂载
- 扩展申请了哪些权限和 host permissions

### 2. 页面层

再读：

- `src/content/index.js`
- `src/content/page-buttons.js`
- `src/content/progress-ui.js`

这里承担了三件大事：

1. 页面按钮和 PDF 页悬浮按钮注入
2. 页面元数据提取和进度展示
3. 没选笔记文件夹时，用 `<a download>` 触发 Markdown 下载

第一次读的时候先只追这几个函数：

- `src/content/index.js` 的 `init()`
- `src/content/page-buttons.js` 的 `injectConvertButton()`
- `src/content/index.js` 的 `handleConversionTrigger()`
- `src/content/page-download.js` 的 `handleFileDownload()`

### 3. 后台层

接着读：

- `src/background/index.js`
- `src/background/task-handlers.js`
- `src/background/deliver.js`
- `src/background/parse-task-runner.js`

优先关注：

- `chrome.runtime.onMessage.addListener(...)`
- `handleConvertPaper()`
- `task-handlers.js` 的 `startPdfTask()`
- `parse-task-runner.js` 的 `createParseTaskRunner()`
- `deliver.js` 的 `deliverNote()`

这里是整个扩展的调度中心。

### 4. 核心逻辑层

然后读：

- `src/core/converter/index.js`
- `src/core/html-paper.js`
- `src/core/converter/ar5iv-converter.js`
- `src/core/converter/paper-markdown.js`
- `src/core/markdown/markdown-convert.js`
- `packages/pdf-parse-core/src/providers/`
- `src/core/metadata-extractor.js`
- `src/core/task-manager.js`

读这层时建议按“同步路径”和“异步路径”分开理解：

- 同步路径：标准模式的官方 HTML -> ar5iv -> Markdown -> 投递
- 异步路径：PDF 解析任务（PaddleOCR / MinerU）提交 -> 轮询 -> 写入笔记文件夹或下载 ZIP

### 5. UI 与状态层

最后读：

- `src/ui/popup/popup.js`
- `src/ui/settings/settings.js`
- `src/utils/storage.js`
- `src/config/locales.js`

你会看到：

- Popup 怎样同时承担当前页导出、最近导出和 PDF 解析任务列表
- 设置项如何落到 `chrome.storage.sync`
- 统计、语言和通知开关分别怎么影响行为

## 推荐阅读顺序

### 10 分钟版本

1. `src/manifest.json`
2. `src/content/index.js`
3. `src/background/index.js`
4. `src/core/converter/index.js`

### 30 分钟版本

1. 上面的 4 个文件
2. `src/core/html-paper.js`、`src/core/converter/ar5iv-converter.js`、`paper-markdown.js`
3. `src/background/deliver.js`、`parse-task-runner.js`
4. `src/core/task-manager.js`
5. `src/utils/storage.js`
6. `src/ui/popup/popup.js`
7. `src/ui/settings/settings.js`

## 最值得先记住的事实

- 标准模式不会自动切到 PDF 解析，也不会自动改存 PDF；没有 HTML 时由用户选
- Popup 能导出当前页；它的任务列表只列 PDF 解析任务
- Markdown 在后台生成，再由 `deliver.js` 写入笔记文件夹、交给本机 MCP 或下载
- 设置和统计走 `sync`，任务状态和各后端 Key 走 `local`

## 动手练习

打开一个 arXiv 摘要页，点击一次 `Markdown`，然后只靠日志和代码回答：

- 这次用的是官方 HTML 还是 ar5iv？
- 当前模式是在哪一层被读取的？
- 真正发起下载的是后台还是内容脚本？
