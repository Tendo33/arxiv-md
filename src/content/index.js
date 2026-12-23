// Content Script

import metadataExtractor from '@core/metadata-extractor';
import { paperTabTitle } from '@core/bibtex';
import logger from '@utils/logger';
import { isCanceledDownload, isContextInvalidated, isNoMarkdown, statusCardErrorText } from '@core/status-error';
import { REGEX } from '@config/constants';
import storage, { browserDefaultLanguage } from '@utils/storage';
import { translations } from '@config/locales';
import { handleFileDownload, handleBlobDownload } from './page-download';
import { mountPdfFab } from './pdf-fab';
import { clearHint, injectConvertButton, pdfButtonContent, setConversionHandler, setPageButtonText } from './page-buttons';
import { svg, setChildren } from '@utils/dom';
import { writeClipboard } from '@utils/clipboard';
import { ICON_SPINNER } from './page-icons';
import {
  clearProgressState,
  notifyOutcome,
  onNextOutcome,
  reportShortcutClear,
  reportShortcutFailure,
  setProgressState,
  setProgressText,
  showCanceled,
  showError,
  showNoMarkdown,
  showResult,
  isPendingShown,
  settlePending,
  showSuccess,
  successDetail,
  showSubmitted,
  showPending,
  updateProgressUI,
} from './progress-ui';

logger.info('Content script loaded on:', window.location.href);

setConversionHandler(handleConversionTrigger);

let currentLang = 'en';
let t = translations.en;

// 检查是否在 arXiv 页面
const isArxivAbsPage = REGEX.ARXIV_ABS_PAGE.test(window.location.href);
const isArxivPdfPage = REGEX.ARXIV_PDF_PAGE.test(window.location.href);
// 官方 HTML 版（/html/<id>）：只有右下角的悬浮按钮，元数据和 PDF 页一样从 abs 页取
const isArxivHtmlPage = REGEX.ARXIV_HTML_PAGE.test(window.location.href);

if (!isArxivAbsPage && !isArxivPdfPage && !isArxivHtmlPage) {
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

  // 注入转换按钮
  await injectConvertButton();

  // A3-1：右下角悬浮按钮（默认显示，设置里可关）
  await setupFab();

  // 监听来自 Background 的消息
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    logger.debug('Content script received message:', message);

    switch (message.type) {
    case 'TRIGGER_CONVERSION':
      // popup（C-2）带 mode：markdown | mineru | pdf，并要求回传结果；快捷键不带参数
      if (message.reply) {
        onNextOutcome(sendResponse);
        handleConversionTrigger(message.mode || 'markdown', message.exportOptions || null, { fromPopup: true, target: message.target });
        return true;
      }
      handleConversionTrigger(message.mode || 'markdown', message.exportOptions || null);
      break;

    case 'PDF_DOWNLOAD_SETTLED':
    // batch9 M2：pending 的 PDF 下载后来完成了
    {
      // batch9 P3①：按 downloadId 匹配卡片；P3③：回复 handled，后台据此决定取消时还要不要弹系统通知
      const id = message.data?.downloadId ?? null;
      let handled = false;
      if (message.data?.ok) handled = settlePending(t.content_progress_completed, id);
      // batch9 审查 P3②：超时后又中断——仍是 pending 卡片时换成对应的失败 / 已取消卡
      else if (message.data && isPendingShown(id)) {
        (isCanceledDownload(message.data) ? showCanceled : showError)(statusCardErrorText(message.data, t, 'PDF download failed', { download: true }));
        handled = true;
      }
      sendResponse({ received: true, handled });
      return false;
    }

    case 'CONVERSION_PROGRESS':
      updateProgressUI(message.data);
      break;

    case 'DOWNLOAD_FILE':
      // 在页面环境中执行文本文件下载（使用 <a> download 属性）
      handleFileDownload(message.data, sendResponse);
      return true; // 保持消息通道打开以异步响应

    case 'DOWNLOAD_BLOB':
      // 在页面环境中执行 Blob 文件下载（从 base64）
      handleBlobDownload(message.data, sendResponse);
      return true; // 保持消息通道打开以异步响应
    }

    sendResponse({ received: true });
  });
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
  setPageButtonText(t);
  setProgressText(t);
}

