// 批量导出页：队列快满时，挑选和粘贴都不能悄悄丢掉论文
import fs from 'fs';
import path from 'path';
import { parseHTML } from 'linkedom';
import { BATCH_KEY, MAX_BATCH } from '../src/config/constants';

const HTML = fs.readFileSync(path.join(__dirname, '../src/ui/batch/batch.html'), 'utf8').replace(/<script[^>]*><\/script>/g, '');
const settle = () => new Promise((resolve) => { setTimeout(resolve, 60); });
const entry = (n, html = true) => `<dt><a href="/abs/2612.${n}">arXiv:2612.${n}</a> [<a href="/pdf/2612.${n}">pdf</a>${html ? `, <a href="/html/2612.${n}">html</a>` : ''}]</dt><dd><div class="list-title">Title: Paper ${n}</div></dd>`;

async function open({ items = [], list = '', tabs = [], offscreen, downloads } = {}) {
  jest.resetModules();
  const { window, document } = parseHTML(HTML);
  // linkedom 的 :checked 只看属性
  Object.defineProperty(window.HTMLInputElement.prototype, 'checked', { configurable: true, get() { return this.hasAttribute('checked'); }, set(on) { this.toggleAttribute('checked', Boolean(on)); } });
  const sent = [];
  let onChanged;
  const read = async (keys) => ({ ...(typeof keys === 'object' && keys ? keys : {}), language: 'en', [BATCH_KEY]: { status: 'paused', items } });
  const area = { get: (keys, done) => (done ? read(keys).then(done) : read(keys)), set: async () => {} };
  const DOMParser = window.DOMParser;
  Object.assign(global, {
    window, document, DOMParser,
    location: { search: list ? '?from=https%3A%2F%2Farxiv.org%2Flist%2Fcs.CL%2Fnew' : '' },
    fetch: async () => ({ ok: true, text: async () => `<html><body><dl>${list}</dl></body></html>` }),
    chrome: {
      storage: { local: area, sync: area, onChanged: { addListener: (fn) => { onChanged = fn; } } },
      runtime: { sendMessage: async (message) => { sent.push(message); return {}; }, getURL: (x) => x, getManifest: () => ({ version: '0' }) },
      tabs: { query: async () => tabs, create: () => {} },
      offscreen,
      downloads,
    },
  });
  require('../src/ui/batch/batch.js');
  await settle();
  const $ = (id) => document.getElementById(id);
  const fire = (node, type) => node.dispatchEvent(new window.Event(type, { bubbles: true, cancelable: true }));
  return { $, fire, added: () => sent.filter((x) => x.op === 'add'), queue: (next) => onChanged({ [BATCH_KEY]: { newValue: { status: 'paused', items: next } } }, 'local') };
}
const waiting = (n, from = 50000) => Array.from({ length: n }, (_, i) => ({ id: `2612.${from + i}`, title: '', state: 'waiting' }));

afterAll(() => { for (const key of ['window', 'document', 'DOMParser', 'location', 'chrome']) delete global[key]; });

test('select all takes what the queue still has room for; more is refused with the reason', async () => {
  const page = await open({ items: waiting(MAX_BATCH - 2), list: [10001, 10002, 10003].map((n) => entry(n)).join('') });
  page.$('pickAll').checked = true;
  page.fire(page.$('pickAll'), 'change');
  const boxes = [...page.$('pickList').querySelectorAll('input')];
  expect(boxes.map((box) => box.checked)).toEqual([true, true, false]);
  expect(page.$('pickAdd').disabled).toBe(false);

  boxes[2].checked = true;
  page.fire(page.$('pickList'), 'change');
  expect(page.$('pickAdd').disabled).toBe(true);
  expect(page.$('pickAdd').textContent).toMatch(/room for 2/);

  page.queue(waiting(3, 10001));
  expect(boxes.every((box) => box.disabled && !box.checked)).toBe(true);
  page.queue([]);
  expect(boxes.some((box) => box.disabled)).toBe(false);
});

