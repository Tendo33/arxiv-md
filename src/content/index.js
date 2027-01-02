// Content Script

import metadataExtractor, { withdrawnOnPage } from '@core/metadata-extractor';
import { paperTabTitle } from '@core/bibtex';
import logger from '@utils/logger';
import { isCanceledDownload, isContextInvalidated, isNoMarkdown, statusCardErrorText } from '@core/status-error';
import { REGEX, STOP_COPY } from '@config/constants';
import { PDF_PROVIDER_LABELS } from '@config/pdf-providers';
import storage, { browserDefaultLanguage } from '@utils/storage';
import { translations } from '@config/locales';
import { isMissingPaper, pdfAddress } from '@core/pdf-address';
import { bareNote, fixFor, isTransient, lackingText, withdrawnNotes } from '@core/pdf-text';
import { mountStrip } from './page-buttons';
import { CANCEL_EXPORT, STOP_READING, canceledError, isCanceled, orStopped, reading, stopReading } from '@utils/cancel';
import { copyTextLater } from '@utils/clipboard';
import { createPageAsk } from '@utils/page-ask';
import { mountPageButton, pageText } from '@utils/page-ui';
import { remedies } from '@utils/remedy';
import { sentence } from '@utils/ui-dom';
import { isSavePending } from '@utils/save-panel';
import {
  askDuplicate, clearProgressState, isPendingShown, notifyOutcome, onNextOutcome, reportShortcutClear, savedName, say,
  setCardFinder, setProgressProvider, setProgressText, showCanceled, showError, showNoMarkdown, showNotSavedYet, showPending, showResult,
  showStopped, showSubmitted, showSuccess, showWorking, updateProgressUI,
} from './progress-ui';

logger.info('Content script loaded on:', window.location.href);

let currentLang = 'en';
let t = translations.en;
/** 摘要页那排按钮；右下角的按钮（关掉以后只剩结果卡片） */
let strip = null;
let corner = null;
let asker = null;
const doing = new Set(); // 转换和下载 PDF 可以同时进行

// 检查是否在 arXiv 页面
const isArxivAbsPage = REGEX.ARXIV_ABS_PAGE.test(window.location.href);
/** arXiv 没有这个编号：页面上没有论文，不放按钮 */
const isMissing = isMissingPaper(document.title);
const isArxivPdfPage = REGEX.ARXIV_PDF_PAGE.test(window.location.href);
// 官方 HTML 版（/html/<id>）：只有右下角的悬浮按钮，元数据和 PDF 页一样从 abs 页取
const isArxivHtmlPage = REGEX.ARXIV_HTML_PAGE.test(window.location.href);

if (isMissing || (!isArxivAbsPage && !isArxivPdfPage && !isArxivHtmlPage)) {
  logger.warn('Not an arXiv page, exiting');
} else {
  init().catch((error) => logger.error('Init failed:', error));
}

async function init() {
  logger.debug('Initializing content script');

  await initLanguage();

  if (isArxivAbsPage) {
    const title = paperTabTitle(metadataExtractor.extractFromAbsPage(document).title);
    if (title) document.title = title;
  }

  setProgressProvider(await storage.getPdfProvider((id) => Object.hasOwn(PDF_PROVIDER_LABELS, id)).catch(() => undefined));
  if (isArxivAbsPage) strip = await mountStrip({ lang: currentLang, onConvert: handleConversionTrigger, ask: askAi() });
  await setupCorner();
  if (isArxivHtmlPage) handOver();

  // 监听来自 Background 的消息
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    logger.debug('Content script received message:', message);
    if (asker?.hear(message, sendResponse)) return true; // 弹窗问：页面上选中了什么

    switch (message.type) {
    case 'TRIGGER_CONVERSION':
      // popup（C-2）带 mode：markdown | mineru | pdf，并要求回传结果；快捷键不带参数
      if (message.reply) {
        onNextOutcome(sendResponse);
        reading(message.read, (signal) => handleConversionTrigger(message.mode || 'markdown', message.exportOptions || null, { fromPopup: true, target: message.target, signal }));
        return true;
      }
      handleConversionTrigger(message.mode || 'markdown', message.exportOptions || null);
      break;

    case 'PAGE_FACTS': // 弹窗打开时问：这篇是不是已经撤回
      sendResponse(isArxivAbsPage ? withdrawnOnPage(document) : {});
      return false;

    case STOP_READING:
      stopReading(message.read);
      break;

    case 'ASK_SELECTION': // 右键菜单
      corner?.askAbout(message.text);
      break;

    case CANCEL_EXPORT:
      cancelSave();
      break;

    case 'PDF_DOWNLOAD_SETTLED':
    // batch9 M2：pending 的 PDF 下载后来完成了
    {
      // batch9 P3①：按 downloadId 匹配卡片；P3③：回复 handled，后台据此决定取消时还要不要弹系统通知
      const id = message.data?.downloadId ?? null;
      let handled = false;
      if (message.data && isPendingShown(id)) {
        if (message.data.ok) showSuccess(savedName(message));
        else (isCanceledDownload(message.data) ? showCanceled : showError)(statusCardErrorText(message.data, t, 'PDF download failed', { download: true }));
        handled = true;
      }
      sendResponse({ received: true, handled });
      return false;
    }

    case 'CONVERSION_PROGRESS':
      updateProgressUI(message.data);
      break;
    }

    sendResponse({ received: true });
  });
}

