// 论文 HTML 只下载一次：判断有没有 HTML 版时下好的，导出和提问接着用
import { createPaperFetch, KEEP_MS, MOST } from '../src/core/paper-cache';
import { loadHtmlPaper, HTML_PAPER_SOURCES } from '../src/core/html-paper';

const [ARXIV] = HTML_PAPER_SOURCES;
const at = (id) => `${ARXIV.base}/${id}`;
const PAGE = (id = '2401.00001v2') => `<html><div id="watermark-tr">arXiv:${id} [cs.CL]</div><article class="ltx_document"><p>正文</p></article></html>`;

/** Cache API 的替身：按放入的先后排 */
function memoryCache() {
  const kept = new Map();
  const key = (x) => x.url || x;
  return {
    kept,
    match: async (x) => kept.get(key(x))?.clone(),
    put: async (x, response) => { kept.set(key(x), response); },
    delete: async (x) => kept.delete(key(x)),
    keys: async () => [...kept.keys()].map((url) => ({ url })),
  };
}
function setup({ body = PAGE(), status = 200, cache = memoryCache(), clock = { now: 1e12 }, finalUrl } = {}) {
  const net = jest.fn(async (url) => { const r = new Response(body, { status, headers: { 'content-type': 'text/html' } }); Object.defineProperty(r, 'url', { value: finalUrl || url }); return r; });
  const make = () => createPaperFetch({ fetchImpl: net, store: async () => cache, now: () => clock.now });
  return { net, cache, clock, make, paperFetch: make() };
}

test('同时要和先后要都只下载一次；后台重启后也还在', async () => {
  const { net, paperFetch, make } = setup();
  const [a, b] = await Promise.all([paperFetch(at('2401.00001')), paperFetch(at('2401.00001'))]);
  expect(await a.text()).toBe(await b.text());
  const later = await make()(at('2401.00001'));
  expect(await later.text()).toBe(PAGE());
  expect(later.url).toBe(at('2401.00001'));
  expect(later.headers.get('content-type')).toBe('text/html');
  expect(net).toHaveBeenCalledTimes(1);
});

test('跳回摘要页的不会因为存过就变成有 HTML 版', async () => {
  const { paperFetch } = setup({ finalUrl: 'https://arxiv.org/abs/2401.00001' });
  for (let i = 0; i < 2; i += 1) expect(await loadHtmlPaper(ARXIV, '2401.00001', paperFetch)).toBe(null);
});

test('没有、限流、断网都不存，下次重新问；一起等的那次失败了，自己再试一遍', async () => {
  const missing = setup({ status: 404 });
  await missing.paperFetch(at('1'));
  expect((await missing.paperFetch(at('1'))).status).toBe(404);
  expect(missing.net).toHaveBeenCalledTimes(2);
  let n = 0;
  const flaky = createPaperFetch({ store: async () => null, fetchImpl: async () => { n += 1; if (n === 1) throw new TypeError('Failed to fetch'); return new Response('ok'); } });
  const first = flaky(at('2'));
  const second = flaky(at('2'));
  await expect(first).rejects.toThrow('Failed to fetch');
  expect(await (await second).text()).toBe('ok');
});

test('过两小时重新下载；只留最近的几篇', async () => {
  const { net, paperFetch, cache, clock } = setup();
  await paperFetch(at('old'));
  clock.now += KEEP_MS;
  await paperFetch(at('old'));
  expect(net).toHaveBeenCalledTimes(2);
  for (let i = 0; i < MOST; i += 1) await paperFetch(at(`p${i}`));
  expect(cache.kept.size).toBe(MOST);
  expect(cache.kept.has(at('old'))).toBe(false);
  clock.now += KEEP_MS;
  await paperFetch(at('new'));
  expect([...cache.kept.keys()]).toEqual([at('new')]); // 过期的顺手清掉
});

test('阅读页交来的原文直接用；带版本号的编号认得出是同一份，别的版本不冒用', async () => {
  const { net, paperFetch } = setup({ body: 'downloaded' });
  await paperFetch.give(at('2401.00001'), { finalUrl: at('2401.00001'), html: PAGE() });
  expect(await (await paperFetch(at('2401.00001v2'))).text()).toBe(PAGE());
  expect(net).not.toHaveBeenCalled();
  expect(await (await paperFetch(at('2401.00001v1'))).text()).toBe('downloaded');
  await paperFetch.give(at('2401.00002'), { finalUrl: at('2401.00002'), html: PAGE('2401.00002v12') });
  expect(await (await paperFetch(at('2401.00002v1'))).text()).toBe('downloaded');
});

test('存不了时照常下载；别的地址原样放行', async () => {
  const { net } = setup();
  const paperFetch = createPaperFetch({ fetchImpl: net, store: async () => { throw new Error('quota'); } });
  expect(await (await paperFetch(at('1'))).text()).toBe(PAGE());
  const init = { method: 'GET' };
  await paperFetch('https://export.arxiv.org/api/query', init);
  expect(net).toHaveBeenLastCalledWith('https://export.arxiv.org/api/query', init);
});
