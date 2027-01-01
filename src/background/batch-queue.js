/**
 * 批量导出：一篇一篇排队转换和保存，单篇失败不影响后面的。
 * 队列存在 chrome.storage.local，页面关掉、后台被浏览器停掉再起来都能接着做。
 */
import logger from '@utils/logger';
import { isHopeless } from '@core/pdf-text';
import { BATCH_KEY, MAX_BATCH, BATCH_ALARM, REQUEST_GAP_MS } from '@config/constants';

export { BATCH_KEY, MAX_BATCH, BATCH_ALARM, REQUEST_GAP_MS };
const BUSY_WAIT_MS = 30000;
const HEARTBEAT_MS = 20000; // 等待期间定时调用扩展 API，后台不会被判定为空闲
const EMPTY = { status: 'idle', reason: '', folder: '', items: [] };

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 按间隔放行请求；同一时刻只放一个 */
export function throttledFetch(fetchImpl, { gapMs = REQUEST_GAP_MS, sleep = wait, now = Date.now } = {}) {
  let next = 0;
  return async (...args) => {
    const at = Math.max(next, now());
    next = at + gapMs;
    if (at > now()) await sleep(at - now());
    return fetchImpl(...args);
  };
}

/** 换成哪一篇都存不进去、连不上：停下来等用户处理，不把剩下的都记成失败 */
export class BatchStop extends Error {
  constructor(code, folder = '') {
    super(code);
    this.code = code;
    this.folder = folder;
  }
}

/**
 * @param {{ area: object, alarms?: object, exportOne: (id: string, target: string) => Promise<object>, sleep?: Function }} deps
 *   exportOne 失败时抛带 code 的错误；整批都做不下去时抛 BatchStop
 */
export function createBatchQueue({ area, alarms, exportOne, sleep = wait }) {
  let writes = Promise.resolve();
  let working = null;

  const read = async () => ({ ...EMPTY, ...(await area.get(BATCH_KEY))[BATCH_KEY] });
  function change(edit) {
    const result = writes.then(async () => {
      const batch = await read();
      const next = edit(batch) || batch;
      await area.set({ [BATCH_KEY]: next });
      return next;
    });
    writes = result.catch(() => {});
    return result;
  }
  const setItem = (id, patch) => change((batch) => ({ ...batch, items: batch.items.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));

  async function exportWithRetry(id, target) {
    try {
      return await exportOne(id, target);
    } catch (error) {
      if (error.code !== 'SOURCE_BUSY') throw error;
      await sleep(BUSY_WAIT_MS);
      return exportOne(id, target);
    }
  }

  async function loop() {
    let busyInARow = 0;
    for (;;) {
      const batch = await read();
      const item = batch.status === 'running' && batch.items.find((x) => x.state === 'waiting');
      if (!item) break;
      await setItem(item.id, { state: 'running', code: '' });
      try {
        const saved = await exportWithRetry(item.id, batch.target);
        busyInARow = 0;
        await setItem(item.id, { state: 'done', ...saved });
      } catch (error) {
        logger.warn(`Batch export failed for ${item.id}:`, error);
        busyInARow = error.code === 'SOURCE_BUSY' ? busyInARow + 1 : 0;
        if (error instanceof BatchStop || busyInARow > 1) {
          await setItem(item.id, { state: 'waiting' });
          await change((b) => ({ ...b, status: 'paused', reason: error.code, folder: error.folder || '' }));
        } else {
          await setItem(item.id, { state: 'failed', code: error.code || 'CONVERSION_FAILED' });
        }
      }
    }
    await change((b) => (b.status === 'running' ? { ...b, status: 'idle' } : b));
  }

  function work() {
    working ||= (async () => {
      const beat = setInterval(() => { read().catch(() => {}); }, HEARTBEAT_MS);
      alarms?.create(BATCH_ALARM, { periodInMinutes: 0.5 }); // 后台真的被停掉时把它叫醒
      try {
        await loop();
      } finally {
        clearInterval(beat);
        alarms?.clear(BATCH_ALARM);
        working = null;
      }
      if ((await read()).status === 'running') work(); // 收尾时刚好又加了新的
    })().catch((error) => logger.error('Batch queue stopped:', error));
    return working;
  }

  const start = async (edit = (b) => b) => {
    await change((b) => ({ ...edit(b), status: 'running', reason: '', folder: '' }));
    work();
  };

  return {
    /** 加入并开始；做完或失败过的再次加入会重做 */
    async add(papers, target) {
      await start((b) => {
        const items = b.items.map((x) => (x.state !== 'running' && papers.some((p) => p.id === x.id) ? { id: x.id, title: x.title, state: 'waiting' } : x));
        for (const { id, title = '' } of papers) {
          if (items.filter((x) => x.state !== 'done').length < MAX_BATCH && !items.some((x) => x.id === id)) items.push({ id, title, state: 'waiting' });
        }
        return { ...b, items, target };
      });
    },
    start: (target) => start((b) => ({ ...b, target: target || b.target })),
    /** 正在转换的那一篇会做完 */
    pause: () => change((b) => ({ ...b, status: b.status === 'running' ? 'paused' : b.status, reason: 'user' })),
    /** 只重试有可能好的；重试也没用的留在列表里，写着别的办法 */
    retryFailed: (target) => start((b) => ({ ...b, target: target || b.target, items: b.items.map((x) => (x.state === 'failed' && !isHopeless(x.code) ? { ...x, state: 'waiting', code: '' } : x)) })),
    remove: (id) => change((b) => ({ ...b, items: b.items.filter((x) => x.id !== id || x.state === 'running') })),
    clear: () => change((b) => ({ ...EMPTY, items: b.items.filter((x) => x.state === 'running') })),
    /** 后台启动时调用：上次没做完的那一篇重做，其余继续 */
    async resume() {
      if (working || (await read()).status !== 'running') return;
      await change((b) => ({ ...b, items: b.items.map((x) => (x.state === 'running' ? { ...x, state: 'waiting' } : x)) }));
      work();
    },
    idle: () => working || Promise.resolve(),
  };
}
