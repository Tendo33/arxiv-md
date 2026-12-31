// 后台向隐藏页要 PDF 文字：进度、取消、没人应答、同一篇不重读
import { createPdfReader } from '@background/pdf-reader';

function bus() {
  const peers = new Set();
  return class {
    constructor() { peers.add(this); }
    postMessage(data) { for (const peer of peers) if (peer !== this) queueMicrotask(() => peer.onmessage?.({ data })); }
    close() { peers.delete(this); }
  };
}
function open(answer, options) {
  const Channel = bus();
  const asked = [];
  const page = { canUseOffscreen: () => true, withDocument: jest.fn(async (work) => work()) };
  const peer = new Channel();
  peer.onmessage = ({ data }) => { asked.push(data); answer?.(data, (message) => peer.postMessage({ id: data.id, ...message })); };
  return { asked, page, reader: createPdfReader({ page, Channel, stayAwake: () => {}, ...options }) };
}
const URL1 = 'https://arxiv.org/pdf/1';

test('进度一路报上来，读过的同一篇不再读', async () => {
  const { reader, asked } = open((m, reply) => { reply({ type: 'bytes', done: 5, total: 10 }); reply({ type: 'page', done: 1, total: 2 }); reply({ id: 'other', type: 'done', result: 'wrong' }); reply({ type: 'done', result: { markdown: 'x' } }); });
  const seen = [];
  expect(await reader.read(URL1, { onProgress: (p) => seen.push(p) })).toEqual({ markdown: 'x' });
  expect(seen).toEqual([{ kind: 'bytes', done: 5, total: 10 }, { kind: 'page', done: 1, total: 2 }]);
  await reader.read(URL1);
  expect(asked).toHaveLength(1);
});

test('失败带着原因；失败的不留着', async () => {
  const { reader, asked } = open((m, reply) => reply({ type: 'failed', code: 'pdf_no_text' }));
  await expect(reader.read(URL1)).rejects.toMatchObject({ code: 'pdf_no_text' });
  await expect(reader.read(URL1)).rejects.toMatchObject({ code: 'pdf_no_text' });
  expect(asked).toHaveLength(2);
});

test('取消：马上放手，也告诉隐藏页停下', async () => {
  const { reader, asked } = open();
  const stop = new AbortController();
  const reading = reader.read(URL1, { signal: stop.signal });
  await new Promise((r) => { setImmediate(r); });
  stop.abort();
  await expect(reading).rejects.toMatchObject({ code: 'canceled' });
  await new Promise((r) => { setImmediate(r); });
  expect(asked.map((m) => m.type)).toEqual(['read', 'stop']);
  expect(asked[1].id).toBe(asked[0].id);
});

test('隐藏页一直没动静：不会永远等下去', async () => {
  const { reader } = open(null, { quietMs: 20 });
  await expect(reader.read(URL1)).rejects.toMatchObject({ code: 'pdf_timeout' });
});
