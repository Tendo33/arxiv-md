import { PDF_CHANNEL } from '@utils/pdf-channel';
import { canceledError } from '@utils/cancel';

const QUIET_MS = 130000; // 比隐藏页的下载时限长一点：一直没有动静，就是隐藏页没了
const AWAKE_MS = 20000; // 隔一会儿调一次扩展接口，Chrome 就不会把等着的后台停掉
const KEEP = 3; // 换个问题再问同一篇，不用重读

const failure = (code) => Object.assign(new Error(code), { code });

/**
 * 让隐藏页下载一份 PDF 并读出文字。Service Worker 里跑不了 pdf.js
 * @param {{ page: { canUseOffscreen(): boolean, withDocument(work: Function): Promise<any> }, Channel?: typeof BroadcastChannel, quietMs?: number, stayAwake?: () => unknown }} deps page：共用的下载器，隐藏页由它开关
 */
export function createPdfReader({ page, Channel = globalThis.BroadcastChannel, quietMs = QUIET_MS, stayAwake = () => chrome.runtime.getPlatformInfo() }) {
  let count = 0;
  const kept = new Map();

  const ask = (url, { signal, onProgress = () => {} }) => new Promise((resolve, reject) => {
    const id = `${Date.now()}-${count += 1}`;
    const channel = new Channel(PDF_CHANNEL);
    let quiet;
    const awake = setInterval(stayAwake, AWAKE_MS);
    const wait = () => { clearTimeout(quiet); quiet = setTimeout(() => finish(reject, failure('pdf_timeout')), quietMs); };
    const stop = () => { channel.postMessage({ type: 'stop', id }); finish(reject, canceledError()); };
    function finish(settle, value) {
      clearTimeout(quiet);
      clearInterval(awake);
      signal?.removeEventListener('abort', stop);
      channel.close();
      settle(value);
    }
    channel.onmessage = ({ data }) => {
      if (data.id !== id) return;
      wait();
      if (data.type === 'done') finish(resolve, data.result);
      else if (data.type === 'failed') finish(reject, failure(data.code));
      else if (data.type === 'bytes' || data.type === 'page') onProgress({ kind: data.type, done: data.done, total: data.total });
    };
    if (signal?.aborted) { stop(); return; }
    signal?.addEventListener('abort', stop, { once: true });
    wait();
    channel.postMessage({ type: 'read', id, url });
  });

  return {
    /** Firefox 没有隐藏页：还是老样子，请用户下载或解析 PDF */
    available: () => page.canUseOffscreen(),
    async read(url, options = {}) {
      const known = kept.get(url);
      if (known) return known;
      const text = await page.withDocument(() => ask(url, options));
      kept.set(url, text);
      if (kept.size > KEEP) kept.delete(kept.keys().next().value);
      return text;
    },
  };
}
