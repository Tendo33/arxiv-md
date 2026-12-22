import { parseHTML } from 'linkedom';
import { isNetworkError } from '../src/utils/network-error';
import converter from '../src/core/converter/ar5iv-converter';
import { setProgressState, clearProgressState } from '../src/content/progress-ui';
import { translations } from '../src/config/locales';

describe('离线 / 网络错误', () => {
  test('识别 fetch 网络层失败和离线状态', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'), { onLine: true })).toBe(true);
    expect(isNetworkError(new Error('net::ERR_INTERNET_DISCONNECTED'), { onLine: true })).toBe(true);
    expect(isNetworkError(new Error('anything'), { onLine: false })).toBe(true);
    expect(isNetworkError(new Error('Cannot find main content'), { onLine: true })).toBe(false);
  });

  test('收窄判断：带 fetch 字样的普通 TypeError、HTTP 错误不算断网', () => {
    const on = { onLine: true };
    expect(isNetworkError(new TypeError("Cannot read properties of undefined (reading 'fetch')"), on)).toBe(false);
    expect(isNetworkError(new TypeError('fetchImpl is not a function'), on)).toBe(false);
    expect(isNetworkError(new Error('API returned 404'), on)).toBe(false);
    expect(isNetworkError(new Error('HTML version not available'), on)).toBe(false);
    expect(isNetworkError(new TypeError('NetworkError when attempting to fetch resource.'), on)).toBe(true);
    expect(isNetworkError(new Error('net::ERR_NAME_NOT_RESOLVED'), on)).toBe(true);
    expect(isNetworkError(Object.assign(new Error('x'), { code: 'NETWORK_OFFLINE' }), on)).toBe(true);
  });

  test('部分来源 404 + 部分来源网络错误：不报断网，也不断言「没有 HTML」', async () => {
    const original = global.fetch;
    const originalNav = global.navigator;
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes('ar5iv')) throw new TypeError('Failed to fetch');
      return { ok: false, status: 404, url: String(url), headers: { get: () => 'text/html' }, text: async () => 'Not Found' };
    });
    try {
      const err = await converter.convert('1706.03762', null).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(isNetworkError(err, { onLine: true })).toBe(false);
      expect(err.code).toBe('SOURCE_BUSY');
    } finally {
      global.fetch = original;
      global.navigator = originalNav;
    }
  });

  test.each([[404, 'NO_HTML'], [429, 'SOURCE_BUSY'], [503, 'SOURCE_BUSY']])('两个来源都返回 %i → %s', async (status, code) => {
    const original = global.fetch;
    global.fetch = jest.fn(async (url) => ({ ok: false, status, url: String(url), headers: { get: () => 'text/html' }, text: async () => '' }));
    try {
      await expect(converter.convert('1706.03762', null)).rejects.toMatchObject({ code });
    } finally {
      global.fetch = original;
    }
  });

  test('所有 HTML 来源都断网时抛出网络错误，而不是“版本不存在”', async () => {
    const original = global.fetch;
    global.fetch = jest.fn(async () => { throw new TypeError('Failed to fetch'); });
    try {
      const err = await converter.convert('1706.03762', null).catch((e) => e);
      expect(err.message).toBe('Failed to fetch');
      expect(err.code).toBe('NETWORK_OFFLINE');
    } finally {
      global.fetch = original;
    }
  });

  test('中文和英文都有明确的断网提示', () => {
    expect(translations.zh.content_error_offline).toBe('网络未连接，请检查网络后重试');
    expect(translations.en.content_error_offline).toMatch(/No network connection/);
  });

  test('隐藏进度条时清掉上一次的“Completed 100%”', () => {
    const { document } = parseHTML(`<!doctype html><html><body>
      <div class="arxiv-md-progress"><span class="progress-text"></span>
      <span class="progress-percent"></span><div class="progress-detail"></div></div></body></html>`);
    global.document = document;
    setProgressState({ text: 'Done', percent: 100, state: 'success' });
    clearProgressState();
    const box = document.querySelector('.arxiv-md-progress');
    expect(box.style.display).toBe('none');
    expect(box.textContent.trim()).toBe('');
  });
});
