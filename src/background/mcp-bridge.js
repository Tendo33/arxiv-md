/**
 * Local MCP WebSocket Bridge (Extension Side)
 *
 * Opt-in only (disabled by default). Connects strictly to ws://127.0.0.1:<port>
 * with a user-controlled pairing token so local AI agents (via to-md-mcp) can
 * ask the browser extension to read or export arXiv papers.
 * Requires zero additional browser permissions.
 *
 * Connection lifecycle (pairing, reconnect, heartbeat, Vault saves) lives in the shared
 * mcp-connection.js; this file only maps bridge requests onto this extension's exporters.
 */

import { createMcpConnection } from '../utils/mcp-connection.js';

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
 * Create the extension-side MCP bridge controller.
 * All external APIs are injectable for deterministic Node/Jest testing.
 */
export function createMcpBridge({
  logger = console,
  tabs = globalThis.chrome?.tabs,
  storage = globalThis.chrome?.storage,
  runtime = globalThis.chrome?.runtime,
  exportPaperFn,
  WebSocketImpl = globalThis.WebSocket,
  heartbeatMs,
} = {}) {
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
      return exportPaperFn({ arxivId: detected.arxivId, options: params.options || {} });
    }

    if (method === 'export_paper') {
      const input = params.paper || params.url || params.arxivId || params.id || '';
      const arxivId = extractPaperIdFromInput(input);
      if (!arxivId) {
        const err = new Error(`Unsupported arXiv paper URL or ID: ${input}`);
        err.reason = 'unsupported';
        throw err;
      }
      return exportPaperFn({ arxivId, options: params.options || {} });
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
