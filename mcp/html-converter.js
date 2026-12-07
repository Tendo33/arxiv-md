/**
 * Offline arXiv / ar5iv HTML -> Markdown converter for the MCP server.
 * Reuses the extension's exact LaTeXML/ar5iv preprocessing and Turndown rules via linkedom.
 */

import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '../src/content/markdown-convert.js';
import { buildFrontMatter, renderFilename } from '../src/core/export-options.js';
import { extractPaperIdFromInput } from '../src/background/mcp-bridge.js';

const CHROME_SELECTOR = [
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
].join(',');

/**
 * Convert raw arXiv / ar5iv HTML to clean Markdown offline.
 * @param {{
 *   html: string,
 *   url?: string,
 *   arxivId?: string,
 *   title?: string,
 *   authors?: string|string[],
 *   year?: string|number,
 *   includeMetadata?: boolean,
 *   frontMatterStyle?: 'standard'|'obsidian',
 *   customTags?: string,
 *   filenameTemplate?: string
 * }} params
 * @returns {{ filename: string, title: string, authors: string[], arxivId: string, year: string, url: string, content: string }}
 */
export function convertArxivHtml({
  html,
  url = '',
  arxivId = '',
  title = '',
  authors = [],
  year = '',
  includeMetadata = true,
  frontMatterStyle = 'standard',
  customTags = '',
  filenameTemplate = '',
} = {}) {
  const rawHtml = String(html || '');
  if (!rawHtml.trim()) {
    throw new Error('html is required');
  }

  const parsed = parseHTML(`<!doctype html><html><body>${rawHtml}</body></html>`);
  if (typeof globalThis.Node === 'undefined') {
    globalThis.Node = parsed.Node || { ELEMENT_NODE: 1, TEXT_NODE: 3, COMMENT_NODE: 8, DOCUMENT_NODE: 9 };
  }
  const { document } = parsed;

  // Extract title before cleanup
  let detectedTitle = String(title || '').trim();
  if (!detectedTitle) {
    const titleEl = document.querySelector('.ltx_title.ltx_title_document, h1.ltx_title, h1, title');
    if (titleEl) {
      const clone = titleEl.cloneNode(true);
      clone.querySelectorAll('.ltx_pubnotes, .ltx_note').forEach((n) => n.remove());
      clone.querySelectorAll('br, .ltx_break').forEach((br) => br.replaceWith(document.createTextNode(' ')));
      detectedTitle = clone.textContent.replace(/\s+/g, ' ').trim();
    }
  }

  // Extract authors if not supplied
  let detectedAuthors = Array.isArray(authors)
    ? authors.filter(Boolean)
    : (typeof authors === 'string' && authors.trim() ? authors.split(/[,;]/).map((s) => s.trim()).filter(Boolean) : []);
  if (detectedAuthors.length === 0) {
    detectedAuthors = Array.from(document.querySelectorAll('.ltx_personname'))
      .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  const mainContent = document.querySelector('article.ltx_document')
    || document.querySelector('.ltx_page_main')
    || document.querySelector('main')
    || document.body;

  mainContent.querySelectorAll(CHROME_SELECTOR).forEach((el) => {
    if (el.parentNode) el.remove();
  });

  // Move mainContent children into document.body via DocumentFragment: avoids second parseHTML()
  // while preserving exact parent scoping (e.g. lone <math> not gaining an extra wrapper DIV)
  if (mainContent !== document.body) {
    const frag = document.createDocumentFragment();
    while (mainContent.firstChild) {
      frag.appendChild(mainContent.firstChild);
    }
    document.body.textContent = '';
    document.body.appendChild(frag);
  }
  const bodyMarkdown = convertAr5ivDocument(document, {
    assetPageUrl: url || undefined,
  });

  const resolvedId = extractPaperIdFromInput(arxivId || url) || String(arxivId || '').trim();
  const resolvedUrl = url || (resolvedId ? `https://arxiv.org/abs/${resolvedId}` : '');
  const resolvedTitle = detectedTitle || (resolvedId ? `arXiv:${resolvedId}` : 'Untitled Paper');
  const resolvedYear = year ? String(year) : '';

  const fm = includeMetadata
    ? buildFrontMatter({
      title: resolvedTitle,
      arxivId: resolvedId,
      source: 'arxiv-html',
      authors: detectedAuthors,
      year: resolvedYear,
      url: resolvedUrl,
    }, { frontMatterStyle, customTags })
    : '';

  const content = `${fm}${bodyMarkdown}`;
  const filename = renderFilename(filenameTemplate || '{title}', {
    title: resolvedTitle,
    id: resolvedId,
    authors: detectedAuthors,
    year: resolvedYear,
  }, 'md');

  return {
    filename,
    title: resolvedTitle,
    authors: detectedAuthors,
    arxivId: resolvedId,
    year: resolvedYear,
    url: resolvedUrl,
    content,
  };
}
