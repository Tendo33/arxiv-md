// 设置页：语言还没读完时点标签也要有反应；按 # 定位到读完语言才画出来的设置项仍然有效
import fs from 'fs';
import path from 'path';
import { parseHTML } from 'linkedom';

const HTML = fs.readFileSync(path.join(__dirname, '../src/ui/settings/settings.html'), 'utf8').replace(/<script[^>]*><\/script>/g, '');
const settle = () => new Promise((resolve) => { setTimeout(resolve, 60); });

async function open(hash = '') {
  jest.resetModules();
  const { window, document } = parseHTML(HTML);
  const location = { hash, href: `chrome-extension://x/settings.html${hash}`, search: '' };
  Object.defineProperty(window, 'location', { configurable: true, value: location });
  Object.defineProperty(window, 'history', { configurable: true, value: { replaceState: (_s, _t, to) => { location.hash = to; } } });
  let release;
  const ready = new Promise((resolve) => { release = resolve; });
  const read = async (keys) => { await ready; return keys && typeof keys === 'object' && !Array.isArray(keys) ? { ...keys } : {}; };
  const area = { get: (keys, done) => (done ? read(keys).then(done) : read(keys)), set: async () => {}, remove: async () => {} };
  Object.assign(global, {
    window, document, Event: window.Event,
    chrome: {
      storage: { local: area, sync: area, onChanged: { addListener: () => {} } },
      runtime: { sendMessage: async () => ({}), getURL: (x) => x, getManifest: () => ({ version: '0' }), onMessage: { addListener: () => {} } },
      tabs: { create: () => {} },
    },
  });
  require('../src/ui/settings/settings.js');
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await settle();
  const active = () => document.querySelector('.panel.is-active').dataset.panel;
  return { document, active, finish: async () => { release(); await settle(); }, click: (id) => document.getElementById(id).dispatchEvent(new window.Event('click', { bubbles: true })) };
}

const saved = { Event: global.Event };
afterAll(() => { for (const key of ['window', 'document', 'chrome']) delete global[key]; global.Event = saved.Event; });

test('a tab clicked before the settings are read opens, and stays open afterwards', async () => {
  const page = await open();
  page.click('tab-pdf');
  expect(page.active()).toBe('pdf');
  await page.finish();
  expect(page.active()).toBe('pdf');
});

test('a link to a setting drawn after the language is read still opens its tab', async () => {
  const page = await open('#reset-settings');
  await page.finish();
  const field = page.document.getElementById('reset-settings');
  expect(field).toBeTruthy();
  expect(page.active()).toBe(field.closest('[data-panel]').dataset.panel);
  expect(page.active()).not.toBe('save');
});
