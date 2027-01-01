/**
 * 一篇 arXiv 论文 → 带元数据的 Markdown：查 API 元数据，转官方 HTML / ar5iv，都没有时按需退到摘要。
 * 扩展后台与 to-md-mcp 离线转换共用这一个入口（见 to-md-mcp/scripts/build-cores.js），不依赖 chrome.* 和标签页。
 */
import logger from '@utils/logger';
import { fetchWithTimeout } from '@utils/fetch-timeout';
import ar5ivConverter from './converter/ar5iv-converter';
import { arxivApiUrl, parseArxivAtom, yearFromArxivId } from './arxiv-api';
import { buildFrontMatter, generateFilename } from './export-options';
import { buildArxivBibtex } from '@core/bibtex';
import { withdrawnLine } from './withdrawn';

/**
 * Build a fallback Markdown document from metadata + abstract when a paper has no HTML version.
 */
export function buildAbstractFallbackMarkdown(meta = {}, exportOptions = {}) {
  const arxivId = meta.arxivId || '';
  const title = meta.title || `arXiv:${arxivId}`;
  const url = meta.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : '');
  const authors = Array.isArray(meta.authors) ? meta.authors : [];
  const year = meta.year ? String(meta.year) : '';
  const includeMetadata = exportOptions.includeMetadata !== false;
  const fm = includeMetadata
    ? buildFrontMatter({
      title,
      arxivId,
      source: 'arxiv-abstract',
      authors,
      year,
      url,
      categories: meta.categories,
      withdrawn: meta.withdrawn,
    }, exportOptions)
    : '';
  const authorLine = authors.length ? `**Authors:** ${authors.join(', ')}\n\n` : '';
  const linkLine = url ? `**arXiv:** [${arxivId}](${url}) · [PDF](https://arxiv.org/pdf/${arxivId}.pdf)\n\n` : '';
  const abstractBody = meta.abstract ? `## Abstract\n\n${meta.abstract}\n` : '';
  const gone = meta.withdrawn ? `${withdrawnLine(meta.withdrawn, arxivId)}\n\n` : '';
  const baseContent = `${fm}# ${title}\n\n${gone}${authorLine}${linkLine}${abstractBody}`;
  const content = exportOptions.appendBibtex
    ? `${baseContent.trimEnd()}\n\n## BibTeX\n\n\`\`\`bibtex\n${buildArxivBibtex({ arxivId, title, authors, year }).trim()}\n\`\`\`\n`
    : baseContent;
  const filename = generateFilename({ title, id: arxivId, arxivId, authors, year }, 'md', exportOptions);
  return {
    filename,
    content,
    title,
    authors,
    year,
    arxivId,
    url,
    source: 'arxiv-abstract',
    partial: {
      reason: 'no_html',
      message: 'HTML version unavailable; returned paper metadata and abstract.',
    },
  };
}

async function fetchPaperInfo(arxivId, fetchImpl) {
  const known = { arxivId, title: '', authors: [], year: yearFromArxivId(arxivId), url: `https://arxiv.org/abs/${arxivId}` };
  try {
    const response = await fetchWithTimeout(arxivApiUrl(arxivId), {}, { fetchImpl });
    if (!response.ok) throw new Error(`arXiv API returned ${response.status}`);
    const { title, authors, year, abstract, subjects, withdrawn } = parseArxivAtom(await response.text(), arxivId);
    return { ...known, title, authors, year: year || known.year, abstract, subjects, ...(withdrawn ? { withdrawn } : {}) };
  } catch (error) {
    // 元数据只是补充，正文仍可能拿得到
    logger.warn(`arXiv API metadata unavailable for ${arxivId}:`, error?.message || error);
    return known;
  }
}

/**
 * @param {{ arxivId: string, options?: object, requireHtml?: boolean, fetchImpl?: typeof fetch }} input
 *   requireHtml：存进笔记库的必须是正文，没有 HTML 时抛错，不拿摘要冒充
 */
export async function exportArxivPaper({ arxivId, options = {}, requireHtml = false, fetchImpl = (...args) => fetch(...args) }) {
  const paperInfo = await fetchPaperInfo(arxivId, fetchImpl);
  let result;
  try {
    result = await ar5ivConverter.convert(arxivId, {
      includeMetadata: options.includeMetadata !== false,
      paperInfo,
      exportOptions: options,
      fetchImpl,
    });
  } catch (error) {
    if (requireHtml || (!paperInfo.title && !paperInfo.abstract)) throw Object.assign(error, { paperInfo }); // 题录已经查到，改读 PDF 时用得上
    logger.info(`No usable HTML for ${arxivId}, returning the abstract:`, error?.message || error);
    return buildAbstractFallbackMarkdown(paperInfo, options);
  }
  const title = result.title || paperInfo.title;
  const authors = result.authors || [];
  return {
    filename: generateFilename({ title, authors, year: paperInfo.year, arxivId }, 'md', options),
    title,
    authors,
    year: paperInfo.year ? String(paperInfo.year) : '',
    arxivId,
    url: paperInfo.url,
    source: result.metadata.source,
    content: result.markdown,
    incomplete: result.integrity?.complete === false,
    integrity: result.integrity || null,
  };
}
