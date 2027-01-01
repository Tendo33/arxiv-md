/**
 * 论文 HTML → 带元数据的 Markdown。不碰 chrome.* 和网络：扩展后台与 to-md-mcp 网关跑的是同一份代码
 * （网关侧由 to-md-mcp/scripts/build-cores.js 打包），所以两边产出一致。
 */
import { parseHTML } from 'linkedom';
import logger from '../../utils/logger.js';
import { convertAr5ivDocument } from '../markdown/markdown-convert.js';
import { buildArxivBibtex } from '../bibtex.js';
import { assertSavableMarkdown } from '@pdf-core/output/pre-save';
import { buildFrontMatter } from '../export-options.js';
import { markWithdrawn } from '../withdrawn.js';
import { assessIntegrity, measureMarkdown, measureSource } from './integrity.js';

/** 去掉页面外壳，取出标题、摘要预览和正文 HTML */
export function cleanHtml(html) {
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

/** 作者节点里混着脚注和角标：没有外部元数据时从页面取，只要人名 */
function authorsFromHtml(html) {
  const { document } = parseHTML(html);
  return Array.from(document.querySelectorAll('.ltx_authors .ltx_personname')).map((el) => {
    el.querySelectorAll('.ltx_note, sup, .ltx_contact, .ltx_author_notes').forEach((x) => x.remove());
    return el.textContent.replace(/\s+/g, ' ').trim();
  }).filter((name) => name && name.length < 80);
}

function htmlToMarkdown(content, assetPageUrl) {
  const { document } = parseHTML(`<!doctype html><html><body>${content}</body></html>`);
  return convertAr5ivDocument(document, { assetPageUrl });
}

/**
 * @param {{ html: string, arxivId: string, source: string, pageUrl: string,
 *   paperInfo?: { title?: string, authors?: string[]|string, year?: string|number, url?: string, categories?: string[], withdrawn?: { reason: string } },
 *   includeMetadata?: boolean, exportOptions?: object }} input
 * @returns {{ markdown: string, title: string, excerpt: string, integrity: object, authors: string[]|string }}
 */
export function convertPaperHtml({ html, arxivId, source, pageUrl, paperInfo = {}, includeMetadata = true, exportOptions = {} }) {
  const cleaned = cleanHtml(html);
  const body = htmlToMarkdown(cleaned.content, pageUrl);
  // AR-02：共用写前检查。转出来没有正文就抛 EMPTY_RESULT，由调用方换下一个来源
  assertSavableMarkdown(body, { provider: source });
  const integrity = assessIntegrity(cleaned.integritySource, measureMarkdown(body));
  const title = cleaned.title || paperInfo.title || '';
  const authors = paperInfo.authors?.length ? paperInfo.authors : authorsFromHtml(html);
  const parts = [markWithdrawn(body, paperInfo.withdrawn, arxivId)];
  if (includeMetadata) {
    parts[0] = `${buildFrontMatter({
      title,
      arxivId,
      source,
      authors,
      year: paperInfo.year,
      url: paperInfo.url || `https://arxiv.org/abs/${arxivId}`,
      categories: paperInfo.categories,
      withdrawn: paperInfo.withdrawn,
    }, exportOptions || {})}${parts[0]}`;
  }
  if (exportOptions?.appendBibtex) {
    parts[0] = parts[0].trimEnd();
    parts.push(`## BibTeX\n\n\`\`\`bibtex\n${buildArxivBibtex({ arxivId, title, authors, year: paperInfo.year }).trim()}\n\`\`\`\n`);
  }
  return { markdown: parts.join('\n\n'), title: title || `arXiv ${arxivId}`, excerpt: cleaned.excerpt, integrity, authors };
}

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
