/**
 * Local MCP WebSocket Bridge (Extension Side)
 *
 * Opt-in only (disabled by default). Connects strictly to ws://127.0.0.1:<port>
 * with a user-controlled pairing token so local AI agents (via to-md-mcp or mcp/bin.js) can
 * ask the browser extension to read or export arXiv papers.
 * Requires zero additional browser permissions.
 *
 * Connection lifecycle (pairing, reconnect, heartbeat, Vault saves) lives in the shared
 * mcp-connection.js; this file only maps bridge requests onto this extension's exporters.
 */

import { createMcpConnection, sleep } from '../utils/mcp-connection.js';
import { buildFrontMatter, renderFilename } from '../core/export-options.js';
import { buildArxivBibtex } from '../content/bibtex.js';

const ARXIV_URL_ID_RE = /(?:arxiv\.org\/(?:abs|pdf|html)\/|ar5iv(?:\.labs\.arxiv)?\.org\/html\/|export\.arxiv\.org\/abs\/)((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)/i;
const BARE_ARXIV_ID_RE = /^(?:arXiv:)?((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)$/i;

/**
 * Extract an arXiv paper ID from a URL or bare paper ID (e.g. "2301.07041" or "https://arxiv.org/abs/2301.07041v2").
 * @param {string} input
 * @returns {string|null}
 */
export function extractPaperIdFromInput(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/\.pdf(?:[?#].*)?$/i, '');
  const urlMatch = cleaned.match(ARXIV_URL_ID_RE);
  if (urlMatch) return urlMatch[1];
  const bareMatch = cleaned.match(BARE_ARXIV_ID_RE);
  if (bareMatch) return bareMatch[1];
  return null;
}

/**
 * Classify an arXiv page URL.
 * @param {string} url
 * @returns {{ supported: boolean, pageType: 'abs'|'pdf'|'html'|null, arxivId: string|null }}
 */
export function detectArxivTab(url) {
  const u = String(url || '');
  const arxivId = extractPaperIdFromInput(u);
  if (!arxivId) return { supported: false, pageType: null, arxivId: null };
  if (/^https?:\/\/arxiv\.org\/abs\//i.test(u)) return { supported: true, pageType: 'abs', arxivId };
  if (/^https?:\/\/arxiv\.org\/pdf\//i.test(u)) return { supported: true, pageType: 'pdf', arxivId };
  if (/^https?:\/\/(?:arxiv\.org|ar5iv(?:\.labs\.arxiv)?\.org)\/html\//i.test(u)) {
    return { supported: true, pageType: 'html', arxivId };
  }
  return { supported: false, pageType: null, arxivId: null };
}

/**
 * Build a fallback Markdown document from metadata + abstract when a paper has no HTML version.
 * @param {object} meta
 * @param {object} [exportOptions]
 * @returns {{ filename: string, content: string, title: string, authors: string[], arxivId: string, year: string, url: string, source: string, partial: object }}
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
    }, exportOptions)
    : '';
  const authorLine = authors.length ? `**Authors:** ${authors.join(', ')}\n\n` : '';
  const linkLine = url ? `**arXiv:** [${arxivId}](${url}) · [PDF](https://arxiv.org/pdf/${arxivId}.pdf)\n\n` : '';
  const abstractBody = meta.abstract ? `## Abstract\n\n${meta.abstract}\n` : '';
  const baseContent = `${fm}# ${title}\n\n${authorLine}${linkLine}${abstractBody}`;
  const content = exportOptions.appendBibtex
    ? `${baseContent.trimEnd()}\n\n## BibTeX\n\n\`\`\`bibtex\n${buildArxivBibtex({ arxivId, title, authors, year }).trim()}\n\`\`\`\n`
    : baseContent;
  const filename = exportOptions.filenameTemplate
    ? renderFilename(exportOptions.filenameTemplate, { title, id: arxivId, authors, year }, 'md')
    : renderFilename('{title}', { title, id: arxivId, authors, year }, 'md');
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

/**
 * Create the extension-side MCP bridge controller.
 * All external APIs are injectable for deterministic Node/Jest testing.
 */
export function createMcpBridge({
  logger = console,
  tabs = globalThis.chrome?.tabs,
  storage = globalThis.chrome?.storage,
  runtime = globalThis.chrome?.runtime,
  openAndWaitFn,
  exportPaperFn,
  WebSocketImpl = globalThis.WebSocket,
  heartbeatMs,
} = {}) {
  async function sendToTabWithRetry(tabId, message, attempts = 6, delayMs = 400) {
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await tabs.sendMessage(tabId, message);
        if (res && (res.ok || res.success)) return res;
        return res;
      } catch (err) {
        lastErr = err;
        if (i < attempts - 1) await sleep(delayMs);
      }
    }
    throw lastErr || new Error('Could not reach content script');
  }

  async function exportViaTab(tabId, arxivId, url, options = {}) {
    if (typeof exportPaperFn === 'function') {
      return exportPaperFn({ arxivId, url, tabId, options });
    }
    const res = await sendToTabWithRetry(tabId, {
      type: 'TRIGGER_CONVERSION',
      mode: 'copy',
      reply: true,
      exportOptions: options,
    });
    if (!res || !res.ok || !res.markdown) {
      const err = new Error(res?.error || 'Export failed');
      err.reason = res?.reason || 'export_failed';
      throw err;
    }
    return {
      filename: res.filename || renderFilename(options.filenameTemplate || '{title}', { id: arxivId, title: res.title || arxivId }, 'md'),
      title: res.title || `arXiv:${arxivId}`,
      authors: res.authors || [],
      year: res.year || '',
      arxivId,
      url,
      source: res.source || 'arxiv-html',
      content: res.markdown,
      incomplete: Boolean(res.incomplete),
      integrity: res.integrity || null,
    };
  }

  async function handleRpc(method, params = {}) {
    if (method === 'get_active_tab_info') {
      const [tab] = await tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab || !tab.url) return { supported: false, url: '', title: '', pageType: null, arxivId: null };
      const detected = detectArxivTab(tab.url);
      return {
        supported: detected.supported,
        url: tab.url,
        pageType: detected.pageType,
        arxivId: detected.arxivId,
        title: (tab.title || '').replace(/^\[\d{4}\.\d{4,5}(?:v\d+)?\]\s*/, '').trim(),
      };
    }

    if (method === 'export_active_tab') {
      const [tab] = await tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab || tab.id == null || !tab.url) {
        const err = new Error('No active browser tab found');
        err.reason = 'no_tab';
        throw err;
      }
      const detected = detectArxivTab(tab.url);
      if (!detected.supported || !detected.arxivId) {
        const err = new Error(`Active tab is not a supported arXiv page: ${tab.url}`);
        err.reason = 'unsupported';
        throw err;
      }
      return exportViaTab(tab.id, detected.arxivId, tab.url, params.options || {});
    }

    if (method === 'export_paper') {
      const input = params.paper || params.url || params.arxivId || params.id || '';
      const arxivId = extractPaperIdFromInput(input);
      if (!arxivId) {
        const err = new Error(`Unsupported arXiv paper URL or ID: ${input}`);
        err.reason = 'unsupported';
        throw err;
      }
      const absUrl = `https://arxiv.org/abs/${arxivId}`;

      // If exportPaperFn handles its own tab discovery/creation, let it run directly
      if (typeof exportPaperFn === 'function') {
        return exportPaperFn({ arxivId, url: absUrl, options: params.options || {} });
      }

      if (!openAndWaitFn) {
        throw new Error('openAndWaitFn is not configured');
      }

      let createdTabId = null;
      let targetTabId;
      try {
        let existingTabs = [];
        if (typeof tabs.query === 'function') {
          try {
            existingTabs = await tabs.query({ url: `https://arxiv.org/*/${arxivId}*` }) || [];
          } catch {
            existingTabs = [];
          }
        }
        if (existingTabs && existingTabs.length > 0 && existingTabs[0].id != null) {
          targetTabId = existingTabs[0].id;
        } else {
          const opened = await openAndWaitFn({ url: absUrl, active: false });
          if (opened?.timedOut) {
            if (opened.id != null && typeof tabs.remove === 'function') {
              Promise.resolve(tabs.remove(opened.id)).catch(() => {});
            }
            const err = new Error('Timed out loading arXiv page');
            err.reason = 'timeout';
            throw err;
          }
          createdTabId = opened.id;
          targetTabId = opened.id;
          await sleep(400);
        }
        return await exportViaTab(targetTabId, arxivId, absUrl, params.options || {});
      } finally {
        if (createdTabId != null && typeof tabs.remove === 'function') {
          try { await tabs.remove(createdTabId); } catch { /* tab may already be closed */ }
        }
      }
    }

    const err = new Error(`Unknown bridge method: ${method}`);
    err.reason = 'unknown_method';
    throw err;
  }

  const connection = createMcpConnection({
    handleRpc,
    logger,
    storage,
    runtime,
    WebSocketImpl,
    heartbeatMs,
  });

  return {
    ...connection,
    handleRpc,
  };
}
