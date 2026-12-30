// 弹窗里的 PDF 解析任务：每种状态说什么、能做什么
import { translations } from '../src/config/locales';
import { openPage } from './helpers/page';

const NOW = Date.now();
const task = (extra) => ({ id: 't', status: 'completed', createdAt: NOW - 60000, paperInfo: { title: 'Paper', arxivId: '2401.00001' }, ...extra });
let createTaskRow; let createTaskList; let page;
beforeEach(() => {
  jest.resetModules();
  page = openPage('<!doctype html><html><body></body></html>');
  ({ createTaskRow, createTaskList } = require('../src/ui/popup/task-list'));
});
const row = (extra, lang = 'zh', on = {}) => createTaskRow(task(extra), lang, on);
const actions = (li) => [...li.querySelectorAll('[data-action]')].map((b) => b.dataset.action);

describe.each(['zh', 'en'])('%s', (lang) => {
  const t = translations[lang];
  test('进行中写百分比；完成的能下载；失败的能重试；都能删', () => {
    expect(row({ status: 'processing', progress: 58 }, lang).textContent).toContain('58%');
    expect(actions(row({ zipUrl: 'https://x/a.zip' }, lang))).toEqual(['download', 'delete']);
    expect(actions(row({ status: 'failed', errorCode: 'TIMEOUT' }, lang))).toEqual(['retry', 'delete']);
  });
  test.each(['awaiting_consent', 'awaiting_disclosure'])('旧版留下的 %s：需重试，不再要求确认', (status) => {
    const li = row({ status }, lang);
    expect(li.textContent).toContain(t.popup_status_needs_retry);
    expect(actions(li)).toEqual(['retry', 'delete']);
  });
  test('失败原因说白话，原文只放在 title 里', () => {
    const li = row({ status: 'failed', errorCode: 'AUTH_INVALID', errorReason: 'key_not_on_device', error: 'raw: <b>401</b>' }, lang);
    expect(li.querySelector('.why').textContent).toBe(t.err_short_reason_key_not_on_device);
    if (lang === 'en') expect(li.textContent).not.toMatch(/[\u4e00-\u9fff]/);
    expect(li.textContent).not.toContain('401');
  });
  test('在等扩展重新初始化的任务有说明，普通等待的没有', () => {
    expect(row({ status: 'pending', dnrReinitWaitSince: 0 }, lang).querySelector('.why').textContent).toBe(t.popup_note_dnr_wait);
    expect(row({ status: 'pending' }, lang).querySelector('.why')).toBeNull();
  });
});

test('远端来的标题只当文字', () => {
  const li = row({ paperInfo: { title: '<img src=x onerror=alert(1)>' } });
  expect(li.querySelector('img')).toBeNull();
  expect(li.querySelector('.name').textContent).toBe('<img src=x onerror=alert(1)>');
});

test('服务名写在 title 里，老记录按 MinerU', () => {
  expect(row({ provider: 'paddleocr' }).querySelector('small').title).toBe('PaddleOCR');
  expect(row({}).querySelector('small').title).toBe('MinerU');
});

test('平时三条，能展开看全部；坏掉的一条不影响其余；没有任务就不占地方', async () => {
  const many = [1, 2, 3, 4].map((n) => task({ id: `t${n}`, createdAt: NOW - n * 1000, paperInfo: { title: `P${n}` } }));
  const list = async (tasks) => {
    chrome.runtime.sendMessage = async () => ({ success: true, tasks });
    const root = createTaskList({ lang: 'zh' });
    page.document.body.append(root);
    await new Promise((r) => { setTimeout(r, 5); });
    return root;
  };
  const root = await list(many);
  expect(root.querySelectorAll('li')).toHaveLength(3);
  root.querySelector('#tasks-all').dispatchEvent(new page.window.Event('click'));
  expect(root.querySelectorAll('li')).toHaveLength(4);
  expect(root.querySelector('#tasks-clear')).toBeTruthy();
  expect((await list([task({ id: 'bad', createdAt: undefined }), task({ id: 'ok' })])).textContent).toContain('Paper');
  expect((await list([])).hidden).toBe(true);
});
