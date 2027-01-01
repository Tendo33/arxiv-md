// 主转换器

import ar5ivConverter from './ar5iv-converter';
import { paperFetch } from '../paper-cache';
import { paperLoads } from '../paper-loads';
import { HTML_FAILURE } from '@core/html-paper';
import { assertSavableMarkdown, isEmptyResultError } from '@pdf-core/output/pre-save';
import storage from '@utils/storage';
import logger from '@utils/logger';
import { isNetworkError, NETWORK_OFFLINE_CODE } from '@utils/network-error';
import {
  CONVERSION_TIER,
  CONVERSION_MODE,
  ERROR_MESSAGES,
  API,
} from '@config/constants';
import { generateFilename } from '@core/export-options';
import {
  downloadFile,
  downloadFailureKind,
  showNotification,
} from '@utils/chrome-downloads';
import { incompleteNotification, resolveNotifyLanguage } from './incomplete-notification';
import { converterNotification } from './converter-notifications';
import { pdfTextNote } from './pdf-text-note';
import { deliverNote } from '@background/deliver';
import { isCanceled } from '@utils/cancel';
import { saveErrorText } from '@utils/save-panel';

// 通知语言跟随扩展设置；取不到时交给 converterNotification 的默认规则，不能让通知拖垮转换
function notifyLang() {
  return Promise.resolve()
    .then(() => storage.getLanguage())
    .catch(() => null);
}
import { ParseError } from '@pdf-core/errors';

/**
 * 主转换器：HTML（arXiv 官方 → ar5iv）或 PDF 解析。没有 HTML 时返回失败原因，由用户决定存 PDF 还是解析
 */
// batch8 AB7-01：PDF 下载失败 → 失败类别 + 通知 key。网络类沿用 AB6-06 的 NETWORK_OFFLINE（状态卡显示网络文案）。
// batch9 ①：4 分钟后还没完成 → 不算失败，通知「仍在下载」；如果之后完成，补发「已保存」通知
function isStillRunning(error) {
  return error?.code === 'DOWNLOAD_STILL_RUNNING';
}
// batch9 P3③：在 Chrome 里取消 / 移除下载不算失败——发起页有卡片时只更新卡片，不再弹系统通知；没有卡片才通知
const isCancelKind = (kind) => kind === 'canceled' || kind === 'removed';