async function handleConversionTrigger(type = 'markdown', exportOptions = null, { fromPopup = false, target } = {}) {
  const retry = () => handleConversionTrigger(type, exportOptions, { target });
  logger.info(`${type} conversion triggered`);

  try {
    const mdButton = document.querySelector('.arxiv-md-convert-btn');
    const pdfButton = document.querySelector('.arxiv-pdf-download-btn');
    const hintIndicator = document.querySelector('.arxiv-md-hint');

    const activeButton = type === 'pdf' ? pdfButton : mdButton;

    if (activeButton) {
      activeButton.disabled = true; // 变暗和光标交给 CSS :disabled，不再叠 inline 样式
    }

    clearHint(hintIndicator);
    if (type === 'markdown' && !fromPopup) trackOnFab();
    // 复制是弹窗里的动作：页面在弹窗后面，不闪进度卡，结果只在弹窗里给
    if (type !== 'copy') {
      setProgressState({
        text: t.content_progress_processing,
        percent: null, // M-1：开始时还没有真实进度
        state: 'processing',
      });
    }

    // PDF 下载：直接在 content script 中处理（参考脚本方式）
    if (type === 'pdf') {
      await handlePdfDownloadDirect(activeButton);
      return;
    }

    // 断网时直接提示，不再发起注定失败的请求
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (activeButton) {
        activeButton.disabled = false;
      }
      showError(t.content_error_offline, { onRetry: retry, errorCode: 'NETWORK_OFFLINE' });
      return;
    }

    // Markdown 转换：通过 background script 处理
    const metadata = isArxivAbsPage
      ? metadataExtractor.extractFromAbsPage()
      : await fetchMetadataFromAbsPage();
    if (type === 'mineru') metadata.forceMineru = true;
    if (type === 'copy') metadata.copyOnly = true;
    if (target) metadata.target = target; // 弹窗选的去处；不带时由后台按设置决定
    // PDF / HTML 页没有状态卡，失败原因改由系统通知告诉用户
    if (!fromPopup && type !== 'copy' && !document.querySelector('.arxiv-md-progress')) metadata.notifyFailure = true;
    if (exportOptions && typeof exportOptions === 'object') metadata.exportOptions = exportOptions;

    logger.debug('Extracted metadata:', metadata);

    chrome.runtime.sendMessage(
      { type: 'CONVERT_PAPER', data: metadata },
      async (response) => {
        // Check for extension context invalidation (happens when extension reloads)
        if (chrome.runtime.lastError) {
          logger.error(
            'Failed to send message to background:',
            chrome.runtime.lastError.message,
          );
          // Restore button state
          if (activeButton) {
            activeButton.disabled = false;
          }
          showError(t.content_error_extension_reloaded);
          return;
        }

        logger.debug('Markdown conversion response:', response);

        // 处理重复任务的情况
        if (response && response.duplicate) {
          const existingTask = response.existingTask;
          const statusText = {
            pending: t.popup_status_pending || 'Pending',
            processing: t.popup_status_processing || 'Processing',
            completed: t.popup_status_completed || 'Completed',
            failed: t.popup_status_failed || 'Failed',
          }[existingTask.status] || existingTask.status;

          const confirmMessage = t.content_confirm_duplicate.replace(
            '{status}',
            statusText,
          );

          if (confirm(confirmMessage)) {
            // 用户确认，强制创建新任务
            logger.info('User confirmed to create duplicate task');
            chrome.runtime.sendMessage(
              { type: 'START_MINERU_TASK_FORCE', data: metadata },
              (forceResponse) => {
                if (activeButton) {
                  activeButton.disabled = false;
                }
                clearProgressState();
                notifyOutcome({ ok: !!(forceResponse && forceResponse.success), background: true });
                if (forceResponse && forceResponse.success) {
                  logger.info('Duplicate task created successfully:', forceResponse.taskId);
                  reportShortcutClear();
                } else {
                  // H-01：强制提交失败不经过 showError，单独上报，徽标「!」
                  reportShortcutFailure();
                }
              }
            );
          } else {
            // 用户取消
            logger.info('User cancelled duplicate task creation');
            notifyOutcome({ ok: false, cancelled: true });
            reportShortcutClear();
            if (activeButton) {
              activeButton.disabled = false;
            }
            clearProgressState();
          }
          return;
        }

        if (activeButton) {
          activeButton.disabled = false;
        }

        // 后台把转换结果包在 data 里：data.success === false 同样是失败
        const failure = response?.success === false
          ? response
          : response?.data?.success === false ? response.data : null;
        if (failure) {
          // 复制失败只在弹窗里说，不在页面留一张红卡
          if (type === 'copy') {
            clearProgressState();
            notifyOutcome({
              ok: false,
              error: statusCardErrorText(failure, t, 'Conversion failed'),
              ...(failure.errorCode ? { errorCode: failure.errorCode } : {}),
            });
            return;
          }
          const text = statusCardErrorText(failure, t, 'Conversion failed');
          if (isNoMarkdown(failure)) {
            showNoMarkdown(text, {
              errorCode: failure.errorCode,
              onPdf: () => handleConversionTrigger('pdf'),
              onParse: () => handleConversionTrigger('mineru'),
            });
          } else if (failure.errorCode === 'NEED_KEY') {
            showError(text, {
              errorCode: 'NEED_KEY',
              action: { label: t.err_action_settings, onClick: () => chrome.runtime.sendMessage({ type: 'OPEN_SETTINGS', tab: 'pdf' }) },
            });
          } else if (isCanceledDownload(failure)) {
            showCanceled(text);
          } else {
            showError(text, { onRetry: retry, errorCode: failure.errorCode });
          }
          return;
        }

        // 复制 Markdown：不落盘，直接把正文回给弹窗写剪贴板；正文可能不完整时一并告诉弹窗
        if (type === 'copy') {
          clearProgressState();
          notifyOutcome({
            ok: true,
            filename: response?.data?.filename,
            markdown: response?.data?.markdown || '',
            incomplete: !!response?.data?.incomplete,
            integrity: response?.data?.integrity || null,
          });
          return;
        }

        // batch9 ①：4 分钟后下载还在继续，不是失败
        if (response?.data?.pending) {
          showPending(t.content_download_pending, response.data.downloadId);
        } else if (response?.data?.background) {
          // rp2b ③：异步后端（PaddleOCR / MinerU）只是提交成功，不是完成
          showSubmitted(response.data.provider);
        } else if (response?.data?.filename) {
          showResult({
            filename: response.data.filename,
            markdown: response.data.markdown || '',
            integrity: response.data.incomplete ? response.data.integrity : null,
            imagesFailed: response.data.imagesFailed,
          });
        } else {
          // R5-06：标题已是「已完成」，detail 不再重复同一句
          showSuccess(successDetail(response));
        }

        // 通知已由 background script 处理，不需要在这里显示 Toast
      },
    );
  } catch (error) {
    logger.error('Conversion trigger failed:', error);

    // 恢复按钮状态
    const activeButton =
      type === 'pdf'
        ? document.querySelector('.arxiv-pdf-download-btn')
        : document.querySelector('.arxiv-md-convert-btn');
    if (activeButton) {
      activeButton.disabled = false;
    }

    showError(statusCardErrorText(error, t, 'Conversion trigger failed'), isContextInvalidated(error) ? {} : { onRetry: retry });
  }
}

