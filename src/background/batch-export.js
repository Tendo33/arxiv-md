/** 批量导出里的一篇：不需要打开论文页，直接取 HTML、转换、保存；没有 HTML 版的读 PDF 里的文字 */
import { exportArxivPaper } from '@core/paper-export';
import { assertSavableMarkdown, isEmptyResultError } from '@pdf-core/output/pre-save';
import { CONVERSION_TIER } from '@config/constants';
import { isNetworkError, NETWORK_OFFLINE_CODE } from '@utils/network-error';
import { saveToFolder } from '@utils/folder-store';
import { saveErrorText } from '@utils/save-panel';
import storage from '@utils/storage';
import { deliverNote } from './deliver';
import { BatchStop, throttledFetch } from './batch-queue';

const inTurn = throttledFetch((work) => work()); // 网页和 PDF 排在同一条队里
const politeFetch = (...args) => inTurn(() => fetch(...args));

/** 换一篇也一样的（断线、arXiv 忙）让整批停下来，只是这一篇读不出来的记在这一篇上 */
function pdfFailure(error) {
  if (error.code === 'pdf_network') return new BatchStop(NETWORK_OFFLINE_CODE);
  return Object.assign(error, { code: ['pdf_timeout', 'pdf_http'].includes(error.code) ? 'SOURCE_BUSY' : error.code || 'pdf_parse' });
}

async function readPdf(paperInfo, pdf, options) {
  const { filename, markdown, fromPdf } = await inTurn(() => pdf.readPdf(paperInfo, options)).catch((error) => { throw pdfFailure(error); });
  return { title: paperInfo.title, filename, content: markdown, fromPdf };
}

/** 存不进去和是哪一篇无关：停下来，修好后从这一篇继续 */
const stop = (target) => (error) => {
  throw new BatchStop(saveErrorText('en', error.code) ? error.code : target === 'mcp' ? 'mcp_failed' : 'save_failed', error.details?.folder);
};

/** @param {{ canReadPdf: boolean, readPdf: Function }} pdf 主转换器 */
export async function exportBatchPaper(arxivId, target, pdf) {
  if (target === 'folder') await saveToFolder([]).catch(stop(target)); // 先查权限，不白请求 arXiv
  const [options, includeMetadata] = await Promise.all([storage.getExportOptions(), storage.getIncludeMetadata()]);
  let paper;
  try {
    paper = await exportArxivPaper({ arxivId, requireHtml: true, options: { ...options, includeMetadata }, fetchImpl: politeFetch });
    assertSavableMarkdown(paper.content, { provider: paper.source });
  } catch (error) {
    if (isNetworkError(error)) throw new BatchStop(NETWORK_OFFLINE_CODE);
    const code = isEmptyResultError(error) ? 'EMPTY_HTML' : error.code;
    if (!['NO_HTML', 'EMPTY_HTML'].includes(code) || !pdf.canReadPdf) throw Object.assign(error, { code });
    paper = await readPdf(error.paperInfo || paper || { arxivId }, pdf, { includeMetadata, exportOptions: options });
  }
  // 保存窗口开多久都等：当成没存成的话，用户存好再点继续，同一篇会存两份
  const saved = await deliverNote({ markdown: paper.content, filename: paper.filename, target, untilSaved: true }).catch(stop(target));
  await storage.incrementConversion(CONVERSION_TIER.AR5IV_LOCAL);
  return { title: paper.title, path: saved.path, target: saved.target, downloadId: saved.downloadId, imagesFailed: saved.imagesFailed, incomplete: paper.incomplete, fromPdf: Boolean(paper.fromPdf) };
}
