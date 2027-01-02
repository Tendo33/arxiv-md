// Background Service Worker

import converter from '@core/converter';
import ar5ivConverter from '@core/converter/ar5iv-converter';
import taskManager from '@core/task-manager';
import logger from '@utils/logger';
import { fetchWithTimeout } from '@utils/fetch-timeout';
import storage from '@utils/storage';
import { arxivApiUrl } from '@core/arxiv-api';
import { exportArxivPaper } from '@core/paper-export';
import { paperFetch } from '@core/paper-cache';
import { loadDrawings } from '@core/paper-images';
import { PAPER_PAGE } from '@core/drawing-links';
import { LOADS_KEY } from '@core/paper-loads';
import { extractArxivId } from '@core/arxiv-ids';
import { API } from '@config/constants';
import { installPaddleOriginRule } from './paddle-origin-rule';
import { deletedTaskGuard, processMinerUTaskInBackground, providerRegistry, resumeParseTasks, abortParseTask } from './mineru-task-runner';
import { createTaskHandlers } from './task-handlers';
import { KEEP_ALIVE_ALARM, syncKeepAlive } from './keep-alive';
import { isExtensionPageSender as isAnyExtensionPageSender } from '@utils/sender-guards';
import { isTrustedArxivSender, isValidArxivId, triggerConversionInActiveTab } from './message-guards';
import { OPEN_AI_SITE, TAB_OPEN, aiTabOpen, openAiSiteFor } from '@utils/ai-sites';
import { createActionBadge, handleShortcutResult, conversionBadgeState } from './action-badge';
import { createContextMenus } from './context-menu';
import { runMigrations } from '@utils/migrations';
import { getSharedBlobDownloader } from '@utils/blob-download';
import { createPdfReader } from './pdf-reader';
import { createMcpBridge } from './mcp-bridge';
import { deliverNote, imagesNext, setVault } from './deliver';
import { STOP_COPY } from '@config/constants';
import { CANCEL_EXPORT, canceledError, isCanceled } from '@utils/cancel';
import { createJobRunner } from '@utils/export-jobs';
import { BATCH_ALARM, createBatchQueue } from './batch-queue';
import { exportBatchPaper } from './batch-export';
import { shareWithPages } from '@utils/unasked';
import { recordRecent, titleFromFilename } from '@utils/recent-exports';

const actionBadge = createActionBadge(chrome.action);
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info && info.status === 'loading') actionBadge.tabLoading(tabId);
  });
}
// Round 3：worker 重启 / 浏览器启动时清掉丢了计时器的残留徽标
actionBadge.sweep(chrome.tabs);
if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(() => actionBadge.sweep(chrome.tabs));

// Round 3 C-3：右键菜单。onInstalled 建一次；语言 / Token 变化时重建，文案和置灰状态跟着变
const contextMenus = chrome.contextMenus ? createContextMenus({
  menus: chrome.contextMenus, tabs: chrome.tabs, runtime: chrome.runtime, commands: chrome.commands,
  storage, isValidArxivId, badge: actionBadge, log: (m) => logger.debug(m),
}) : null;
if (contextMenus) {
  chrome.runtime.onInstalled.addListener(() => contextMenus.refresh());
  if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(() => contextMenus.refresh());
  chrome.contextMenus.onClicked.addListener((info, tab) => contextMenus.onClicked(info, tab));
  chrome.storage.onChanged.addListener((changes, area) => {
    if ((area === 'sync' && (changes.language || changes.pdfProvider)) || (area === 'local' && changes.providerKeys)) contextMenus.refresh();
  });
}

// R4-05：老配置迁移。onInstalled(update) 跑一次；SW 每次启动也跑（幂等，已是最新版本时直接返回），
// 保证中途失败后下次启动能补上。迁移完成后刷新右键菜单（Token 位置变了）。
const migrationsReady = runMigrations(chrome.storage)
  .then((r) => { if (r.ran) logger.info('Storage migrated:', r); if (r.ran && contextMenus) contextMenus.refresh(); return r; })
  .catch((e) => { logger.error('Storage migration failed, will retry on next start:', e); return null; });
