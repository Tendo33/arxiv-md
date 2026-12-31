/**
 * 正在下载的论文下到哪了。后台写、弹窗读，放在 storage.session 里：弹窗关掉再开还看得到，浏览器关掉就没了。
 * 页面上的提示卡片由后台另外发消息。
 */
export const LOADS_KEY = 'paperLoads';
const EVERY_MS = 250;
const STALE_MS = 130000; // 比正文的下载时限长一点：后台中途被停掉时，留下的记录不再算数

const bare = (id) => String(id || '').replace(/v\d+$/, '');

export function createPaperLoads({ area = () => globalThis.chrome?.storage?.session, now = Date.now } = {}) {
  const loads = new Map();
  const watchers = new Set();
  let timer = null;
  const write = () => {
    timer = null;
    try { area()?.set({ [LOADS_KEY]: Object.fromEntries(loads) })?.catch?.(() => {}); } catch { /* 看不到进度不影响下载 */ }
    for (const watcher of watchers) watcher();
  };
  return {
    /** @param {{ done: number, total: number }|null} state null 表示下完了，或者没下成 */
    report(id, state) {
      if (state) loads.set(id, { ...state, at: now() }); else loads.delete(id);
      if (!state) { clearTimeout(timer); write(); } else timer ??= setTimeout(write, EVERY_MS);
    },
    /** 后台自己用：这一篇的进度变了就告诉 tell，返回停止的函数 */
    follow(id, tell) {
      const look = () => { const load = loads.get(bare(id)); if (load) tell(load); };
      watchers.add(look);
      look();
      return () => watchers.delete(look);
    },
  };
}

export const paperLoads = createPaperLoads();

/** 弹窗用：现在和以后每次变化都告诉 tell，没在下载时是 null */
export function watchPaperLoad(id, tell, storage = chrome.storage) {
  const show = (all) => {
    const load = all?.[bare(id)];
    tell(load && Date.now() - load.at < STALE_MS ? load : null);
  };
  const onChanged = (changes, area) => { if (area === 'session' && changes[LOADS_KEY]) show(changes[LOADS_KEY].newValue); };
  storage.onChanged.addListener(onChanged);
  storage.session?.get(LOADS_KEY).then((got) => { if (got[LOADS_KEY]) show(got[LOADS_KEY]); }).catch(() => {});
  return () => storage.onChanged.removeListener(onChanged);
}

/** 1002752 → '1.0'，单位由总大小定：不到 1 MB 的用 KB */
export function sizeText({ done, total }) {
  const mb = (total || done) >= 1e6;
  const n = (bytes) => (mb ? (bytes / 1e6).toFixed(1) : String(Math.round(bytes / 1e3)));
  return `${n(done)}${total ? ` / ${n(total)}` : ''} ${mb ? 'MB' : 'KB'}`;
}