async function handlePdfDownloadDirect(button) {
  const restoreButton = () => {
    if (button) {
      button.disabled = false;
      setChildren(button, ...pdfButtonContent(t)); // AR-04
      button.removeAttribute('aria-busy');
    }
  };

  try {
    setProgressState({
      text: t.content_progress_downloading,
      percent: null, // AB8-05：真实进度由后台 CONVERSION_PROGRESS 推送，开始时不显示 0%
      state: 'processing',
    });

    if (button) {
      // 设计附录 D2（AX-04）：下载中只把图标换成 spinner（同为 16px），文字不变，按钮宽度不变；状态交给 aria-busy
      setChildren(button, svg(document, ICON_SPINNER), ...pdfButtonContent(t).slice(1)); // AR-04
      button.setAttribute('aria-busy', 'true');
    }

    const metadata = isArxivAbsPage
      ? metadataExtractor.extractFromAbsPage()
      : await fetchMetadataFromAbsPage();

    chrome.runtime.sendMessage(
      { type: 'DOWNLOAD_PDF', data: metadata },
      (response) => {
        restoreButton();

        if (chrome.runtime.lastError) {
          logger.error('PDF download message failed:', chrome.runtime.lastError.message);
          showError(t.content_error_extension_reloaded);
          return;
        }

        if (response && (response.success === false || response.data?.success === false)) {
          (isCanceledDownload(response) ? showCanceled : showError)(statusCardErrorText(response, t, 'PDF download failed', { download: true }), { onRetry: () => handleConversionTrigger('pdf') });
          return;
        }

        if (response?.data?.pending || response?.pending) {
          showPending(t.content_download_pending, (response.data || response).downloadId);
          return;
        }
        showSuccess(successDetail(response)); // R5-06：不重复标题
        logger.info('PDF download initiated via background');
      }
    );
  } catch (error) {
    logger.error('PDF download failed:', error);
    restoreButton();
    (isCanceledDownload(error) ? showCanceled : showError)(statusCardErrorText(error, t, 'PDF download failed', { download: true }), isContextInvalidated(error) ? {} : { onRetry: () => handleConversionTrigger('pdf') });
  }
}