/** 阅读页：浏览器刚下好这篇，从它的缓存里取原文交给后台，导出时不用再下一遍。只读缓存，不会多发请求 */
async function handOver() {
  if (document.readyState !== 'complete') await new Promise((resolve) => { window.addEventListener('load', resolve, { once: true }); });
  try {
    const response = await fetch(window.location.href.replace(/#.*$/, ''), { cache: 'only-if-cached', mode: 'same-origin' });
    if (response.ok) await message({ type: 'PAPER_HTML', html: await response.text() });
  } catch { /* 缓存里没有：导出时照常下载 */ }
}

async function initLanguage() {
  try {
    const lang = await storage.getLanguage();
    currentLang = lang;
  } catch (error) {
    logger.warn('Failed to load language setting:', error);
    currentLang = browserDefaultLanguage(); // AB8-04
  }
  t = translations[currentLang] || translations.en;
  setProgressText(currentLang);
}

const message = (data) => chrome.runtime.sendMessage(data);

/** 正在做哪一件，对应的按钮先不能再点 */
function setRunning(type, on) {
  if (on) doing.add(type); else doing.delete(type);
  if (!strip) return;
  strip.untouched = false;
  if (on) strip.setAbout('');
  strip.md.disabled = [...doing].some((x) => x !== 'pdf');
  strip.pdf.disabled = doing.has('pdf');
  strip.ask.inert = strip.md.disabled;
}

/** 正在保存的这一次：交给后台以前在这里就能停，交出去以后由后台停 */
let saving = null;
function cancelSave() {
  if (saving && !saving.sent) saving.stop.abort(canceledError());
  else message({ type: CANCEL_EXPORT }).catch(() => {});
}

/** type：markdown | mineru（强制解析 PDF）| pdf | copy（只要正文，不落盘） */
async function handleConversionTrigger(type = 'markdown', exportOptions = null, { fromPopup = false, target, signal } = {}) {
  const retry = () => handleConversionTrigger(type, exportOptions, { target });
  logger.info(`${type} conversion triggered`);
  // 弹窗里点的「复制」只在弹窗里给结果，不在后面的页面上闪一张卡片
  const quiet = type === 'copy';
  const run = { sent: false, stop: new AbortController() };
  const stopped = quiet ? signal : run.stop.signal;
  if (type === 'markdown' || type === 'mineru') saving = run;
  setRunning(type, true);
  try {
    if (!quiet) showWorking(type === 'pdf' ? t.content_progress_downloading : undefined, type === 'pdf' ? null : cancelSave);
    if (type !== 'pdf' && navigator.onLine === false) {
      showError(t.content_error_offline, { onRetry: retry, errorCode: 'NETWORK_OFFLINE' });
      return;
    }
    const metadata = isArxivAbsPage ? metadataExtractor.extractFromAbsPage() : await orStopped(fetchMetadataFromAbsPage(), stopped);
    if (type === 'pdf') tellPdf(await message({ type: 'DOWNLOAD_PDF', data: metadata }));
    else {
      if (type === 'mineru') metadata.forceMineru = true;
      if (quiet) metadata.copyOnly = true;
      else if (!fromPopup && !strip) metadata.notifyFailure = true; // PDF 页、阅读页常在后台标签里：没存成时系统通知也说一声
      if (target) metadata.target = target; // 弹窗选的去处；不带时由后台按设置决定
      if (exportOptions && typeof exportOptions === 'object') metadata.exportOptions = exportOptions;
      run.sent = true;
      const response = await orStopped(message({ type: 'CONVERT_PAPER', data: metadata }), quiet ? signal : undefined);
      if (response?.duplicate) confirmDuplicate(response.existingTask, metadata);
      else tellConversion(response, { quiet, retry });
    }
  } catch (error) {
    if (isCanceled(error)) {
      if (quiet && run.sent) message({ type: STOP_COPY }).catch(() => {}); // 后台可能还在读 PDF
      notifyOutcome({ ok: false, errorCode: 'canceled' });
      if (!quiet) showStopped();
      return;
    }
    logger.error('Conversion trigger failed:', error);
    const text = isContextInvalidated(error) ? t.content_error_extension_reloaded : statusCardErrorText(error, t, 'Conversion trigger failed', type === 'pdf' ? { download: true } : undefined);
    if (quiet) notifyOutcome({ ok: false, error: text });
    else if (isCanceledDownload(error)) showCanceled(text);
    else showError(text, isContextInvalidated(error) ? {} : { onRetry: retry });
  } finally {
    if (saving === run) saving = null;
    setRunning(type, false);
  }
}

function tellPdf(response) {
  if (response?.success === false || response?.data?.success === false) {
    const text = statusCardErrorText(response, t, 'PDF download failed', { download: true });
    if (isCanceledDownload(response)) showCanceled(text);
    else showError(text, { onRetry: () => handleConversionTrigger('pdf') });
  } else if (response?.data?.pending || response?.pending) showPending(t.content_download_pending, (response.data || response).downloadId);
  else showSuccess(savedName(response));
}

function confirmDuplicate(task, metadata) {
  const status = t[`popup_status_${task.status}`] || task.status;
  askDuplicate(status, async () => {
    showWorking(t.content_progress_submitting);
    const forced = await message({ type: 'START_MINERU_TASK_FORCE', data: metadata }).catch(() => null);
    if (forced?.success) { showSubmitted(forced.provider); reportShortcutClear(); } else showError(statusCardErrorText(forced || {}, t, 'Conversion failed'));
  }, () => { clearProgressState(); reportShortcutClear(); });
}

function tellConversion(response, { quiet, retry }) {
  // 后台把转换结果包在 data 里：data.success === false 同样是失败
  const failure = response?.success === false ? response : response?.data?.success === false ? response.data : null;
  if (failure?.errorCode === 'canceled') {
    notifyOutcome({ ok: false, errorCode: 'canceled' });
    if (!quiet) showStopped();
    return;
  }
  if (failure) {
    const text = statusCardErrorText(failure, t, 'Conversion failed');
    const { errorCode, pdfError } = failure;
    if (quiet) notifyOutcome({ ok: false, error: text, ...(errorCode ? { errorCode } : {}), ...(pdfError ? { pdfError, title: failure.title } : {}) });
    else if (isSavePending(errorCode)) showNotSavedYet();
    else if (isNoMarkdown(failure)) showNoMarkdown(text, { errorCode, pdfError, title: failure.title, onRetry: retry, onPdf: () => handleConversionTrigger('pdf'), onParse: () => handleConversionTrigger('mineru') });
    else if (errorCode === 'NEED_KEY') showError(text, { errorCode, action: { label: t.err_action_settings, run: () => { message({ type: 'OPEN_SETTINGS', tab: 'pdf' }); } } });
    else if (isCanceledDownload(failure)) showCanceled(text);
    else showError(text, { onRetry: retry, errorCode });
    return;
  }
  const data = response?.data || {};
  if (quiet) notifyOutcome({ ok: true, filename: data.filename, markdown: data.markdown || '', incomplete: !!data.incomplete, integrity: data.integrity || null, fromPdf: data.fromPdf || null, withdrawn: data.withdrawn || null });
  else if (data.pending) showPending(t.content_download_pending, data.downloadId);
  else if (data.background) showSubmitted(data.provider);
  else if (data.filename) showResult({ filename: data.filename, markdown: data.markdown || '', integrity: data.incomplete ? data.integrity : null, imagesFailed: data.imagesFailed, fromPdf: data.fromPdf, withdrawn: data.withdrawn, onParse: () => handleConversionTrigger('mineru') });
  else showSuccess(savedName(response));
}

async function fetchMetadataFromAbsPage() {
  const arxivId = metadataExtractor._extractIdFromUrl(window.location.href);

  if (!arxivId) {
    throw new Error('Cannot extract arXiv ID');
  }

  // 使用 API 获取
  return await metadataExtractor.fetchMetadataFromApi(arxivId);
}

/** 本页的正文；没取到时 said 是给人看的原因 */
const readPage = (signal) => new Promise((resolve, reject) => {
  onNextOutcome((outcome) => (outcome.ok && outcome.markdown ? resolve(outcome) : reject(Object.assign(new Error(), { said: outcome.error, pdfError: outcome.pdfError, title: outcome.title }))));
  handleConversionTrigger('copy', null, { signal });
});

/** 右下角按钮上的「复制」、右键：在页面上复制，结果也写在页面上 */
async function copyOnPage() {
  if (doing.size) return;
  const stop = new AbortController();
  showWorking(t.content_copying, () => stop.abort(canceledError()));
  try {
    // 剪贴板要在这次点击里就开始写，正文随后送到
    let page;
    await copyTextLater(async () => { page = await orStopped(readPage(stop.signal), stop.signal); return page.markdown; });
    const [lacking] = lackingText(page, t);
    say(lacking ? { tone: 'warn', title: fixFor(page, pdfAddress(window.location.href), t).title || t.content_copy_done, text: lacking, actions: [{ label: t.open_pdf, run: () => { window.open(pdfAddress(window.location.href), '_blank', 'noopener'); } }] }
      : { tone: 'good', title: t.content_copy_done, text: withdrawnNotes(page, t)[0] });
  } catch (error) {
    if (isCanceled(error)) showStopped(true);
    else say({ tone: 'bad', ...toCard(error.said || t.content_copy_blocked), stay: true });
  }
}

/** 在页面上问 AI：摘要页直接列着问题，别的页面在右下角的按钮旁边 */
let unread = ''; // 正文和 PDF 都没读出来时，和问题一起复制的只有标题和网址
function askAi() {
  asker ||= createPageAsk({
    kind: () => 'paper',
    ids: () => [metadataExtractor._extractIdFromUrl(window.location.href)?.replace(/v\d+$/, '')], // 摘要页、HTML、PDF 算同一篇
    busy: () => doing.size > 0,
    async read({ signal, files }) {
      const address = pdfAddress(window.location.href);
      if (files?.length && unread) return { markdown: unread }; // PDF 由用户拖进去
      unread = '';
      const page = await readPage(signal);
      return { markdown: page.markdown, lacking: lackingText(page, t), notes: withdrawnNotes(page, t), fix: fixFor(page, address, t, true) };
    },
    show: say,
    fail(error, again, { site } = {}) {
      const retry = { label: pageText(currentLang).retry, run: () => again() };
      if (!error.pdfError) { say({ tone: 'bad', ...toCard(error.said || t.content_copy_blocked), stay: true, actions: [retry] }); return; }
      const { steps, actions: [hand] } = remedies({ what: 'pdf', urls: [pdfAddress(window.location.href)] }, { lang: currentLang, text: '', site, open: (files) => { unread = bareNote({ title: error.title || document.title, url: window.location.href }); again({ files }); } });
      say({ tone: 'warn', ...toCard(error.said), steps, stay: true, actions: isTransient(error.pdfError) ? [{ ...retry, main: true }, { ...hand, main: false }] : [hand] });
    },
  });
  return asker;
}
const toCard = (text) => { const { title, hint } = sentence(text); return { title, text: hint }; };

const PLACE_KEY = 'pageButtonPlace';
/** PDF 页、HTML 阅读页一直有；摘要页只在那排按钮滚出屏幕时出现 */
async function setupCorner() {
  let wanted = await storage.getShowPdfFab().catch(() => true);
  let stripInView = Boolean(strip);
  corner = mountPageButton({
    id: 'arxiv-md-page-button',
    brand: 'arxiv',
    lang: currentLang,
    onSave: () => { if (!doing.size) handleConversionTrigger('markdown'); },
    onCopy: copyOnPage,
    ask: askAi(),
    onHide: () => storage.setShowPdfFab(false),
    onShow: () => storage.setShowPdfFab(true),
    place: {
      load: async () => (await chrome.storage.local.get(PLACE_KEY))[PLACE_KEY],
      save: (at) => chrome.storage.local.set({ [PLACE_KEY]: at }),
    },
  });
  const card = () => (stripInView ? strip.card : corner.card);
  setCardFinder(card);
  const sync = () => corner.setHidden(!wanted || stripInView);
  sync();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !changes.showPdfFab) return;
    wanted = changes.showPdfFab.newValue !== false;
    sync();
  });
  if (!strip) return;
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === stripInView) return;
    const from = card();
    stripInView = entry.isIntersecting;
    sync();
    // 正在说的话跟着换到看得见的那张卡片上；已经说完的留在原处
    if (from.state?.tone !== 'working') return;
    const { state } = from;
    from.hide();
    card().show(state);
  }).observe(strip.host);
}
