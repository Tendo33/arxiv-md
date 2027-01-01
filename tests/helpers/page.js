// 在 linkedom 里打开一个扩展页面或网页，配一份假的 chrome
import fs from 'fs';
import path from 'path';
import { parseHTML } from 'linkedom';

export const flush = async (times = 30) => { for (let i = 0; i < times; i++) await new Promise((r) => { setImmediate(r); }); };
export const src = (file) => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');

export function storageArea(data = {}) {
  const read = (keys) => {
    if (typeof keys === 'string') return keys in data ? { [keys]: data[keys] } : {};
    if (Array.isArray(keys)) return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]));
    return { ...keys, ...data };
  };
  return {
    data,
    get: async (keys, done) => (done ? done(read(keys)) : read(keys)),
    set: async (values, done) => { Object.assign(data, values); done?.(); },
    remove: async (keys) => { for (const k of [].concat(keys)) delete data[k]; },
    onChanged: { addListener: () => {} },
  };
}

/** window、location 这些名字在 node 里可能是只读的 */
function setGlobals(values) {
  for (const [key, value] of Object.entries(values)) Object.defineProperty(global, key, { configurable: true, writable: true, value });
}

/** `chrome` 覆盖 chrome 的各个部分；返回 { document, window, click, text } */
export function openPage(html, { url = 'https://arxiv.org/abs/2401.00001', sync = {}, local = {}, chrome = {}, userAgent = 'Mozilla/5.0 Chrome/130' } = {}) {
  const { window, document } = parseHTML(html.replace(/<script[^>]*><\/script>/g, ''));
  const at = new URL(url);
  Object.defineProperty(window, 'location', { configurable: true, value: { href: at.href, hash: at.hash, search: at.search, hostname: at.hostname } });
  Object.defineProperty(window, 'history', { configurable: true, value: { replaceState: (_s, _t, to) => { window.location.hash = to; } } });
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  window.close = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.focus ||= () => {};
  window.HTMLElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  window.HTMLElement.prototype.close = function close(value) { this.returnValue = value; this.dispatchEvent(new window.Event('close')); };
  setGlobals({
    window, document, location: window.location, history: window.history, Event: window.Event, Node: window.Node, HTMLElement: window.HTMLElement,
    matchMedia: window.matchMedia, CSS: { escape: (s) => s },
    getComputedStyle: () => ({ backgroundColor: 'rgb(255, 255, 255)', getPropertyValue: () => '' }),
    MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (fn) => setImmediate(fn),
    innerWidth: 1280, innerHeight: 800, addEventListener: () => {}, removeEventListener: () => {},
  });
  Object.defineProperty(global, 'navigator', { configurable: true, value: { userAgent, onLine: true, language: 'zh-CN', clipboard: { writeText: jest.fn(async () => {}) } } });
  const watching = new Set();
  global.chrome = {
    commands: { getAll: async () => [{ name: 'convert-current-paper', shortcut: 'Alt+Shift+M' }] },
    downloads: { show: jest.fn(), download: jest.fn() },
    permissions: {},
    ...chrome,
    tabs: { query: async () => [{ id: 1, url, title: 'T', status: 'complete' }], sendMessage: jest.fn(async () => ({ received: true })), create: jest.fn(), update: jest.fn(async () => {}), reload: jest.fn(async () => {}), onUpdated: { addListener() {} }, ...chrome.tabs },
    runtime: { getManifest: () => ({ version: '1.0' }), getURL: (p) => `chrome-extension://x/${p}`, sendMessage: jest.fn(async () => ({ success: true, tasks: [] })), onMessage: { addListener: () => {} }, lastError: null, ...chrome.runtime },
    storage: { sync: storageArea({ language: 'zh', ...sync }), local: storageArea(local), session: storageArea({}), onChanged: { addListener: (f) => watching.add(f), removeListener: (f) => watching.delete(f) } },
  };
  const $ = (id) => document.getElementById(id);
  return {
    window, document, $,
    changed: async (area, key, newValue) => { for (const f of watching) f({ [key]: { newValue } }, area); await flush(); },
    click: async (id) => { const el = typeof id === 'string' ? $(id) : id; el.dispatchEvent(new window.Event('click', { bubbles: true })); await flush(); },
    text: (id) => ($(id) && !$(id).closest('[hidden]') ? $(id).textContent : null),
  };
}
