// pdf.js 文档 → layout.js 需要的文字片段。打开文档时要带 fontExtraProperties，否则拿不到字体真名，粗体都认不出来。pdf.js 由调用方传入：扩展里用到才加载，测试里是 mock。
import { rulesOf } from './rules.js';
import { unicodeOf } from './symbols.js';

export const MAX_FAST_PAGES = 300;

// TeX 的粗体：NimbusRomNo9L-Medi、CMBX10、*-Bd；其他：Bold / Black / Heavy / Semibold / Demi。
// 期刊的：HelveticaNeueLTStd-BdCn（BMJ）、MuseoSans-700（Frontiers）、AdvOT5d4a5f24.B（Wiley）
export const BOLD_FONT = /bold|black|heavy|semibold|demi|-medi\b|medium|cmbx|\bbx\d|[-,]bd(?:cn|ex)?o?\b|-[6-9]00(?:italic)?$|\.BI?$/i;

const inkOf = (items) => items.reduce((n, it) => n + it.str.replace(/\s/g, '').length, 0);

/** 让一让：pdf.js 和页面在同一个线程里，不让的话「取消」要等全部读完才收得到。setTimeout 在后台标签页里会被拖到一秒一次 */
export const breathe = () => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

/** 横着排的页转正：线跟着字一起转 */
const turnRule = (r, side, width, height) => (side === 'up'
  ? { x0: r.y0, x1: r.y1, y0: width - r.x1, y1: width - r.x0 }
  : { x0: height - r.y1, x1: height - r.y0, y0: r.x0, y1: r.x1 });

/**
 * @param {object} pdf pdf.js 的 PDFDocumentProxy
 * @param {{ maxPages?: number, signal?: AbortSignal, onPage?: (done: number, total: number) => void }} [options]
 * @returns {Promise<{width:number, height:number, items:object[]}[]>}
 */
export async function extractPages(pdf, { maxPages = MAX_FAST_PAGES, signal, onPage } = {}) {
  const n = Math.min(pdf.numPages, maxPages);
  const pages = [];
  for (let i = 1; i <= n; i++) {
    await breathe();
    if (signal?.aborted) throw Object.assign(new Error('canceled'), { code: 'canceled' });
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    // 字体真名（判断粗体）要等操作列表解析完才在 commonObjs 里；拿不到就不判断粗体
    let fontsReady = false;
    let rules = [];
    try { const ops = await page.getOperatorList(); fontsReady = true; rules = rulesOf(ops); } catch { /* 忽略 */ }
    const fonts = new Map();
    const realName = (fontName) => {
      if (!fontsReady || !fontName) return '';
      if (!fonts.has(fontName)) {
        // 同一个字体在每页可能各嵌一份子集，名字前面的「ABCDEF+」不同
        try { const f = page.commonObjs.get(fontName); fonts.set(fontName, String(f?.name || f?.loadedName || '').replace(/^[A-Z]{6}\+/, '')); } catch { fonts.set(fontName, ''); }
      }
      return fonts.get(fontName);
    };
    const items = [];
    const sideways = { up: [], down: [] };
    const [, , rawWidth, rawHeight] = page.view || [0, 0, viewport.width, viewport.height];
    for (const it of tc.items || []) {
      if (!it || typeof it.str !== 'string' || !it.transform) continue;
      const [a, b, c, d, e, f] = it.transform;
      const turned = Math.abs(b) > Math.abs(a) * 0.2 || Math.abs(c) > Math.abs(d) * 0.2;
      const size = Math.hypot(c, d) || it.height || 0;
      const font = realName(it.fontName);
      const item = { str: unicodeOf(it.str), x: e, y: f, w: it.width || 0, size, bold: BOLD_FONT.test(font), font };
      if (!turned) items.push(item);
      else if (Math.abs(a) < Math.abs(b) * 0.1) (b > 0 ? sideways.up : sideways.down).push(b > 0 ? { ...item, x: f, y: rawWidth - e } : { ...item, x: rawHeight - f, y: e });
    }
    let links = [];
    try { links = (await page.getAnnotations()).filter((a) => a.url && /^https?:/i.test(a.url) && a.rect).map(({ url, rect: [x0, y0, x1, y1] }) => ({ url, x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) })); } catch { /* 没有链接也照常读 */ }
    pages.push({ width: viewport.width, height: viewport.height, number: i, items, rules, links });
    // 横着排的整页表格：转正了单独当一页读。页边的 arXiv 编号、水印、图里竖着的坐标名字数少，不是正文，不要
    for (const [side, list] of Object.entries(sideways)) {
      const n = inkOf(list);
      if (n >= 1000 || (n >= 200 && n > inkOf(items))) pages.push({ width: rawHeight, height: rawWidth, number: i, items: list, rules: rules.map((r) => turnRule(r, side, rawWidth, rawHeight)) });
    }
    if (page.cleanup) page.cleanup();
    onPage?.(i, n);
  }
  return pages;
}
