// 设置页：填完输入框直接关标签页，内容也要保存；贴进来的 Key 立刻保存
import fs from 'fs';
import path from 'path';
import { parseHTML } from 'linkedom';

const HTML = fs.readFileSync(path.join(__dirname, '../src/ui/settings/settings.html'), 'utf8').replace(/<script[^>]*><\/script>/g, '');
const settle = () => new Promise((resolve) => { setTimeout(resolve, 60); });
const saved = { Event: global.Event };
let page;
let stored;

beforeEach(async () => {
  jest.resetModules();
  page = parseHTML(HTML);
  const { window, document } = page;
  stored = { local: {}, sync: {} };
  const area = (name) => {
    const read = (keys) => (keys && typeof keys === 'object' && !Array.isArray(keys) ? { ...keys, ...stored[name] } : { ...stored[name] });
    return {
      get: async (keys, done) => (done ? done(read(keys)) : read(keys)),
      set: async (values, done) => { Object.assign(stored[name], values); done?.(); },
      remove: async () => {},
    };
  };
  Object.defineProperty(window, 'location', { configurable: true, value: { hash: '', href: 'chrome-extension://x/settings.html', search: '' } });
  Object.assign(global, {
    window, document, Event: window.Event,
    chrome: {
      storage: { local: area('local'), sync: area('sync'), onChanged: { addListener: () => {} } },
      runtime: { sendMessage: async () => ({}), getURL: (x) => x, getManifest: () => ({ version: '0' }), onMessage: { addListener: () => {} } },
      tabs: { create: () => {} },
    },
  });
  require('../src/ui/settings/settings.js');
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await settle();
});
afterAll(() => { for (const key of ['window', 'document', 'chrome']) delete global[key]; global.Event = saved.Event; });

function type(id, value, inputType = 'insertText') {
  const field = page.document.getElementById(id);
  field.value = value;
  field.dispatchEvent(Object.assign(new page.window.Event('input', { bubbles: true }), { inputType }));
}

test.each([['obsidianVault', 'obsidianVault'], ['customTags', 'customTags']])('closing the tab saves #%s while the cursor is still in it', async (id, key) => {
  type(id, 'My Notes');
  Object.defineProperty(page.document, 'visibilityState', { configurable: true, value: 'hidden' });
  page.document.dispatchEvent(new page.window.Event('visibilitychange'));
  await settle();
  expect(stored.sync[key]).toBe('My Notes');
});

test('a pasted API key is stored at once', async () => {
  type('providerKey', 'test-key', 'insertFromPaste');
  await settle();
  expect(Object.values(stored.local.providerKeys || {})).toEqual(['test-key']);
});

test('pasting text that ends in a space leaves the field alone while you type on', async () => {
  type('obsidianVault', 'My ', 'insertFromPaste');
  await settle();
  expect(page.document.getElementById('obsidianVault').value).toBe('My ');
  type('obsidianVault', 'My Vault');
  Object.defineProperty(page.document, 'visibilityState', { configurable: true, value: 'hidden' });
  page.document.dispatchEvent(new page.window.Event('visibilitychange'));
  await settle();
  expect(stored.sync.obsidianVault).toBe('My Vault');
});
