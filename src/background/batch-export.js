/** 批量导出里的一篇：不需要打开论文页，直接取 HTML、转换、保存 */
import { exportArxivPaper } from '@core/paper-export';
import { assertSavableMarkdown, isEmptyResultError } from '@pdf-core/output/pre-save';
import { CONVERSION_TIER } from '@config/constants';
import { isNetworkError, NETWORK_OFFLINE_CODE } from '@utils/network-error';
import { saveToFolder } from '@utils/folder-store';
import { saveErrorText } from '@utils/save-panel';
import storage from '@utils/storage';
import { deliverNote } from './deliver';
import { BatchStop, throttledFetch } from './batch-queue';

const politeFetch = throttledFetch((...args) => fetch(...args));

/** 存不进去和是哪一篇无关：停下来，修好后从这一篇继续 */
const stop = (target) => (error) => {
  throw new BatchStop(saveErrorText('en', error.code) ? error.code : target === 'mcp' ? 'mcp_failed' : 'save_failed', error.details?.folder);
};

export async function exportBatchPaper(arxivId, target) {
  if (target === 'folder') await saveToFolder([]).catch(stop(target)); // 先查权限，不白请求 arXiv
  const [options, includeMetadata] = await Promise.all([storage.getExportOptions(), storage.getIncludeMetadata()]);
  let paper;
  try {
    paper = await exportArxivPaper({ arxivId, requireHtml: true, options: { ...options, includeMetadata }, fetchImpl: politeFetch });
    assertSavableMarkdown(paper.content, { provider: paper.source });
  } catch (error) {
    if (isNetworkError(error)) throw new BatchStop(NETWORK_OFFLINE_CODE);
    if (isEmptyResultError(error)) throw Object.assign(error, { code: 'EMPTY_HTML' });
    throw error;
  }
  // 保存窗口开多久都等：当成没存成的话，用户存好再点继续，同一篇会存两份
  const saved = await deliverNote({ markdown: paper.content, filename: paper.filename, target, untilSaved: true }).catch(stop(target));
  await storage.incrementConversion(CONVERSION_TIER.AR5IV_LOCAL);
  return { title: paper.title, path: saved.path, downloadId: saved.downloadId, imagesFailed: saved.imagesFailed, incomplete: paper.incomplete };
}