test('where PDFs can be read, a paper without HTML is one of the selected, and says where its text comes from', async () => {
  const page = await open({ offscreen: {}, list: entry(10001) + entry(10002, false), items: [
    { id: '2612.1', title: 'A', state: 'done', path: 'A.md', fromPdf: true },
    { id: '2612.2', title: 'B', state: 'failed', code: 'pdf_no_text' },
  ] });
  page.$('pickAll').checked = true;
  page.fire(page.$('pickAll'), 'change');
  expect([...page.$('pickList').querySelectorAll('input')].map((box) => box.checked)).toEqual([true, true]);
  expect(page.$('pickList').textContent).toContain('the text of its PDF is used');
  expect(document.body.textContent).toMatch(/A\.md\s*From the PDF; formulas and tables/);
  expect(document.body.textContent).toMatch(/seems to be a scan.*MinerU or PaddleOCR/);
});

test('failed papers: the button counts those worth retrying, the others come with somewhere to go', async () => {
  const failed = (id, code) => ({ id, title: '', state: 'failed', code });
  const page = await open();
  page.queue([{ id: '2612.1', title: 'A', state: 'done', path: 'A.md' }, failed('2612.2', 'SOURCE_BUSY'), failed('2612.3', 'pdf_no_text'), failed('2612.4', 'pdf_missing')]);
  expect([page.$('retry').textContent, page.$('hopeless').textContent.includes('2 of them')]).toEqual(['Retry 1', true]);
  expect([page.$('bar').style.width, page.$('barFailed').style.width]).toEqual(['25%', '75%']);
  const rows = [...page.$('list').children];
  expect(rows.map((li) => li.dataset.state)).toEqual(['failed', 'failed', 'failed', 'done']);
  expect(rows.map((li) => [...li.querySelectorAll('.ways a')].map((a) => a.getAttribute('href')))).toEqual([[], ['https://arxiv.org/pdf/2612.3', 'https://arxiv.org/abs/2612.3'], ['https://arxiv.org/abs/2612.4'], []]);
  page.queue([failed('2612.3', 'pdf_no_text')]);
  expect(page.$('retry').className).toContain('hidden');
});

test('a paper listed without HTML can be ticked, but select all leaves it out', async () => {
  const page = await open({ list: entry(10001) + entry(10002, false) });
  page.$('pickAll').checked = true;
  page.fire(page.$('pickAll'), 'change');
  const boxes = [...page.$('pickList').querySelectorAll('input')];
  expect(boxes.map((box) => [box.checked, box.disabled])).toEqual([[true, false], [false, false]]);
});

test('pasted IDs that do not fit stay in the box', async () => {
  const page = await open();
  page.$('ids').value = Array.from({ length: MAX_BATCH + 2 }, (_, i) => `2401.${10001 + i}`).join('\n');
  page.fire(page.$('ids'), 'input');
  expect(page.$('add').textContent).toMatch(new RegExp(String(MAX_BATCH)));
  page.fire(page.$('form'), 'submit');
  await settle();
  expect(page.added()[0].papers).toHaveLength(MAX_BATCH);
  expect(page.$('ids').value).toBe('2401.10101\n2401.10102');
});

test('papers already exported take a place again when re-added, and select all moves on to the next ones', async () => {
  const done = waiting(50, 10001).map((x) => ({ ...x, state: 'done' }));
  const page = await open({ items: done, list: Array.from({ length: 130 }, (_, i) => entry(10001 + i)).join('') });
  const boxes = [...page.$('pickList').querySelectorAll('input')];
  page.$('pickAll').checked = true;
  page.fire(page.$('pickAll'), 'change');
  expect(boxes.map((box) => box.checked)).toEqual(boxes.map((_, i) => i >= 50));
  expect(page.$('pickAdd').disabled).toBe(false);

  for (const box of boxes) box.checked = true;
  page.fire(page.$('pickList'), 'change');
  expect(page.$('pickAdd').disabled).toBe(true);
  expect(page.$('pickAdd').textContent).toMatch(/130 selected.*room for 100/);

  page.$('pickAll').checked = false;
  page.fire(page.$('pickAll'), 'change');
  expect(boxes.some((box) => box.checked)).toBe(false);
});