function lateSavedNotifier(key, filename, tabId = null) {
  return (downloadId) => {
    notifyLang().then((lang) => {
      const n = converterNotification(key, { filename }, lang);
      showNotification(n.title, n.message, 'basic');
    }).catch(() => {});
    // batch9 M2：pending 卡片不自动收起，下载补完成时通知发起页把它换掉
    if (tabId != null) {
      try {
        const r = chrome.tabs.sendMessage(tabId, { type: 'PDF_DOWNLOAD_SETTLED', data: { ok: true, filename, ...(downloadId != null ? { downloadId } : {}) } });
        if (r && typeof r.catch === 'function') r.catch(() => {});
      } catch { /* 页面已关闭 */ }
    }
  };
}
// batch9 审查 P3②：超时后下载被中断——按 AB7 失败原因补发通知，并让发起页把 pending 卡片换成对应的失败/已取消卡
function lateFailureNotifier(tabId = null) {
  return (error) => {
    const { notifyKey, fields } = pdfDownloadFailure(error);
    const notify = () => notifyLang().then((lang) => {
      const n = converterNotification(notifyKey, {}, lang);
      showNotification(n.title, n.message, 'basic');
    }).catch(() => {});
    const downloadId = error?.downloadId;
    let reply = Promise.resolve(null);
    if (tabId != null) {
      try {
        const r = chrome.tabs.sendMessage(tabId, { type: 'PDF_DOWNLOAD_SETTLED', data: { ok: false, success: false, ...fields, ...(downloadId != null ? { downloadId } : {}) } });
        if (r && typeof r.then === 'function') reply = r.catch(() => null);
      } catch { /* 页面已关闭 */ }
    }
    if (!isCancelKind(fields.downloadFailure)) notify();
    else reply.then((res) => { if (!res?.handled) notify(); });
  };
}
// release-polish AB8-05：页面 PDF 按钮的下载进度发回页面状态卡（progress 为 null = 总大小未知，不显示百分比）
function downloadProgressToTab(tabId) {
  if (tabId == null) return null;
  return (progress) => {
    try {
      const r = chrome.tabs.sendMessage(tabId, { type: 'CONVERSION_PROGRESS', data: { tier: 'pdf', stage: 'downloading', progress, bytesKnown: typeof progress === 'number' } });
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch { /* 页面已关闭 */ }
  };
}
async function notifyStillRunning() {
  const n = converterNotification('download_pending', {}, await notifyLang());
  showNotification(n.title, n.message, 'basic');
}

function pdfDownloadFailure(error) {
  const kind = isNetworkError(error) ? 'network' : downloadFailureKind(error);
  const notifyKey = { network: 'download_failed_network', server: 'download_failed_server', notfound: 'download_failed_notfound',
    forbidden: 'download_failed_forbidden', canceled: 'download_canceled',
    file: 'download_failed_file', removed: 'download_removed' }[kind] || 'download_failed';
  return {
    notifyKey,
    fields: { downloadFailure: kind, ...(kind === 'network' ? { errorCode: NETWORK_OFFLINE_CODE } : {}) },
  };
}

const pdfUrlOf = ({ pdfUrl, arxivId }) => (typeof pdfUrl === 'string' && /^https:\/\/(?:export\.)?arxiv\.org\/pdf\//i.test(pdfUrl) ? pdfUrl : `${API.ARXIV_PDF}/${arxivId}.pdf`);
const bareId = (id) => String(id).replace(/v\d+$/, '');

class MainConverter {
  constructor() {
    this._parseTaskStarter = null;
    this._pdfReader = null;
  }

  /** 没有网页版时能不能改用 PDF 里的文字 */
  get canReadPdf() { return Boolean(this._pdfReader?.available()); }

  /** 读 PDF 文字的那一个，也由 background 注入；没有它（Firefox）时，没有网页版的论文只能下载或解析 PDF */
  setPdfReader(reader) {
    this._pdfReader = reader;
  }

  /** 由 background 启动时注入，避免 core 反向动态 import background 形成循环依赖 */
  setParseTaskStarter(fn) {
    this._parseTaskStarter = typeof fn === 'function' ? fn : null;
  }

  async convert(paperInfo, onProgress = null, tabId = null, control = undefined) {
    const { arxivId } = paperInfo;
    // 复制 Markdown：只取正文，不下载文件、不提交 PDF 解析任务
    const copyOnly = !!paperInfo.copyOnly;
    logger.info('Starting conversion:', arxivId, copyOnly ? '(copy only)' : '');

    const mode = await storage.getConversionMode();
    // R4-01：按当前选中的后端判断是否已配置（以前只看 MinerU token，PaddleOCR 用户四个入口全部失效）
    const { ready: pdfReady, provider } = await storage.getPdfParseReadiness();
    const includeMetadata = await storage.getIncludeMetadata();
    const storedExportOptions = typeof storage.getExportOptions === 'function'
      ? await storage.getExportOptions().catch(() => ({}))
      : {};
    const exportOptions = { ...storedExportOptions, ...(paperInfo.exportOptions || {}) };

    // popup「PDF 解析」按钮（C-2）带 forceMineru：当前后端有 Key 就直接走 PDF 解析
    if (!copyOnly && (mode === CONVERSION_MODE.ALWAYS_MINERU || paperInfo.forceMineru) && pdfReady) {
      control?.commit(); // 提交以后在任务列表里管
      return this._convertWithMinerU(paperInfo, onProgress, tabId, provider);
    }

    if (paperInfo.forceMineru && !copyOnly) {
      return { success: false, errorCode: 'NEED_KEY', provider, error: 'PDF parsing key missing' };
    }

    return this._convertWithTieredStrategy(
      paperInfo,
      mode,
      pdfReady,
      onProgress,
      tabId,
      includeMetadata,
      copyOnly,
      exportOptions,
      control,
    );
  }

  async _convertWithTieredStrategy(
    paperInfo,
    mode,
    pdfReady,
    onProgress,
    tabId,
    includeMetadata,
    copyOnly = false,
    exportOptions = {},
    control = undefined,
  ) {
    const { arxivId, title } = paperInfo;
    let result;
    let filename;
    let fromPdf;

    // Tier 1: official arXiv HTML, then ar5iv
    try {
      if (onProgress)
        onProgress({ tier: 'html', stage: 'checking', progress: 0 });
      logger.info('Tier 1: Trying HTML conversion...');

      const stop = onProgress ? paperLoads.follow(arxivId, ({ done, total }) => {
        if (done) onProgress({ tier: 'html', stage: 'downloading', done, total, bytesKnown: total > 0, progress: total ? (100 * done) / total : null });
      }) : () => {};
      result = await ar5ivConverter.convert(arxivId, {
        includeMetadata,
        paperInfo,
        exportOptions,
        fetchImpl: paperFetch,
      }).finally(stop);
      // AR-02：空正文不算转换成功
      assertSavableMarkdown(result?.markdown, { provider: result?.metadata?.source || 'html' });
      const fileMeta = {
        title: result.title || title,
        authors: paperInfo.authors,
        year: paperInfo.year,
        arxivId: arxivId,
      };
      filename = generateFilename(fileMeta, 'md', exportOptions);
    } catch (ar5ivError) {
      logger.warn('Tier 1 failed:', ar5ivError.message);

      const noHtml = isEmptyResultError(ar5ivError) ? HTML_FAILURE.EMPTY_HTML : HTML_FAILURE[ar5ivError.code];
      let pdfError;
      if (noHtml && noHtml !== HTML_FAILURE.SOURCE_BUSY && this.canReadPdf) {
        try {
          const note = await this.readPdf(paperInfo, { onProgress, includeMetadata, exportOptions, signal: control?.signal });
          if (copyOnly) return note;
          ({ filename, fromPdf } = note);
          result = { markdown: note.markdown };
        } catch (error) {
          if (isCanceled(error)) throw error;
          logger.warn('Reading the PDF failed:', error);
          pdfError = error.code || 'pdf_parse';
        }
      }

      if (!fromPdf) return this._htmlFailure(ar5ivError, { paperInfo, pdfError, control });
    }

    // AF3-01：导出明显少于页面时仍然保存，但通知、徽标和页内提示都改为「可能不完整」
    const incomplete = !!(result.integrity && result.integrity.complete === false);
    const converted = {
      success: true,
      tier: CONVERSION_TIER.AR5IV_LOCAL,
      filename,
      markdown: result.markdown,
      ...(fromPdf ? { fromPdf } : {}),
      ...(paperInfo.withdrawn ? { withdrawn: paperInfo.withdrawn } : {}),
      ...(incomplete ? {
        incomplete: true,
        integrity: {
          expectedSections: result.integrity.source.headings,
          exportedSections: result.integrity.exported.headings,
        },
      } : {}),
    };
    if (copyOnly) return converted; // 复制不落盘，也不弹「已保存」通知

    let saved;
    try {
      saved = await deliverNote({ markdown: result.markdown, filename, target: paperInfo.target, onProgress: onProgress || undefined, control });
    } catch (error) {
      if (isCanceled(error)) throw error;
      logger.warn('Saving failed:', error);
      const known = saveErrorText('en', error.code);
      const failure = { success: false, errorCode: known ? error.code : paperInfo.target === 'mcp' ? 'mcp_failed' : 'save_failed', folder: error.details?.folder || '', error: error.message };
      if (paperInfo.notifyFailure) {
        const [heading, next] = saveErrorText(resolveNotifyLanguage(await notifyLang()), failure.errorCode, failure.folder, { onPage: true });
        showNotification(heading, next, 'basic');
      }
      return failure;
    }
    await storage.incrementConversion(CONVERSION_TIER.AR5IV_LOCAL);
    if (onProgress) onProgress({ tier: result.metadata?.source || 'html', stage: 'completed', progress: 100 });
    // 通知语言跟随扩展设置（与 popup、页面条一致）
    const lang = await notifyLang();
    const n = incomplete
      ? incompleteNotification({ expected: result.integrity.source.headings, actual: result.integrity.exported.headings, filename: saved.path }, lang)
      : converterNotification(fromPdf ? 'pdf_text' : 'done', {
        filename: saved.path,
        source: result.metadata?.sourceLabel || (result.metadata?.source === 'arxiv-html' ? 'arXiv HTML' : 'ar5iv'),
      }, lang);
    showNotification(n.title, n.message, 'basic');
    logger.info('Saved:', saved.path);
    return { ...converted, filename: saved.path, target: saved.target, downloadId: saved.downloadId, images: saved.images, imagesFailed: saved.imagesFailed };
  }

  /** 没转成：说清原因；没有 HTML 版时不替用户改存 PDF，由界面让用户选 */
  async _htmlFailure(htmlError, { paperInfo, pdfError, control }) {
    const empty = isEmptyResultError(htmlError);
    const [errorCode, error] = isNetworkError(htmlError) ? ['NETWORK_OFFLINE', ERROR_MESSAGES.NETWORK_OFFLINE]
      : [empty ? HTML_FAILURE.EMPTY_HTML : HTML_FAILURE[htmlError.code] || 'CONVERSION_FAILED', htmlError.message];
    // PDF / HTML 页没有状态卡，快捷键和悬浮按钮失败时用系统通知说明原因和下一步
    if (paperInfo.notifyFailure && !control?.signal.aborted) {
      const key = { NO_HTML: 'no_html', EMPTY_HTML: 'no_html', SOURCE_BUSY: 'source_busy', NETWORK_OFFLINE: 'offline' }[errorCode] || 'convert_failed';
      const n = converterNotification(key, {}, await notifyLang());
      showNotification(n.title, n.message, 'basic');
    }
    return { success: false, tier: CONVERSION_TIER.AR5IV_LOCAL, errorCode, error, ...(pdfError ? { pdfError, title: paperInfo.title } : {}) };
  }

  /** 论文没有网页版：读出 PDF 的文字，写明来历。不落盘 */
  async readPdf(paperInfo, { onProgress, includeMetadata, exportOptions, signal }) {
    const { arxivId, title, authors, year } = paperInfo;
    const pdfUrl = pdfUrlOf(paperInfo);
    let text;
    try {
      text = await this._pdfReader.read(pdfUrl, {
        signal,
        onProgress({ kind, done, total }) {
          paperLoads.report(bareId(arxivId), kind === 'page' ? { done, total, unit: 'page' } : { done, total, unit: 'pdf' });
          if (kind === 'page') onProgress?.({ tier: 'pdf-text', stage: 'pages', done, total });
          else onProgress?.({ tier: 'pdf-text', stage: 'downloading', done, total, bytesKnown: total > 0, progress: total ? (100 * done) / total : null });
        },
      });
    } finally {
      paperLoads.report(bareId(arxivId), null);
    }
    return {
      success: true,
      tier: CONVERSION_TIER.AR5IV_LOCAL,
      filename: generateFilename({ title, authors, year, arxivId }, 'md', exportOptions),
      markdown: pdfTextNote(text, { paperInfo, pdfUrl, includeMetadata, exportOptions }),
      fromPdf: { pages: text.pages, read: text.read },
      ...(paperInfo.withdrawn ? { withdrawn: paperInfo.withdrawn } : {}),
    };
  }

  async _convertWithMinerU(paperInfo, onProgress, tabId, providerId = null) {
    const { arxivId, title } = paperInfo;
    logger.info('PDF parse requested, submitting background task...');

    // R4-01：校验当前后端的 Key（不再写死 MinerU）
    const readiness = providerId ? { ready: true, provider: providerId } : await storage.getPdfParseReadiness();
    if (!readiness.ready) {
      throw new ParseError('AUTH_INVALID', { provider: readiness.provider });
    }
    const provider = readiness.provider;

    // 检测运行环境：background 还是 content script
    const isBackgroundContext = typeof chrome !== 'undefined' &&
      chrome.runtime &&
      chrome.runtime.getManifest;

    if (isBackgroundContext) {
      // 在 background 上下文中，直接导入并调用 taskManager 和处理函数
      try {
        const taskManager = (await import('@core/task-manager')).default;

        // 检查是否存在重复任务
        const existingTask = await taskManager.findTaskByArxivId(arxivId, provider);
        if (existingTask) {
          // 返回重复任务信息，让调用方决定如何处理
          return {
            success: false,
            duplicate: true,
            existingTask: {
              id: existingTask.id,
              status: existingTask.status,
              arxivId: existingTask.paperInfo.arxivId,
              title: existingTask.paperInfo.title,
            }
          };
        }

        const task = await taskManager.addTask(paperInfo, 'mineru', provider);
        const startTask = this._parseTaskStarter;

        // 使用 setTimeout 确保当前调用栈完成后再处理，避免阻塞响应
        setTimeout(() => {
          // QA P1-KA：走注入的 startParseTask，和 START_PDF_TASK 一样挂 keepAlive alarm
          if (startTask) {
            startTask(task.id);
          } else {
            logger.error('parseTaskStarter not registered on converter');
          }
        }, 0);

        const n = converterNotification('task_submitted', { title }, await notifyLang());
        showNotification(n.title, n.message, 'basic');

        logger.info('MinerU task submitted:', task.id);

        return {
          success: true,
          tier: CONVERSION_TIER.MINERU_API,
          taskId: task.id,
          background: true,
          provider, // rp2b ③：页面提交卡片显示实际提交到的后端
        };
      } catch (error) {
        logger.error('Failed to submit MinerU task:', error);
        throw error;
      }
    } else {
      // 在 content script 上下文中，发送消息到 background
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(
          {
            type: 'START_MINERU_TASK',
            data: paperInfo,
          },
          (response) => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
              return;
            }

            if (response && response.success) {
              notifyLang().then((lang) => {
                const n = converterNotification('task_submitted', { title }, lang);
                showNotification(n.title, n.message, 'basic');
              });
              logger.info('MinerU task submitted:', response.taskId);

              resolve({
                success: true,
                tier: CONVERSION_TIER.MINERU_API,
                taskId: response.taskId,
                background: true,
                provider,
              });
            } else if (response && response.duplicate) {
              // 返回重复任务信息，让调用方决定如何处理
              resolve({
                success: false,
                duplicate: true,
                existingTask: response.existingTask,
              });
            } else {
              reject(new Error(response?.error || '提交任务失败'));
            }
          }
        );
      });
    }
  }

  async downloadPdf(paperInfo, tabId = null) {
    const { arxivId } = paperInfo;
    logger.info('Direct PDF download requested:', arxivId);
    logger.debug('Full paperInfo:', paperInfo);

    try {
      // 使用与 Markdown 相同的文件名格式: (Year) Title - FirstAuthor.pdf
      const filename = generateFilename(
        {
          title: paperInfo.title,
          authors: paperInfo.authors,
          year: paperInfo.year,
          arxivId: arxivId,
        },
        'pdf',
      );

      logger.debug('Generated filename:', filename);

      let downloadId;
      const pdfUrl = pdfUrlOf(paperInfo);
      try {
        downloadId = await downloadFile(pdfUrl, filename, { onLateComplete: lateSavedNotifier('pdf_saved', filename, tabId), onLateFailure: lateFailureNotifier(tabId), onProgress: downloadProgressToTab(tabId) });
      } catch (error) {
        if (!isStillRunning(error)) throw error;
        logger.warn('PDF download still running after timeout:', filename);
        await notifyStillRunning();
        return { success: true, pending: true, filename, downloadId: error.downloadId ?? null };
      }

      const n = converterNotification('pdf_saved', { filename }, await notifyLang());
      showNotification(n.title, n.message, 'basic');
      await storage.incrementConversion(CONVERSION_TIER.PDF_DOWNLOAD);
      logger.info('PDF download success:', filename);

      return { success: true, filename, downloadId };
    } catch (error) {
      logger.error('PDF download failed:', error);
      // 原始错误只进日志（上一行），通知按原因区分：网络（AB6-06）/ 服务端 / 取消 / 文件 / 其他（batch8 AB7-01）；超时不算失败（batch9）
      const { notifyKey, fields } = pdfDownloadFailure(error);
      // batch9 P3③：页面发起的下载被取消时，状态卡会显示「已取消」，不再额外弹系统通知
      if (!(tabId != null && isCancelKind(fields.downloadFailure))) {
        const n = converterNotification(notifyKey, {}, await notifyLang());
        showNotification(n.title, n.message, 'basic');
      }
      return {
        success: false,
        error: error.message,
        ...fields,
      };
    }
  }
}

// 导出单例
export default new MainConverter();

