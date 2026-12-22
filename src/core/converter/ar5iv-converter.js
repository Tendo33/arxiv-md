// ar5iv HTML → Markdown 转换器

import { parseHTML } from 'linkedom';
import logger from '@utils/logger';
import { isNetworkError, offlineError } from '@utils/network-error';
import { measureSource, measureMarkdown, assessIntegrity } from './integrity';
import { assertSavableMarkdown, isEmptyResultError } from '@pdf-core/output/pre-save';
import { HTML_FAILURE, HTML_PAPER_SOURCES, htmlFailure, loadHtmlPaper, selectConversionSource } from '../html-paper';
import { buildFrontMatter, escapeYamlString } from '../export-options';
import { buildArxivBibtex } from '../../content/bibtex';

class Ar5ivConverter {
  constructor() {}

  /**
   * 发送 HTML 到 Content Script 进行 Markdown 转换
   * @private
   */
  async _convertToMarkdownInContentScript(html, tabId, assetPageUrl) {
    return new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(
        tabId,
        { type: 'CONVERT_HTML_TO_MARKDOWN', data: { html, assetPageUrl } },
        (response) => {
          if (chrome.runtime.lastError) {
            reject(
              new Error(
                `Content script communication failed: ${chrome.runtime.lastError.message}`,
              ),
            );
            return;
          }
          if (response && response.success) {
            resolve(response.markdown);
          } else {
            reject(new Error(response?.error || 'Markdown conversion failed'));
          }
        },
      );
    });
  }

  async checkAvailability(arxivId) {
    try {
      const selected = await selectConversionSource(arxivId);
      const available = selected.tier !== 'pdf';
      logger.debug(`HTML availability: ${arxivId} -> ${available} (${selected.tier})`);
      return available;
    } catch (error) {
      logger.error('HTML availability check failed:', error);
      return false;
    }
  }

  cleanHtml(html) {
    try {
      const { document } = parseHTML(html);
      // AF3-01：在删节点之前统计页面章节和正文量，供导出后核对完整性
      const integritySource = measureSource(document);

      // 提取标题
      let title = '';
      const titleSource = document.querySelector(
        '.ltx_title.ltx_title_document, h1.ltx_title, .ltx_title',
      );
      // 在副本上去掉 pubnotes 取纯标题；原节点保留，内容脚本会把 pubnotes 转成脚注
      const titleEl = titleSource ? titleSource.cloneNode(true) : null;
      if (titleEl) {
        titleEl.querySelectorAll('.ltx_pubnotes, .ltx_note').forEach((note) => note.remove());
        titleEl.querySelectorAll('br, .ltx_break').forEach((br) => {
          br.replaceWith(document.createTextNode(' '));
        });
        title = titleEl.textContent.replace(/\s+/g, ' ').trim();
      }

      // 提取摘要（完整提取所有段落）
      let excerpt = '';
      const abstractEl = document.querySelector('.ltx_abstract');
      if (abstractEl) {
        // 提取所有段落，而非仅第一个
        const abstractParagraphs = abstractEl.querySelectorAll('.ltx_p, p');
        if (abstractParagraphs.length > 0) {
          const fullAbstract = Array.from(abstractParagraphs)
            .map((p) => p.textContent.replace(/\s+/g, ' ').trim())
            .filter(text => text.length > 0)
            .join(' ');
          // 限制在合理长度用于预览（但不会丢失主内容中的完整摘要）
          excerpt = fullAbstract.substring(0, 500);
        }
      }

      // 获取主内容容器
      let mainContent =
        document.querySelector('article.ltx_document') ||
        document.querySelector('.ltx_page_main') ||
        document.querySelector('main') ||
        document.body;

      if (!mainContent) {
        throw new Error('Cannot find main content in HTML paper');
      }

      // AF3-01：linkedom（htmlparser2）遇到 LaTeXML 不规范的 `</li></li>` 会提前把 article
      // 及其祖先都闭合，后半篇正文被挂到 article 外面。把逃逸出去的正文按文档顺序收回来。
      if (mainContent.matches && mainContent.matches('article.ltx_document')) {
        rescueEscapedContent(mainContent);
      }

      // 移除不需要的元素
      const selectorsToRemove = [
        '.ltx_page_header',
        '.ltx_page_footer',
        '.ltx_page_logo',
        '.ltx_sidebar',
        '.ltx_TOC',
        'nav',
        '.ar5iv-footer',
        'script',
        'style',
        'noscript',
        '.ltx_role_navigation',
        '[role="navigation"]',
        '.ltx_page_navbar',
      ];
      selectorsToRemove.forEach((selector) => {
        mainContent.querySelectorAll(selector).forEach((el) => el.remove());
      });

      const content = mainContent.innerHTML;
      logger.debug('ar5iv content extracted:', {
        title,
        length: content.length,
      });

      return { title, content, excerpt, integritySource };
    } catch (error) {
      logger.error('HTML cleaning failed:', error);
      throw error;
    }
  }

  async toMarkdown(html, tabId, assetPageUrl) {
    try {
      const markdown = await this._convertToMarkdownInContentScript(
        html,
        tabId,
        assetPageUrl,
      );
      logger.debug(`Converted to Markdown: ${markdown.length} bytes`);
      return markdown;
    } catch (error) {
      logger.error('Markdown conversion failed:', error);
      throw error;
    }
  }

  async convert(arxivId, tabId, options = {}) {
    logger.info(`Starting HTML conversion for ${arxivId}`);

    const includeMetadata = options.includeMetadata !== false;
    const paperInfo = options.paperInfo || {};
    let conversionError = null; // 拿到了 HTML 但转换出错：不是「没有 HTML」
    let busyError = null;

    let networkFailures = 0;
    let networkError = null;
    let emptyError = null; // AR-02：任一来源是“有页面没正文”，最终按空内容处理
    for (const source of HTML_PAPER_SOURCES) {
      const paper = await loadHtmlPaper(source, arxivId, undefined, (error) => {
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
        const cleaned = this.cleanHtml(paper.html);
        const markdown = await this.toMarkdown(cleaned.content, tabId, paper.finalUrl);
        // AR-02：共用写前检查。这个来源转出来没有正文 → 试下一个来源，最后都没有就报「没有正文」
        assertSavableMarkdown(markdown, { provider: paper.source });
        const integrity = assessIntegrity(cleaned.integritySource, measureMarkdown(markdown));
        if (!integrity.complete) {
          logger.warn(`HTML export may be incomplete for ${arxivId}:`, integrity);
        }
        const baseMarkdown = includeMetadata
          ? this._addMetadata(markdown, {
            title: cleaned.title,
            arxivId: arxivId,
            source: paper.source,
            authors: paperInfo.authors,
            year: paperInfo.year,
            url: paperInfo.url,
            categories: paperInfo.categories,
          }, options.exportOptions)
          : markdown;

        const markdownWithMeta = options.exportOptions?.appendBibtex
          ? `${baseMarkdown.trimEnd()}\n\n## BibTeX\n\n\`\`\`bibtex\n${buildArxivBibtex({
            arxivId,
            title: cleaned.title || paperInfo.title,
            authors: paperInfo.authors,
            year: paperInfo.year,
          }).trim()}\n\`\`\`\n`
          : baseMarkdown;

        logger.info(`HTML conversion successful for ${arxivId} via ${paper.source}`);

        return {
          markdown: markdownWithMeta,
          title: cleaned.title || `arXiv ${arxivId}`,
          excerpt: cleaned.excerpt,
          integrity,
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

  /**
   * 对 YAML 字符串值做安全转义
   * 如果值包含 YAML 特殊字符，用双引号包裹并转义内部双引号和反斜杠
   * @private
   */
  _escapeYamlString(str) {
    return escapeYamlString(str);
  }

  /**
   * 添加 YAML frontmatter 元数据
   * @private
   */
  _addMetadata(markdown, metadata, exportOptions = {}) {
    const fm = buildFrontMatter(metadata, exportOptions || {});
    return `${fm}${markdown}`;
  }
}

// 导出单例

const PAGE_CHROME_SELECTOR = [
  'footer', 'header', 'nav', 'script', 'style', 'noscript',
  '[class*="ltx_page_"]', '.ltx_TOC', '.ltx_rdf', '.ar5iv-footer', '.arxiv-html-footer',
  '.ds-site-footer', '#fixed-buttons-container', '[role="navigation"]',
].join(', ');

function isEscapedPaperNode(node) {
  if (!node || node.nodeType !== 1) return false;
  if (node.matches(PAGE_CHROME_SELECTOR)) return false;
  const cls = typeof node.className === 'string' ? node.className : '';
  // 审查 P2-1：只收 LaTeXML 节点（ltx_ 类），不再按标签名放行 body 级的 ul/section
  return /(^|\s)ltx_/.test(cls);
}

// 审查 P2-1：向上找祖先到页面主容器为止，不再走到 body/html
const PAGE_ROOT_SELECTOR = '.ltx_page_main, .ltx_page_content';

/**
 * AF3-01：把解析器提前闭合 article 后落在其祖先后面的正文节点，按文档顺序移回 article 末尾。
 * 只收 LaTeXML 正文节点（ltx_ 类），页面页脚、导航等不动；祖先只走到最外层的 .ltx_page_main/.ltx_page_content。
 * 返回收回的节点数。
 */
export function rescueEscapedContent(article) {
  let moved = 0;
  // 审查 P2-1：只走到最外层的 .ltx_page_main/.ltx_page_content（含其后的兄弟节点：
  // 实测 </li></li> 会把 article 及这两层一起提前闭合，正文落在它们后面），不再往上；
  // 没有这两层时不越过 body。
  let root = null;
  for (let a = article.parentElement; a; a = a.parentElement) if (a.matches(PAGE_ROOT_SELECTOR)) root = a;
  for (let anc = article; anc && anc.parentElement && anc.tagName !== 'BODY'; anc = anc.parentElement) {
    let sib = anc.nextSibling;
    while (sib) {
      const next = sib.nextSibling;
      if (isEscapedPaperNode(sib)) {
        article.appendChild(sib);
        moved += 1;
      }
      sib = next;
    }
    if (anc === root) break;
  }
  return moved;
}

export default new Ar5ivConverter();