test('a failed paper can be pasted again while the queue is full', async () => {
  const page = await open({ items: waiting(MAX_BATCH).map((x) => ({ ...x, state: 'failed' })) });
  page.$('ids').value = '2612.50000\n2401.10001';
  page.fire(page.$('ids'), 'input');
  expect(page.$('add').disabled).toBe(false);
  page.fire(page.$('form'), 'submit');
  await settle();
  expect(page.added()[0].papers).toEqual([{ id: '2612.50000' }]);
  expect(page.$('ids').value).toBe('2401.10001');
});

test('open paper tabs are only offered as far as they fit', async () => {
  const tabs = [1, 2, 3].map((n) => ({ url: `https://arxiv.org/abs/2401.1000${n}`, title: `[2401.1000${n}] Paper` }));
  const page = await open({ items: waiting(MAX_BATCH), tabs });
  expect(page.$('tabs').disabled).toBe(true);
  expect(page.$('found').textContent).not.toBe('');
  page.queue(waiting(MAX_BATCH - 2));
  expect(page.$('tabs').textContent).toMatch(/2/);
  page.fire(page.$('tabs'), 'click');
  await settle();
  expect(page.added()[0].papers).toHaveLength(2);
});

test('a saved file can be shown in its folder; one that is gone says so and can be exported again; a second copy is announced', async () => {
  const shown = [];
  let changed;
  const exists = { 1: true, 2: false };
  const downloads = { show: (id) => shown.push(id), onChanged: { addListener: (fn) => { changed = fn; } }, search: async ({ id }) => (id in exists ? [{ id, exists: exists[id] }] : []) };
  const done = (n, more) => ({ id: `2612.1000${n}`, title: `Paper ${n}`, state: 'done', path: `Paper ${n}.md`, ...more });
  const page = await open({ downloads, tabs: [{ id: 5, url: 'https://arxiv.org/abs/2612.10001', title: '[2612.10001] Paper 1' }], items: [done(1, { downloadId: 1 }), done(2, { downloadId: 2 }), done(3, { downloadId: 3 }), done(4, { target: 'folder', path: 'Notes/Paper 4.md' }), done(5, { target: 'mcp', path: 'Vault/Paper 5.md' })] });
  const rows = () => [...page.$('list').querySelectorAll('li')];
  const file = (i) => rows()[i].querySelector('button.file');
  page.fire(file(0), 'click');
  expect(shown).toEqual([1]);
  expect(file(0).getAttribute('aria-label')).toBe('Show in folder: Paper 1.md');
  expect(rows()[1].textContent).toMatch(/Paper 2\.md was moved or deleted/);
  expect([2, 4].map(file)).toEqual([null, null]); // the browser does not know them, or cannot reach them
  expect(file(3).getAttribute('aria-label')).toBe('Open Notes/Paper 4.md');
  page.fire(page.$('show'), 'click');
  expect(shown).toEqual([1, 1]);
  changed({ id: 1, exists: { current: false } });
  expect(file(0)).toBeNull();
  expect(page.$('show').classList.contains('hidden')).toBe(true);

  page.fire(rows()[1].querySelector('.gone button'), 'click');
  await settle();
  expect(page.added()[0].papers).toEqual([{ id: '2612.10002', title: 'Paper 2' }]);

  expect(page.$('tabs').classList.contains('hidden')).toBe(true); // the open paper is saved already
  page.$('ids').value = '2612.10001\n2612.10009';
  page.fire(page.$('ids'), 'input');
  expect(page.$('found').textContent).toMatch(/Already saved: 1\./);
  page.$('ids').focus = () => {};
  page.fire(page.$('skip'), 'click');
  expect(page.$('ids').value).toBe('2612.10009');
  expect(page.$('skip').classList.contains('hidden')).toBe(true);
});