chrome.runtime.onInstalled.addListener(() => { migrationsReady.then(() => runMigrations(chrome.storage)).catch(() => {}); });

logger.info('Background service worker initialized');

converter.setParseTaskStarter?.(startParseTask);
const pdfReader = createPdfReader({ page: getSharedBlobDownloader(logger) });
converter.setPdfReader?.(pdfReader);

const taskHandlers = createTaskHandlers({
  taskManager,
  storage,
  providerRegistry,
  deletedTaskGuard,
  abortParseTask,
  startParseTask,
  logger,
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  logger.debug('Received message:', message);

  const rejectUntrusted = (label) => {
    logger.warn(`${label} rejected: untrusted sender`, sender && sender.url);
    sendResponse({ success: false, error: 'Untrusted sender' });
    return false;
  };

  switch (message.type) {
  case 'CONVERT_PAPER':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted('CONVERT_PAPER');
    handleConvertPaper(message.data, sendResponse, sender);
    return true;

  case CANCEL_EXPORT:
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted(CANCEL_EXPORT);
    sendResponse({ success: true, canceled: jobs.cancel(isAnyExtensionPageSender(sender, chrome.runtime.id) ? { url: message.url } : { tab: sender.tab?.id }) });
    return false;

  case STOP_COPY:
    copying.get(sender?.tab?.id)?.abort(canceledError());
    sendResponse({ success: true });
    return false;

  case 'SHORTCUT_RESULT':
    handleShortcutResult(actionBadge, message, sender, chrome.runtime.id);
    return false;

  case 'DOWNLOAD_PDF':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted('DOWNLOAD_PDF');
    handleDownloadPdf(message.data, sendResponse, sender);
    return true;

  case 'SAVE_NOTE':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('SAVE_NOTE');
    handleSaveNote(message.data, sendResponse);
    return true;

  case 'PAPER_DRAWINGS':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('PAPER_DRAWINGS');
    handlePaperDrawings(message.data, sendResponse);
    return true;

  case 'FETCH_ARXIV_API':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted('FETCH_ARXIV_API');
    handleFetchArxivApi(message.arxivId, sendResponse);
    return true;

  case 'CHECK_AR5IV':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted('CHECK_AR5IV');
    handleCheckAr5iv(message.data, sendResponse);
    return true;

  case 'PAPER_HTML': {
    // 阅读页把浏览器已经下好的原文交过来；存在哪篇名下只看标签页的地址，不听消息里说的
    const id = isTrustedArxivSender(sender, chrome.runtime.id) && /^https:\/\/arxiv\.org\/html\//.test(sender.tab?.url || '') && extractArxivId(sender.tab.url);
    if (id && typeof message.html === 'string' && message.html) paperFetch.give(`${API.ARXIV_HTML_BASE}/${id}`, { finalUrl: sender.tab.url.replace(/[?#].*$/, ''), html: message.html });
    sendResponse({ success: Boolean(id) });
    return false;
  }

  case 'GET_STATISTICS':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('GET_STATISTICS');
    handleGetStatistics(sendResponse);
    return true;

  case 'START_PDF_TASK':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted('START_PDF_TASK');
    // R4-11：通用入口 {data: paperInfo, provider?, force?}
    taskHandlers.startPdfTask(message.data, sendResponse, !!message.force, message.provider);
    return true;

  case 'START_MINERU_TASK':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted('START_MINERU_TASK');
    // 旧消息名（别名）：走当前 PDF 后端
    taskHandlers.startMinerUTask(message.data, sendResponse);
    return true;

  case 'START_MINERU_TASK_FORCE':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted('START_MINERU_TASK_FORCE');
    // 强制创建任务，跳过重复检查
    taskHandlers.startMinerUTaskForce(message.data, sendResponse);
    return true;

  case 'GET_TASKS':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('GET_TASKS');
    taskHandlers.getTasks(sendResponse);
    return true;

  case 'DELETE_TASK':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('DELETE_TASK');
    taskHandlers.deleteTask(message.taskId, sendResponse);
    return true;

  case 'RETRY_TASK':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('RETRY_TASK');
    taskHandlers.retryTask(message.taskId, sendResponse);
    return true;

  case 'CLEAR_COMPLETED_TASKS':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('CLEAR_COMPLETED_TASKS');
    taskHandlers.clearCompletedTasks(sendResponse);
    return true;

  case '_INTERNAL_PROCESS_TASK':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return false;
    // 内部消息：触发任务处理（从 converter 调用）
    if (message.taskId) {
      startParseTask(message.taskId);
    }
    return false;

  case 'OPEN_SETTINGS':
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return false;
    chrome.tabs.create({ url: chrome.runtime.getURL(`settings.html${/^[a-z]+$/.test(message.tab || '') ? `#${message.tab}` : ''}`) });
    return false;

  case TAB_OPEN:
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted(TAB_OPEN);
    aiTabOpen(message.tab).then(sendResponse);
    return true;
  case OPEN_AI_SITE:
    if (!isTrustedArxivSender(sender, chrome.runtime.id)) return rejectUntrusted(OPEN_AI_SITE);
    openAiSiteFor(message.site, sender.tab, message.files, message).then(sendResponse);
    return true;

  case 'PING':
    sendResponse({ success: true, message: 'pong' });
    return false;

  case 'mcpGetStatus':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('mcpGetStatus');
    sendResponse({ success: true, status: mcpBridge.getStatus() });
    return false;

  case 'mcpReconnect':
    if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('mcpReconnect');
    mcpBridge.connect();
    sendResponse({ success: true, status: mcpBridge.getStatus() });
    return false;

  case 'BATCH':
    // 只有批量导出页自己能操作队列
    if (String(sender?.url || '').startsWith(chrome.runtime.getURL('batch.html'))) handleBatch(message).catch((error) => logger.error('Batch request failed:', error));
    sendResponse({ success: true });
    return false;

  case 'mcpDecidePairing':
    // 放行别的扩展等于交出密钥：只接受本扩展自己的页面，内容脚本不行
    if (isAnyExtensionPageSender(sender, chrome.runtime.id)) mcpBridge.decidePairing(message.ids, message.approve === true);
    sendResponse({ success: true });
    return false;

  default:
    if (message.action === 'mcpGetStatus') {
      if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('mcpGetStatus');
      sendResponse({ success: true, status: mcpBridge.getStatus() });
      return false;
    }
    if (message.action === 'mcpReconnect') {
      if (!isAnyExtensionPageSender(sender, chrome.runtime.id)) return rejectUntrusted('mcpReconnect');
      mcpBridge.connect();
      sendResponse({ success: true, status: mcpBridge.getStatus() });
      return false;
    }
    logger.warn('Unknown message type:', message.type);
    sendResponse({ success: false, error: 'Unknown message type' });
    return false;
  }
});

async function exportAndRemember(id, target) {
  const paper = await exportBatchPaper(id, target, converter);
  remember({ title: paper.title || `arXiv:${id}`, ok: true, downloadId: paper.downloadId });
  return paper;
}
const batch = createBatchQueue({ area: chrome.storage.local, alarms: chrome.alarms, exportOne: exportAndRemember });
async function handleBatch({ op, papers, target, id }) {
  if (op === 'add') return batch.add((papers || []).filter((paper) => isValidArxivId(paper?.id)), target);
  if (op === 'start') return batch.start(target);
  if (op === 'retry') return batch.retryFailed(target);
  if (op === 'pause') return batch.pause();
  if (op === 'remove') return batch.remove(id);
  if (op === 'clear') return batch.clear();
}

async function handleFetchArxivApi(arxivId, sendResponse) {
  try {
    if (!isValidArxivId(arxivId)) throw new Error('Invalid arXiv ID');
    const response = await fetchWithTimeout(arxivApiUrl(arxivId));
    if (!response.ok) throw new Error(`API returned ${response.status}`);
    sendResponse({ success: true, xml: await response.text() });
  } catch (error) {
    logger.warn('arXiv API request failed:', error);
    sendResponse({ success: false, error: error.message });
  }
}

/**
 * 导出在后台登记进度和结果，弹窗关掉再打开还能接着看；同一页面重复点导出时并入正在跑的那一次。
 * 复制只回给弹窗，不登记。
 */
const jobs = createJobRunner();
shareWithPages();
chrome.storage.session?.remove(LOADS_KEY).catch(() => {}); // 上次后台被停掉时没下完的，不会再动了
// 没有 HTML 版是论文本身的情况，保存窗口还开着是没存完，用户自己取消的，都不算导出失败
const NOT_A_FAILURE = new Set(['NO_HTML', 'EMPTY_HTML', 'download_pending', 'canceled']);
/** 弹窗里的「最近导出」：PDF 解析有自己的任务列表，不记在这里 */
const remember = ({ title, filename, ...entry }) => recordRecent(chrome.storage, { title: title || titleFromFilename(filename), ...entry }).catch((error) => logger.warn('Failed to record the export:', error));
async function runForPage({ url, id } = {}, info, work) {
  if (!url) return work(() => {});
  let result;
  let thrown;
  const job = await jobs.run(url, info, async (update, control) => {
    result = await work((progress) => { update({ progress }); }, control).catch((error) => { thrown = error; throw error; });
    if (result.success === false && !result.duplicate) {
      const { errorCode, error, downloadFailure, folder, pdfError } = result;
      throw Object.assign(new Error(error || ''), { code: errorCode, details: { downloadFailure, folder, pdfError } });
    }
    const { filename, target, downloadId, images, imagesFailed, incomplete, fromPdf } = result;
    return { filename, target, downloadId, images, imagesFailed, incomplete, fromPdf };
  }, id);
  if (job.state === 'done' && job.result?.filename) remember({ title: info.title, ok: true, filename: result?.filename, downloadId: result?.downloadId });
  else if (job.state === 'failed' && !NOT_A_FAILURE.has(job.error.code)) remember({ title: info.title, ok: false });
  // PDF 解析有自己的任务列表；下载还在继续时由浏览器显示进度
  if (result?.duplicate || result?.background || result?.pending) await jobs.clear(url);
  if (thrown && job.error?.code !== 'canceled') throw thrown;
  if (result) return result;
  // 走到这里说明同一页面已经有一次导出在跑，这次等到了它的结果
  if (job.state === 'done') return { success: true, ...job.result };
  const { code, message, ...details } = job.error;
  return { success: false, errorCode: code === 'failed' ? undefined : code, error: message, ...details };
}

/** 正在给哪个标签页读正文，用来提问或复制 */
const copying = new Map();
async function copyFor(tabId, work) {
  const stop = new AbortController();
  copying.set(tabId, stop);
  try {
    return await work({ signal: stop.signal });
  } finally {
    if (copying.get(tabId) === stop) copying.delete(tabId);
  }
}

async function handleConvertPaper(paperInfo, sendResponse, sender) {
  logger.info('Handling convert request:', paperInfo);
  const tabId = sender?.tab?.id;

  try {
    let rest = false;
    if (!paperInfo.copyOnly) imagesNext(paperInfo.target).then((on) => { rest = on; }).catch(() => {});
    const toTab = (progress) => {
      if (tabId) {
        chrome.tabs
          .sendMessage(tabId, { type: 'CONVERSION_PROGRESS', data: { ...progress, rest: rest && progress.stage !== 'images' && progress.tier !== 'pdf-text' } })
          .catch(() => logger.debug('Failed to send progress update to tab'));
      }
    };
    const result = paperInfo.copyOnly
      ? await copyFor(tabId, (control) => converter.convert(paperInfo, toTab, tabId, control))
      : await runForPage(sender?.tab, { action: 'markdown', title: paperInfo.title }, (update, control) => (
        converter.convert(paperInfo, (progress) => {
          if (control?.signal.aborted) return;
          toTab(progress);
          if (progress.stage !== 'downloading' && progress.stage !== 'pages') update(progress); // 弹窗自己看论文下到哪、读到第几页，不用一秒几次写进导出记录
        }, tabId, control)
      ));

    // 如果返回的是重复任务标志，将其传递给前端
    if (result && result.duplicate) {
      sendResponse({
        success: false,
        duplicate: true,
        existingTask: result.existingTask
      });
    } else {
      sendResponse({ success: true, data: result });
    }
    // H-01：MainConverter 多数失败返回 { success:false } 而不抛异常，按结果决定「✓」还是「!」
    if (result && result.duplicate) actionBadge.hold(tabId);
    else actionBadge.finish(tabId, conversionBadgeState(result));
  } catch (error) {
    if (isCanceled(error)) { sendResponse({ success: false, errorCode: 'canceled' }); return; }
    logger.error('Conversion failed:', error);
    actionBadge.finish(tabId, false);
    sendResponse({ success: false, error: error.message || 'Unknown error' });
  }
}

/** 预览页里挑好的内容：已经是 Markdown，只差保存 */
/** 预览页要把图画出来：论文已经下好了，从那一份里取 */
async function handlePaperDrawings({ page, ids }, sendResponse) {
  try {
    if (!PAPER_PAGE.test(page)) throw new Error(`Not a paper: ${page}`);
    sendResponse({ success: true, drawings: await loadDrawings(page, ids, { fetchPaper: paperFetch }) });
  } catch (error) {
    logger.warn('Drawings not loaded:', error);
    sendResponse({ success: false, error: error.message });
  }
}

async function handleSaveNote({ markdown, filename, title, target }, sendResponse) {
  try {
    const saved = await deliverNote({ markdown, filename, target });
    remember({ ok: true, title, filename, downloadId: saved.downloadId });
    sendResponse({ success: true, ...saved });
  } catch (error) {
    logger.error('Saving the picked note failed:', error);
    if (!NOT_A_FAILURE.has(error.code)) remember({ ok: false, title, filename });
    sendResponse({ success: false, error: error.message, errorCode: error.code || (target === 'mcp' ? 'mcp_failed' : 'save_failed'), folder: error.details?.folder });
  }
}

async function handleDownloadPdf(paperInfo, sendResponse, sender) {
  logger.info('Handling PDF download request:', paperInfo);
  const tabId = sender?.tab?.id;

  try {
    const result = await runForPage(sender?.tab, { action: 'pdf', title: paperInfo.title }, (_update, control) => {
      control?.commit(); // 交给浏览器下载，在它的下载列表里取消
      return converter.downloadPdf(paperInfo, tabId);
    });
    sendResponse({ success: true, data: result });
  } catch (error) {
    logger.error('PDF download failed:', error);
    sendResponse({ success: false, error: error.message || 'Unknown error' });
  }
}

async function handleGetStatistics(sendResponse) {
  try {
    const stats = await storage.getStatistics();
    sendResponse({ success: true, data: stats });
  } catch (error) {
    logger.error('Failed to get statistics:', error);
    sendResponse({ success: false, error: error.message });
  }
}

async function handleCheckAr5iv(arxivId, sendResponse) {
  logger.debug('Checking HTML availability for:', arxivId);
  try {
    const available = await ar5ivConverter.checkAvailability(arxivId, paperFetch);
    sendResponse({ success: true, available, readable: available || pdfReader.available() });
  } catch (error) {
    logger.error('Failed to check HTML availability:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// 监听通知点击与按钮点击事件
function openTaskPopup(notificationId) {
  if (typeof notificationId === 'string' && notificationId.startsWith('mineru_task_')) {
    try {
      Promise.resolve(chrome.action?.openPopup?.()).catch(() => {});
    } catch { /* openPopup may fail without active window */ }
  }
}
chrome.notifications.onClicked.addListener(openTaskPopup);
chrome.notifications.onButtonClicked?.addListener(openTaskPopup);

chrome.runtime.onInstalled.addListener((details) => {
  logger.info('Extension installed/updated:', details.reason);

  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
  } else if (details.reason === 'update') {
    logger.info('Updated to version:', chrome.runtime.getManifest().version);
  }
});

if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener((command) => {
    logger.debug('Command received:', command);

    if (command === 'convert-current-paper') {
      // 向当前 Tab 发送转换指令；非 arXiv 页没有 content script，错误在内部吞掉
      triggerConversionInActiveTab(chrome.tabs, chrome.runtime, (msg) => logger.debug(msg), {
        onSent: (tabId) => actionBadge.shortcutStarted(tabId),
        onUndelivered: (tabId) => actionBadge.shortcutUndelivered(tabId),
      });
    }
  });
} else {
  logger.warn('chrome.commands API not available');
}

/**
 * QA P1-KA：所有发起解析任务的入口（START_PDF_TASK、重试、_INTERNAL_PROCESS_TASK、
 * converter 在 SW 里直接发起的 popup/abs 按钮路径）都走这里，保证同时挂上 keepAlive alarm。
 * 否则 SW 被停后没有 alarm 把它叫醒，轮询会卡住直到用户打开扩展页。
 */
export function startParseTask(taskId) {
  processMinerUTaskInBackground(taskId);
  return refreshKeepAlive();
}

// 仅在有进行中的 MinerU 任务时保持 Service Worker 活跃，空闲时清除 alarm
async function refreshKeepAlive() {
  try {
    await syncKeepAlive(chrome.alarms, await taskManager.getStatistics());
  } catch (error) {
    logger.warn('Failed to sync keep-alive alarm:', error);
  }
}

// R4-12：alarm 唤醒（SW 可能刚被杀掉重启）→ 先续上未完成任务（按 jobId 继续轮询，不重新提交），再同步 alarm
async function resumeAndRefresh() {
  try {
    await migrationsReady;
    const resumed = await resumeParseTasks();
    if (resumed.length) logger.info('Resumed parse tasks:', resumed);
  } catch (error) {
    logger.warn('Failed to resume parse tasks:', error);
  }
  await refreshKeepAlive();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEP_ALIVE_ALARM) {
    resumeAndRefresh();
  }
  if (alarm.name === BATCH_ALARM) batch.resume().catch(() => {});
});
resumeAndRefresh();
// DNR 权限安装时已授予：后台启动时装好星河 Origin 规则
installPaddleOriginRule();

// ============================================
// Local MCP WebSocket Bridge (opt-in, 127.0.0.1 only)
// ============================================

async function exportPaperForMcp({ arxivId, options = {}, requireHtml = false }) {
  const [stored, includeMetadata] = await Promise.all([
    storage.getExportOptions().catch(() => ({})),
    storage.getIncludeMetadata().catch(() => true),
  ]);
  return exportArxivPaper({ arxivId, requireHtml, options: { ...stored, includeMetadata, ...options }, fetchImpl: paperFetch });
}

const mcpBridge = createMcpBridge({
  logger,
  tabs: chrome.tabs,
  storage: chrome.storage,
  runtime: chrome.runtime,
  exportPaperFn: exportPaperForMcp,
});
mcpBridge.start();
setVault(mcpBridge);
batch.resume().catch((error) => logger.warn('Failed to resume the batch:', error));

export { processMinerUTaskInBackground, mcpBridge };