async function fetchMetadataFromAbsPage() {
  const arxivId = metadataExtractor._extractIdFromUrl(window.location.href);

  if (!arxivId) {
    throw new Error('Cannot extract arXiv ID');
  }

  // 使用 API 获取
  return await metadataExtractor.fetchMetadataFromApi(arxivId);
}


let pdfFab = null;
let buttonsObserver = null;
async function setupFab() {
  const show = await storage.getShowPdfFab().catch(() => true);
  if (show) mountFab();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !changes.showPdfFab) return;
    if (changes.showPdfFab.newValue === false) { buttonsObserver?.disconnect(); if (pdfFab) { pdfFab.remove(); pdfFab = null; } }
    else if (!pdfFab) mountFab();
  });
}

function mountFab() {
  pdfFab = mountPdfFab(document, {
    labels: {
      idle: t.content_fab_idle, run: t.content_fab_run, ok: t.content_fab_ok, err: t.content_fab_err,
    },
    onClick: () => handleConversionTrigger('markdown'),
  });
  // 摘要页的按钮在投稿记录下面，看得见它时不再放第二个
  const buttons = document.querySelector('.arxiv-md-btn-container');
  if (!buttons) return;
  pdfFab.setHidden(true);
  buttonsObserver = new IntersectionObserver(([entry]) => pdfFab?.setHidden(entry.isIntersecting));
  buttonsObserver.observe(buttons);
}

/** 悬浮按钮和气泡跟着这次导出走；快捷键发起的也一样，不再只有系统通知 */
function trackOnFab() {
  const fab = pdfFab;
  if (!fab) return;
  fab.setState('run');
  fab.showTip('');
  onNextOutcome((res) => {
    fab.setState(res && res.ok ? 'ok' : 'err');
    if (fab.button.hidden) return; // 结果卡片就在眼前
    const card = document.querySelector('.arxiv-md-btn-container');
    if (res?.ok) {
      const { markdown } = res;
      fab.showTip(res.filename ? t.content_result_saved.replace('{filename}', res.filename) : res.message, markdown ? {
        label: t.content_btn_copy_md,
        onClick: async () => (await writeClipboard(markdown) ? t.content_copy_done : t.content_copy_failed),
      } : null);
    } else {
      fab.showTip(res?.error, card ? { label: t.content_fab_options, onClick: () => card.scrollIntoView({ block: 'center' }) } : null);
    }
  });
}
