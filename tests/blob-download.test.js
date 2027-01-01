/**
 * @jest-environment node
 */
import { createBlobDownloader, downloadViaApi, OFFSCREEN_PATH } from '../src/utils/blob-download';
import { downloadBlob } from '../src/utils/chrome-downloads';
import { saveDeliverable } from '@pdf-core/output/save';

function createChannelBus() {
  const peers = new Set();
  return class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      this.closed = false;
      peers.add(this);
    }
    postMessage(data) {
      if (this.closed) return;
      for (const peer of [...peers]) {
        if (peer !== this && !peer.closed && peer.name === this.name && typeof peer.onmessage === 'function') {
          queueMicrotask(() => peer.onmessage({ data }));
        }
      }
    }
    close() {
      this.closed = true;
      peers.delete(this);
    }
  };
}

function createFakeChrome({ hasExisting = false, createError = null } = {}) {
  const listeners = { onCreated: [], onChanged: [] };
  let docOpen = hasExisting;
  let createCalls = 0;
  let closeCalls = 0;

  return {
    get createCalls() { return createCalls; },
    get closeCalls() { return closeCalls; },
    emitCreated(item) { listeners.onCreated.forEach((fn) => fn(item)); },
    emitChanged(delta) { listeners.onChanged.forEach((fn) => fn(delta)); },
    chrome: {
      runtime: {
        id: 'amd123',
        getURL: (p) => `chrome-extension://amd123/${p}`,
        getContexts: async ({ documentUrls }) => (
          docOpen && documentUrls.includes(`chrome-extension://amd123/${OFFSCREEN_PATH}`)
            ? [{ contextType: 'OFFSCREEN_DOCUMENT' }]
            : []
        ),
      },
      offscreen: {
        createDocument: async () => {
          createCalls += 1;
          if (createError) throw createError;
          docOpen = true;
        },
        closeDocument: async () => {
          closeCalls += 1;
          docOpen = false;
        },
      },
      downloads: {
        onCreated: { addListener: (fn) => listeners.onCreated.push(fn) },
        onChanged: { addListener: (fn) => listeners.onChanged.push(fn) },
      },
    },
  };
}

