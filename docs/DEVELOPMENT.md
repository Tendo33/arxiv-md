# Development Guide

本页面向当前仓库的维护者和贡献者，重点是“怎么在本地跑起来、怎么验证、哪里排错最快”。

## 环境要求

- Node.js 20+（推荐 `.nvmrc` 指定的版本）
- npm 9+
- Chrome、Edge 或 Firefox

## 本地启动

```bash
git clone https://github.com/Tendo33/arxiv-md.git
cd arxiv-md
npm install
npm run dev
```

首次加载扩展：

1. 打开 `chrome://extensions/`
2. 开启 `Developer mode`
3. 点击 `Load unpacked`
4. 选择仓库里的 `dist/`

`npm run dev` 会持续监听源码变化并重建 `dist/`。

## 常用命令

```bash
npm run dev
npm run build
npm run lint
npm test
npm run package
```

说明：

- `build`：单次构建生产包
- `dev`：watch 模式
- `lint`：检查 `src/**/*.js`
- `test`：运行 Jest。覆盖论文 ID、文件名、HTML 来源选择、MinerU 响应、删除守卫、BibTeX 和一段 HTML 夹具
- `package`：构建 Chrome 与 Firefox 包并校验，再生成 `build/arxiv-md-v<version>-chrome.zip`、`build/arxiv-md-v<version>-firefox.zip` 和 `build/SHA256SUMS.txt`

### 端到端测试（`npm run test:e2e`）

仓库不依赖 playwright，e2e 需要三个环境条件，缺任何一个脚本都会打印原因并以 **exit 2** 退出（不是测试失败）：

| 条件 | 说明 |
|---|---|
| `E2E_PLAYWRIGHT_DIR` | 指向一个含 `node_modules/playwright` 的目录（本仓库 `node_modules` 里有 playwright 时可不设） |
| `CHROME_PATH` | Chromium/Chrome 可执行文件本身（例如 Playwright 下载的 `.../chrome-linux64/chrome`），不能是目录 |
| 显示器 | 扩展需要有界面的 Chrome；无显示器的机器用 `xvfb-run -a` |

```bash
E2E_PLAYWRIGHT_DIR=/path/to/tools CHROME_PATH=/path/to/chrome xvfb-run -a npm run test:e2e
```

`scripts/selftest-live.js` 的运行条件相同（先 `npm run build`）。

## 推荐开发顺序

### 1. 先判断你改的是哪一层

- 页面行为：`src/content/`
- 后台消息或任务：`src/background/`
- 转换逻辑：`src/core/converter/`
- 设置和存储：`src/ui/settings/`、`src/utils/storage.js`
- Popup：`src/ui/popup/`

### 2. 再选验证场景

这个项目最稳的验证方式不是只看单元测试，而是直接跑真实页面。

建议至少覆盖这四组手工验证：

#### 标准模式成功路径

1. 选择一篇已有官方 HTML 的论文。新论文通常当天就有 `https://arxiv.org/html/{id}`
2. 点击「保存 Markdown」
3. 确认下载的是 `.md`，frontmatter 的 `source` 为 `arxiv-html`
4. 打开文件检查标题是一行、公式、表格，以及图片地址在 `arxiv.org`

#### 标准模式无 HTML 提示路径

1. 选择一篇官方 HTML 和 ar5iv 都没有的旧论文
2. 点击「保存 Markdown」
3. 确认页面明确提示「没有 Markdown 版本」，并提供「下载 PDF」与「PDF 解析」两个操作，而不是静默下载 PDF

#### MinerU 路径

1. 在设置页填入有效 Token 并切换到 `PDF parsing mode`
2. 回到论文页点击「保存 Markdown」
3. 打开 Popup，看任务是否进入 `Pending/Processing`
4. 等待完成后验证 ZIP 下载、重试、删除、复制链接

#### 设置页路径

1. 切换语言
2. 修改通知、自动提示、metadata 开关
3. 保存后刷新页面
4. 验证设置是否真正生效

## 调试入口

### 内容脚本

在 arXiv 摘要页按 `F12`，查看页面 Console。

适合排查：

- 按钮没有注入
- 进度 UI 没更新
- Markdown 转换异常
- 页面内下载失败

### Background Service Worker

路径：

`chrome://extensions/ -> 当前扩展 -> Service Worker -> Inspect`

适合排查：

- 消息分发失败
- HTML 来源选择
- MinerU 轮询与下载
- 通知与任务管理异常

### Popup

右键扩展图标，选择检查 Popup。

适合排查：

- 任务列表不刷新
- 重试、删除、复制链接无效
- 翻译和状态渲染问题

### Settings

打开扩展设置页后直接检查页面 Console。

适合排查：

- Token 测试失败
- 设置无法保存
- 语言切换或统计展示异常

## 关键代码入口

建议按这个顺序阅读：

1. `src/manifest.json`
2. `src/content/index.js`、`page-buttons.js`、`progress-ui.js`
3. `src/background/index.js`、`task-handlers.js`、`deliver.js`、`parse-task-runner.js`
4. `src/core/converter/index.js`
5. `src/core/html-paper.js`、`src/core/converter/ar5iv-converter.js`、`paper-markdown.js`、`src/core/markdown/markdown-convert.js`
6. `packages/pdf-parse-core/src/providers/mineru.js`、`paddleocr.js`
7. `src/core/task-manager.js`
8. `src/ui/popup/popup.js`、`task-list.js`
9. `src/ui/settings/settings.js`

如果你想系统入门，继续看 [docs/mentor/README.md](./mentor/README.md)。

## 文档同步要求

只要改了下面这些行为，必须同步更新文档：

- 用户看到的按钮、弹窗、设置项
- 转换链路或失败兜底逻辑
- Token、存储、隐私边界
- Popup 的任务行为
- 安装、构建、打包流程

通常至少要检查这些文件：

- `README_en.md`
- `README.md`
- `docs/FAQ.md`
- `docs/ARCHITECTURE.md`
- `docs/DEVELOPMENT.md`
- `PRIVACY.md`

## 发布前清单

1. 更新 `package.json` 和 `src/manifest.json` 版本号
2. 运行 `npm run build`
3. 运行 `npm run lint`
4. 运行 `npm test`
5. 至少做一次标准模式手测
6. 如果改了 MinerU 相关逻辑，再做一次 MinerU 手测
7. 运行 `npm run package`
8. 检查 `build/` 中的 Chrome / Firefox ZIP 和 `SHA256SUMS.txt`
