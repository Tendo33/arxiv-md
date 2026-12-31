/** 批量导出队列：单篇失败不影响后面，断网和存不进去会停下来，后台重启能接着做 */
import { BATCH_KEY, BatchStop, createBatchQueue, throttledFetch } from '@background/batch-queue';
import { findArxivIds } from '@core/arxiv-ids';

function setup(outcomes = {}) {
  const store = {};
  const area = { get: async (k) => ({ [k]: structuredClone(store[k]) }), set: async (o) => { Object.assign(store, structuredClone(o)); } };
  const calls = [];
  const exportOne = jest.fn(async (id, target) => {
    calls.push(id);
    const plan = [].concat(outcomes[id] ?? []);
    const outcome = plan.length > 1 ? (outcomes[id] = plan.slice(1), plan[0]) : plan[0];
    if (outcome instanceof Error) throw outcome;
    if (typeof outcome === 'function') await outcome();
    return { title: `T${id}`, path: `${target}/${id}.md` };
  });
  const make = () => createBatchQueue({ area, exportOne, sleep: async () => {} });
  const state = () => store[BATCH_KEY];
  return { queue: make(), make, store, calls, exportOne, outcomes, state, states: () => state().items.map((x) => x.state) };
}
const papers = (...ids) => ids.map((id) => ({ id }));
const failure = (code) => Object.assign(new Error(code), { code });

test('one paper failing does not affect the others, and only failed ones are retried', async () => {
  const s = setup({ b: failure('CONVERSION_FAILED') });
  await s.queue.add(papers('a', 'b', 'c'), 'folder');
  await s.queue.idle();
  expect(s.states()).toEqual(['done', 'failed', 'done']);
  expect(s.state().items[1].code).toBe('CONVERSION_FAILED');
  expect(s.state().items[2]).toMatchObject({ title: 'Tc', path: 'folder/c.md' });
  expect(s.state().status).toBe('idle');
  delete s.outcomes.b;
  await s.queue.retryFailed();
  await s.queue.idle();
  expect(s.calls).toEqual(['a', 'b', 'c', 'b']);
  expect(s.states()).toEqual(['done', 'done', 'done']);
});

test('retrying leaves out papers that no retry can help', async () => {
  const s = setup({ a: failure('pdf_no_text'), b: failure('pdf_not_pdf'), c: failure('NO_HTML') });
  await s.queue.add(papers('a', 'b', 'c'), 'folder');
  await s.queue.idle();
  delete s.outcomes.b;
  await s.queue.retryFailed();
  await s.queue.idle();
  expect(s.calls).toEqual(['a', 'b', 'c', 'b']);
  expect(s.states()).toEqual(['failed', 'done', 'failed']);
});

test.each([['NETWORK_OFFLINE', ''], ['folder_locked', 'My Notes']])('%s pauses the batch instead of failing every paper', async (code, folder) => {
  const s = setup({ b: new BatchStop(code, folder) });
  await s.queue.add(papers('a', 'b', 'c'), 'folder');
  await s.queue.idle();
  expect(s.states()).toEqual(['done', 'waiting', 'waiting']);
  expect(s.state()).toMatchObject({ status: 'paused', reason: code, folder });
  delete s.outcomes.b;
  await s.queue.start();
  await s.queue.idle();
  expect(s.states()).toEqual(['done', 'done', 'done']);
});

test('a busy source is retried once; two busy papers in a row pause the batch', async () => {
  const s = setup({ a: [failure('SOURCE_BUSY'), 'ok'], b: failure('SOURCE_BUSY'), c: failure('SOURCE_BUSY') });
  await s.queue.add(papers('a', 'b', 'c', 'd'), 'download');
  await s.queue.idle();
  expect(s.calls).toEqual(['a', 'a', 'b', 'b', 'c', 'c']);
  expect(s.states()).toEqual(['done', 'failed', 'waiting', 'waiting']);
  expect(s.state()).toMatchObject({ status: 'paused', reason: 'SOURCE_BUSY' });
});

test('pausing lets the current paper finish', async () => {
  const s = setup();
  s.outcomes.a = () => s.queue.pause();
  await s.queue.add(papers('a', 'b'), 'download');
  await s.queue.idle();
  expect(s.states()).toEqual(['done', 'waiting']);
  expect(s.state().status).toBe('paused');
});

test('a restarted background redoes the interrupted paper and goes on', async () => {
  const s = setup();
  s.store[BATCH_KEY] = { status: 'running', target: 'folder', items: [{ id: 'a', state: 'done' }, { id: 'b', state: 'running' }, { id: 'c', state: 'waiting' }] };
  const queue = s.make();
  await queue.resume();
  await queue.idle();
  expect(s.calls).toEqual(['b', 'c']);
  expect(s.states()).toEqual(['done', 'done', 'done']);
});

test('requests are spaced out even when they are made at the same moment', async () => {
  let clock = 1000;
  const sent = [];
  const get = throttledFetch(async (url) => { sent.push([url, clock]); }, { gapMs: 3000, now: () => 1000, sleep: async (ms) => { clock = 1000 + ms; } });
  await get('a'); await get('b'); await get('c');
  expect(sent).toEqual([['a', 1000], ['b', 4000], ['c', 7000]]);
});

test('IDs are found in links, citations and lists, not in DOIs or page numbers', () => {
  const text = `1706.03762, arXiv:2106.09685v2
https://arxiv.org/pdf/hep-th/9711200.pdf
Vaswani et al. Attention is all you need. arXiv preprint arXiv:1706.03762, 2017.
https://doi.org/10.48550/arXiv.2412.19437
https://doi.org/10.1145/3292500.3330701
pp. 1234.56789
`;
  expect(findArxivIds(text)).toEqual({ ids: ['1706.03762', '2106.09685v2', 'hep-th/9711200', '2412.19437'], unknownLines: 2 });
});
