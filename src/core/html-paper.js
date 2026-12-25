import { API } from '@config/constants';
import logger from '@utils/logger';
import { fetchWithTimeout } from '@utils/fetch-timeout';
import { isAr5ivHtmlAvailable } from './ar5iv-availability';
import { ParseError, ERROR_REASONS } from '@pdf-core/errors';

export const HTML_PAPER_SOURCES = [
  { id: 'arxiv-html', label: 'arXiv HTML', base: API.ARXIV_HTML_BASE },
  { id: 'ar5iv', label: 'ar5iv', base: API.AR5IV_BASE },
];

const PDF_TIER = 'pdf';

/** HTML 转换失败的三种原因。调用方据此告诉用户下一步，不再替用户改存 PDF */
export const HTML_FAILURE = {
  NO_HTML: 'NO_HTML', // 两个来源都没有这篇论文的 HTML
  EMPTY_HTML: 'EMPTY_HTML', // 有页面但没有正文
  SOURCE_BUSY: 'SOURCE_BUSY', // 限流、服务器出错或部分来源连不上：现在说不准有没有
};

export function htmlFailure(code, message) {
  return Object.assign(new Error(message), { code });
}

const isTemporaryStatus = (status) => status === 429 || status === 408 || status >= 500;

/**
 * Official HTML and ar5iv both wrap the paper in `<article class="ltx_document">`.
 * An error page or an abstract redirect does not.
 */
export function hasLtxDocument(html) {
  return typeof html === 'string'
    && /<article\b[\s\S]{0,500}?class\s*=\s*["'][^"']*\bltx_document\b/i.test(html);
}

/**
 * 作者用 \includepdf 交稿时（例如 1412.6980），arXiv HTML 用一整段「See pages 1-last of paper.pdf」代替 PDF 里的正文。
 */
const PDF_PLACEHOLDER = /<p\b[^>]*>\s*See pages? [^<]{1,60}? of\s+(?:<a\b[^>]*>[^<]*<\/a>|[^<\s]+\.pdf)\s*<\/p>/gi;

/**
 * AR-02：ar5iv 没有可用转换时（例如 hep-th/9711200）仍返回 200 和 ltx_document，
 * 但标题是「No content available」、正文只有一个空 article 加上 ltx_ERROR 的 Fatal error 提示。
 * 这种页面和只有 PDF 占位句的页面都不算可转换，交给 PDF 兜底。
 */
export function isNoContentPage(html) {
  if (typeof html !== 'string') return true;
  if (/<title>\s*No content available\s*<\/title>/i.test(html)) return true;
  const body = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
  const docs = body.match(/<article\b[^>]*\bltx_document\b[^>]*>[\s\S]*?<\/article>/gi) || [];
  const text = docs.join(' ')
    .replace(PDF_PLACEHOLDER, '')
    .replace(/<span\b[^>]*\bltx_ERROR\b[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\s+/g, '');
  return text.length === 0;
}

export function isUsableHtmlPaper({ ok, finalUrl, contentType, html }) {
  return isAr5ivHtmlAvailable({ ok, finalUrl, contentType }) && hasLtxDocument(html) && !isNoContentPage(html);
}

/** AR-02：实现移到共用的写前检查（@pdf-core/output/pre-save），这里保留导出兼容旧调用 */
export { hasMarkdownBody } from '@pdf-core/output/pre-save';

export async function loadHtmlPaper(source, arxivId, fetchImpl = fetch, onError = null) {
  const url = `${source.base}/${arxivId}`;
  try {
    const response = await fetchWithTimeout(url, { method: 'GET', redirect: 'follow' }, { fetchImpl });
    const finalUrl = response.url || url;
    const contentType = response.headers?.get?.('content-type') || '';
    const html = typeof response.text === 'function' ? await response.text() : '';
    const usable = isUsableHtmlPaper({
      ok: response.ok,
      finalUrl,
      contentType,
      html,
    });
    logger.debug(
      `HTML source ${source.id}: ${arxivId} -> ${usable}, status ${response.status}, url: ${finalUrl}`,
    );
    if (!usable) {
      if (onError && isTemporaryStatus(response.status)) onError(htmlFailure(HTML_FAILURE.SOURCE_BUSY, `${source.label} returned ${response.status}`));
      // AR-02：页面在，但没有正文（ar5iv「No content available」等）→ 告诉调用方是“空内容”，不是“没有 HTML”
      if (onError && response.ok && hasLtxDocument(html) && isNoContentPage(html)) onError(new ParseError('PROVIDER_FAILED', { provider: source.id, reason: ERROR_REASONS.EMPTY_RESULT }));
      return null;
    }
    return {
      source: source.id,
      label: source.label,
      url,
      finalUrl,
      html,
    };
  } catch (error) {
    logger.warn(`HTML source ${source.id} failed for ${arxivId}:`, error);
    if (onError) onError(error);
    return null;
  }
}

/**
 * Try official arXiv HTML, then ar5iv.
 * `tier: 'pdf'` means neither source has a convertible paper.
 */
export async function selectConversionSource(arxivId, fetchImpl = fetch) {
  for (const source of HTML_PAPER_SOURCES) {
    const paper = await loadHtmlPaper(source, arxivId, fetchImpl);
    if (paper) return { tier: source.id, paper };
  }
  return { tier: PDF_TIER, paper: null };
}