describe('arxiv-md offscreen blob downloader', () => {
  test('withDocument：别的活儿还在用隐藏页时不关，用完才关', async () => {
    const Bus = createChannelBus();
    const env = createFakeChrome();
    const create = env.chrome.offscreen.createDocument;
    const closed = jest.fn();
    env.chrome.offscreen.closeDocument = async () => closed();
    env.chrome.offscreen.createDocument = async (...args) => { await create(...args); new Bus('arxiv-md-download').postMessage({ type: 'ready' }); };
    const downloader = createBlobDownloader({ chrome: env.chrome, BroadcastChannel: Bus, idleCloseMs: 5 });
    const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    let finish;
    const work = downloader.withDocument(() => new Promise((resolve) => { finish = resolve; }));
    await wait(20);
    await downloader.withDocument(async () => 'short');
    await wait(20);
    expect(closed).not.toHaveBeenCalled();
    finish('read');
    expect(await work).toBe('read');
    await wait(20);
    expect(closed).toHaveBeenCalledTimes(1);
    downloader.dispose();
  });

  test('saves deliverable via offscreen, revokes on complete, and closes idle doc', async () => {
    const Bus = createChannelBus();
    const env = createFakeChrome();
    const revoked = [];
    let offPeer = null;

    const origCreate = env.chrome.offscreen.createDocument;
    env.chrome.offscreen.createDocument = async (...args) => {
      await origCreate(...args);
      offPeer = new Bus('arxiv-md-download');
      offPeer.onmessage = ({ data }) => {
        if (data.type === 'download') {
          const blobUrl = 'blob:chrome-extension://amd123/u-1';
          offPeer.postMessage({ type: 'blobUrl', id: data.id, blobUrl });
          setTimeout(() => env.emitCreated({ id: 51, url: blobUrl }), 5);
        } else if (data.type === 'revoke') {
          revoked.push(data.blobUrl);
        }
      };
      offPeer.postMessage({ type: 'ready' });
    };

    const dl = createBlobDownloader({ chrome: env.chrome, BroadcastChannel: Bus, idleCloseMs: 20 });
    const saved = await saveDeliverable(
      { markdown: '# Attention Is All You Need', images: [] },
      '(2017) Attention Is All You Need - Vaswani',
      { downloadBlob: (blob, filename, fb) => dl.downloadBlob(blob, filename, fb) },
    );
    expect(saved).toEqual({
      id: 51,
      filename: '(2017) Attention Is All You Need - Vaswani.md',
      kind: 'offscreen',
    });
    expect(env.createCalls).toBe(1);

    env.emitChanged({ id: 51, state: { current: 'complete' } });
    await new Promise((r) => setTimeout(r, 50));
    expect(revoked).toEqual(['blob:chrome-extension://amd123/u-1']);
    expect(env.closeCalls).toBe(1);
    dl.dispose();
    offPeer?.close();
  });

  test('matches downloadId when onCreated arrives before blobUrl', async () => {
    const Bus = createChannelBus();
    const env = createFakeChrome();
    let offPeer = null;

    const origCreate = env.chrome.offscreen.createDocument;
    env.chrome.offscreen.createDocument = async (...args) => {
      await origCreate(...args);
      offPeer = new Bus('arxiv-md-download');
      offPeer.onmessage = ({ data }) => {
        if (data.type === 'download') {
          const blobUrl = 'blob:chrome-extension://amd123/early';
          env.emitCreated({ id: 62, url: blobUrl });
          setTimeout(() => offPeer.postMessage({ type: 'blobUrl', id: data.id, blobUrl }), 10);
        }
      };
      offPeer.postMessage({ type: 'ready' });
    };

    const dl = createBlobDownloader({ chrome: env.chrome, BroadcastChannel: Bus, idleCloseMs: -1 });
    const id = await dl.downloadBlob(new Blob(['# Paper']), 'Paper.md');
    expect(id).toBe(62);
    dl.dispose();
    offPeer?.close();
  });

  test('falls back to chrome.downloads.download when offscreen fails', async () => {
    const Bus = createChannelBus();
    const env = createFakeChrome({ createError: new Error('unavailable') });
    const dl = createBlobDownloader({ chrome: env.chrome, BroadcastChannel: Bus, readyTimeoutMs: 25 });
    const download = jest.fn(async () => 99);

    const saved = await saveDeliverable(
      { markdown: '# Fallback', images: [] },
      'Fallback Paper',
      { download, downloadBlob: (blob, filename, fb) => dl.downloadBlob(blob, filename, fb), env: { URL: {} } },
    );
    expect(saved).toEqual({ id: 99, filename: 'Fallback Paper.md', kind: 'offscreen' });
    expect(download).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 40));
    dl.dispose();
  });
});

describe('Firefox 会拒绝带 U+200C/U+200D 的下载文件名', () => {
  const name = '\u{1F468}\u200d\u{1F4BB} می\u200cروم.md';
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const setUa = (userAgent) => Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
  afterEach(() => { if (original) Object.defineProperty(globalThis, 'navigator', original); else delete globalThis.navigator; });

  test.each([
    ['Firefox', 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', '\u{1F468}\u{1F4BB} میروم.md'],
    ['Chrome', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36', name],
  ])('%s', async (_browser, ua, expected) => {
    setUa(ua);
    const names = [];
    const downloads = { download: (opts, cb) => { names.push(opts.filename); cb(1); } };
    const url = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
    await downloadViaApi(new Blob(['x']), name, { downloads, URL: url });
    const savedChrome = globalThis.chrome;
    globalThis.chrome = { downloads, runtime: {} };
    try { await downloadBlob(new Blob(['x']), name); } finally { globalThis.chrome = savedChrome; }
    expect(names).toEqual([expected, expected]);
  });
});
