/**
 * 论文 HTML 只下载一次：摘要页判断有没有 HTML 版时已经下完整篇，导出、复制、换个问题再问都接着用那一份。
 * 正在下载的，后来的人一起等；下好的存在浏览器的 Cache 里，后台被停掉也还在。存不了时就照常下载。
 */
import { API } from '@config/constants';
import logger from '@utils/logger';
import { fetchWithTimeout } from '@utils/fetch-timeout';

export const CACHE_NAME = 'papers';
export const KEEP_MS = 2 * 60 * 60 * 1000;
export const MOST = 12; // 一篇约 0.3–2 MB
const FINAL_URL = 'x-final-url';
const SAVED_AT = 'x-saved-at';
const PREFIXES = [`${API.ARXIV_HTML_BASE}/`, `${API.AR5IV_BASE}/`];

const isPaper = (url, init) => PREFIXES.some((prefix) => url.startsWith(prefix)) && (init.method || 'GET') === 'GET';

/** 和 Response 用法一样的只读结果，能给几个人各读一遍，也记得住跳转后的地址 */
const reply = ({ status, url, type, body }) => ({
  ok: status >= 200 && status < 300, status, url, headers: new Headers(type ? { 'content-type': type } : {}), text: async () => body,
});

export function createPaperFetch({ fetchImpl = (...args) => fetch(...args), store = () => globalThis.caches?.open(CACHE_NAME), now = Date.now } = {}) {
  const loading = new Map();
  const open = async () => { try { return await store() || null; } catch { return null; } };
  const isOld = (response) => !(now() - Number(response.headers.get(SAVED_AT)) < KEEP_MS);

  async function recall(url) {
    try {
      const cache = await open();
      const hit = await cache?.match(url);
      if (!hit) return null;
      if (isOld(hit)) { await cache.delete(url); return null; }
      return { status: 200, url: hit.headers.get(FINAL_URL), type: hit.headers.get('content-type'), body: await hit.text() };
    } catch (error) {
      logger.debug('Paper cache not readable:', error);
      return null;
    }
  }

  async function keep(url, paper) {
    try {
      const cache = await open();
      if (!cache) return;
      await cache.delete(url); // 重新放到最后，下面从最早的删起
      await cache.put(url, new Response(paper.body, { headers: { 'content-type': paper.type || 'text/html', [FINAL_URL]: paper.url, [SAVED_AT]: String(now()) } }));
      const all = await cache.keys();
      const old = await Promise.all(all.map(async (request) => { const hit = await cache.match(request); return !hit || isOld(hit); }));
      await Promise.all(all.filter((_, i) => old[i] || i < all.length - MOST).map((request) => cache.delete(request)));
    } catch (error) {
      logger.debug('Paper not kept:', error); // 空间不够之类：下次重新下载
    }
  }

  /** 阅读页和 PDF 页的编号没有版本号，查过元数据后变成 v2 这样的：页面上印着同一个版本，就是同一份 */
  async function sameVersion(url) {
    const [, bare, version] = /^(.+?)(v\d+)$/.exec(url) || [];
    if (!bare) return null;
    const paper = await (loading.get(bare)?.catch(() => null) ?? recall(bare));
    const printed = `arXiv:${bare.slice(`${API.ARXIV_HTML_BASE}/`.length)}${version}`;
    const at = paper?.status === 200 ? paper.body.indexOf(printed) : -1;
    return at >= 0 && !/\d/.test(paper.body[at + printed.length] || '') ? paper : null;
  }

  async function load(url) {
    const known = await recall(url) || await sameVersion(url);
    if (known) return known;
    const response = await fetchWithTimeout(url, { method: 'GET', redirect: 'follow' }, { fetchImpl });
    const paper = { status: response.status, url: response.url || url, type: response.headers?.get?.('content-type') || '', body: await response.text() };
    if (response.ok) await keep(url, paper);
    return paper;
  }

  /** 用法同 fetch；不是论文 HTML 的地址原样放行 */
  async function paperFetch(url, init = {}) {
    if (!isPaper(String(url), init)) return fetchImpl(url, init);
    const under = loading.get(url);
    if (under) {
      const paper = await under.catch(() => null);
      if (paper) return reply(paper); // 那一次没下成，不算在这次头上：自己再下一遍
    }
    if (!loading.has(url)) {
      const work = load(url).finally(() => loading.delete(url));
      loading.set(url, work);
    }
    return reply(await loading.get(url));
  }

  /** 阅读页交来的原文：浏览器刚下过，不必再下 */
  paperFetch.give = (url, { finalUrl, html }) => keep(url, { status: 200, url: finalUrl, type: 'text/html', body: html });
  return paperFetch;
}

export const paperFetch = createPaperFetch();
