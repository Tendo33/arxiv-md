// 预览页保存时窗口一直开着：不算失败，不记进「最近导出」；真失败才记
const mockDownload = jest.fn();
jest.mock('@utils/chrome-downloads', () => ({ __esModule: true, ...jest.requireActual('@utils/chrome-downloads'), downloadBlob: (...a) => mockDownload(...a) }));
const mockRecent = jest.fn(async () => {});
jest.mock('@utils/recent-exports', () => ({ __esModule: true, ...jest.requireActual('@utils/recent-exports'), recordRecent: (...a) => mockRecent(...a) }));

test.each([['download_pending', 0], ['folder_full', 1]])('%s', async (code, recorded) => {
  mockRecent.mockClear();
  mockDownload.mockRejectedValue(Object.assign(new Error(code), { code }));
  const listeners = {};
  const ev = (n) => ({ addListener: (fn) => { listeners[n] = fn; } });
  global.fetch = () => Promise.reject(new TypeError('offline'));
  global.chrome = {
    runtime: { id: 'me', onMessage: ev('message'), onInstalled: ev('installed'), onStartup: ev('startup'), getURL: (p) => `chrome-extension://me/${p}`, sendMessage: async () => {} },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    tabs: { onUpdated: ev('tabUpdated'), query: async () => [], sendMessage: async () => ({}), onRemoved: ev('tabRemoved') },
    commands: { onCommand: ev('command') },
    alarms: { onAlarm: ev('alarm'), create: () => {}, clear: async () => true, get: async () => null },
    storage: { local: { get: async () => ({}), set: async () => {} }, sync: { get: async () => ({}), set: async () => {} }, onChanged: ev('storage') },
    downloads: {},
    notifications: { onClicked: ev('notif'), create: () => {} },
  };
  jest.isolateModules(() => { require('../src/background/index.js'); });
  const res = await new Promise((resolve) => {
    listeners.message({ type: 'SAVE_NOTE', data: { markdown: '# T', filename: 'T.md', title: 'T', target: 'download' } }, { id: 'me', url: 'chrome-extension://me/preview.html' }, resolve);
  });
  expect(res.errorCode).toBe(code);
  expect(mockRecent).toHaveBeenCalledTimes(recorded);
});
