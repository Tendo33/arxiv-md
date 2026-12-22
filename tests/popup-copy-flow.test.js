// 弹窗「复制 Markdown」的完整点击路径：取回 HTML 正文 → 写剪贴板 → 显示已复制
import fs from 'fs';
import path from 'path';
import { parseHTML } from 'linkedom';
import { translations } from '../src/config/locales';

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const html = fs.readFileSync(path.join(__dirname, '../src/ui/popup/popup.html'), 'utf8').replace(/<script[^>]*><\/script>/g, '');

function area(extra = {}) {
  const data = { language: 'zh', ...extra };
  return {
    get: async (keys) => {
      if (typeof keys === 'string') return keys in data ? { [keys]: data[keys] } : {};
      return { ...keys, ...data };
    },
    set: async () => {},
    remove: async () => {},
    onChanged: { addListener: () => {} },
  };
}

test('点击复制：回填剪贴板并显示已复制', async () => {
  const { window, document } = parseHTML(html);
  globalThis.window = window;
  globalThis.document = document;
  let copied = null;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: 'Mozilla/5.0', clipboard: { writeText: async (text) => { copied = text; } } },
  });
  globalThis.chrome = {
    tabs: {
      query: async () => [{ id: 1, url: 'https://arxiv.org/abs/2401.00001', title: 'T' }],
      sendMessage: async (id, message) => (message.mode === 'copy' ? { ok: true, markdown: '# 论文正文' } : { received: true }),
      reload: async () => {},
    },
    runtime: {
      getManifest: () => ({ version: '1.0' }),
      getURL: (p) => p,
      openOptionsPage: () => {},
      sendMessage: async () => ({ success: true, tasks: [] }),
      lastError: null,
    },
    commands: { getAll: async () => [{ name: 'convert-current-paper', shortcut: 'Alt+Shift+M' }] },
    storage: { sync: area(), local: area(), onChanged: { addListener: () => {} } },
    downloads: { show: () => {} },
  };

  await import('../src/ui/popup/popup.js');
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await flush();
  document.getElementById('copyBtn').dispatchEvent(new window.Event('click'));
  await flush();

  const $ = (id) => document.getElementById(id);
  expect(copied).toBe('# 论文正文');
  expect($('okTitle').textContent).toBe(translations.zh.popup_copied);
  expect($('okFile').textContent).toMatch(/~\d+ tokens/);
  expect($('alertOk').classList.contains('hidden')).toBe(false);
  expect($('alertErr').classList.contains('hidden')).toBe(true);

  // Quick BibTeX copy falls back cleanly when offline
  globalThis.fetch = async () => { throw new Error('offline'); };
  $('quickBibtex').dispatchEvent(new window.Event('click'));
  await flush();
  expect(copied).toContain('@misc{arxiv240100001');
  expect($('quickBibtex').classList.contains('is-done')).toBe(true);
});

test('存入 Obsidian：写剪贴板、打开链接，正文不完整时给出提示', async () => {
  jest.resetModules();
  const { window, document } = parseHTML(html);
  globalThis.window = window;
  globalThis.document = document;
  let copied = null;
  let opened = null;
  let incomplete = true;
  globalThis.navigator.clipboard.writeText = async (text) => { copied = text; };
  globalThis.chrome.storage.sync = area({ obsidianVault: 'Research' });
  globalThis.chrome.tabs.update = async (id, { url }) => { opened = url; };
  globalThis.chrome.tabs.sendMessage = async (id, message) => (message.mode === 'copy'
    ? { ok: true, markdown: '# 正文', filename: 'Paper.md', incomplete }
    : { received: true });

  await import('../src/ui/popup/popup.js');
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await flush();
  const $ = (id) => document.getElementById(id);
  $('vaultBtn').dispatchEvent(new window.Event('click'));
  await flush();
  expect(copied).toBe('# 正文');
  expect(opened).toBe('obsidian://new?vault=Research&file=Paper&clipboard');
  expect($('okFile').textContent).toContain(translations.zh.popup_copied_incomplete);
  expect($('okFile').textContent).toContain('Research/Paper.md');

  incomplete = false;
  $('vaultBtn').dispatchEvent(new window.Event('click'));
  await flush();
  expect($('okFile').textContent).toBe('Research/Paper.md');
});

describe('失败后的下一步', () => {
  async function openPopup(reply) {
    jest.resetModules();
    const { window, document } = parseHTML(html);
    globalThis.window = window;
    globalThis.document = document;
    globalThis.chrome.storage.sync = area();
    globalThis.chrome.tabs.sendMessage = jest.fn(async (id, message) => reply(message));
    await import('../src/ui/popup/popup.js');
    document.dispatchEvent(new window.Event('DOMContentLoaded'));
    await flush();
    const $ = (id) => document.getElementById(id);
    const click = async (id) => { $(id).dispatchEvent(new window.Event('click')); await flush(); };
    return { $, click, label: () => $('exportBtn').querySelector('.label').textContent };
  }

  test('导出失败 → 主按钮变成「重试」并重跑同一动作；成功后恢复', async () => {
    let fail = true;
    const ui = await openPopup(() => (fail ? { ok: false, error: '断网' } : { ok: true, filename: 'a.md' }));
    await ui.click('exportBtn');
    expect(ui.label()).toBe(translations.zh.err_action_retry);
    fail = false;
    await ui.click('exportBtn');
    expect(ui.label()).toBe(translations.zh.popup_btn_export);
    expect(ui.$('okFile').textContent).toBe('a.md');
  });

  test('复制时剪贴板被拒 → 「重试」只重写剪贴板，不重新转换', async () => {
    let denied = true;
    let copied = '';
    globalThis.navigator.clipboard.writeText = async (text) => { if (denied) throw new Error('denied'); copied = text; };
    const ui = await openPopup(() => ({ ok: true, markdown: '# 正文' }));
    await ui.click('copyBtn');
    expect(ui.$('errTitle').textContent).toBe(translations.zh.popup_copy_failed);
    expect(ui.label()).toBe(translations.zh.err_action_retry);
    denied = false;
    await ui.click('exportBtn');
    expect(copied).toBe('# 正文');
    expect(globalThis.chrome.tabs.sendMessage).toHaveBeenCalledTimes(1);
  });

  test('没有 HTML 版 → 不显示成功或失败，只留 PDF 解析和下载 PDF', async () => {
    const ui = await openPopup(() => ({ ok: false, error: '没有 HTML', errorCode: 'NO_HTML' }));
    await ui.click('exportBtn');
    expect(ui.$('alertNoHtml').classList.contains('hidden')).toBe(false);
    expect(ui.$('alertOk').classList.contains('hidden')).toBe(true);
    expect(ui.$('alertErr').classList.contains('hidden')).toBe(true);
    expect(ui.$('acts').classList.contains('no-html')).toBe(true);
  });
});
