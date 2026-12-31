// ar5iv HTML → Markdown 转换器

import logger from '@utils/logger';
import { isNetworkError, offlineError } from '@utils/network-error';
import { cleanHtml, convertPaperHtml } from './paper-markdown';
import { isEmptyResultError } from '@pdf-core/output/pre-save';
import { HTML_FAILURE, HTML_PAPER_SOURCES, htmlFailure, loadHtmlPaper, selectConversionSource } from '../html-paper';

class Ar5ivConverter {
  async checkAvailability(arxivId, fetchImpl) {
    try {
      const selected = await selectConversionSource(arxivId, fetchImpl);
      const available = selected.tier !== 'pdf';
      logger.debug(`HTML availability: ${arxivId} -> ${available} (${selected.tier})`);
      return available;
    } catch (error) {
      logger.error('HTML availability check failed:', error);
      return false;
    }
  }

  cleanHtml(html) {
    return cleanHtml(html);
  }

  async convert(arxivId, options = {}) {
    logger.info(`Starting HTML conversion for ${arxivId}`);

    const paperInfo = options.paperInfo || {};
    let conversionError = null; // 拿到了 HTML 但转换出错：不是「没有 HTML」
    let busyError = null;

    let networkFailures = 0;
    let networkError = null;
    let emptyError = null; // AR-02：任一来源是“有页面没正文”，最终按空内容处理
    for (const source of HTML_PAPER_SOURCES) {
      const paper = await loadHtmlPaper(source, arxivId, options.fetchImpl, (error) => {
        if (isNetworkError(error)) {
          networkFailures += 1;
          networkError = error;
        } else {
          if (isEmptyResultError(error)) emptyError = error;
          else busyError = error;
        }
      });
      if (!paper) continue;

      try {
        const converted = convertPaperHtml({
          html: paper.html,
          arxivId,
          source: paper.source,
          pageUrl: paper.finalUrl,
          paperInfo,
          includeMetadata: options.includeMetadata !== false,
          exportOptions: options.exportOptions,
        });
        if (!converted.integrity.complete) {
          logger.warn(`HTML export may be incomplete for ${arxivId}:`, converted.integrity);
        }

        logger.info(`HTML conversion successful for ${arxivId} via ${paper.source}`);

        return {
          markdown: converted.markdown,
          title: converted.title,
          authors: converted.authors,
          excerpt: converted.excerpt,
          integrity: converted.integrity,
          metadata: {
            arxivId: arxivId,
            source: paper.source,
            sourceLabel: paper.label,
            conversionTime: new Date().toISOString(),
          },
        };
      } catch (error) {
        if (isEmptyResultError(error)) emptyError = error;
        else conversionError = error;
        logger.warn(`HTML source ${paper.source} conversion failed for ${arxivId}:`, error);
      }
    }

    // 所有来源都是网络层失败：断网
    if (networkFailures === HTML_PAPER_SOURCES.length) {
      logger.warn(`HTML conversion failed for ${arxivId}: network unavailable`);
      throw offlineError(networkError);
    }
    let failure = conversionError;
    if (!failure && emptyError) failure = htmlFailure(HTML_FAILURE.EMPTY_HTML, 'HTML version has no content');
    // 有来源没给出明确答复（限流、出错、连不上）时不能断言「没有 HTML 版」
    if (!failure && (busyError || networkFailures > 0)) failure = htmlFailure(HTML_FAILURE.SOURCE_BUSY, busyError?.message || 'an HTML source is unreachable');
    if (!failure) failure = htmlFailure(HTML_FAILURE.NO_HTML, 'HTML version not available');
    logger.error(`HTML conversion failed for ${arxivId}:`, failure);
    throw failure;
  }
}

export { rescueEscapedContent } from './paper-markdown';

export default new Ar5ivConverter();
