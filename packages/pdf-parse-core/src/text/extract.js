// pdf.js 文档 → layout.js 需要的文字片段。打开文档时要带 fontExtraProperties，否则拿不到字体真名，粗体都认不出来。pdf.js 由调用方传入：扩展里用到才加载，测试里是 mock。
import { unicodeOf } from './symbols.js';

export const MAX_FAST_PAGES = 300;

// TeX 的粗体：NimbusRomNo9L-Medi、CMBX10、*-Bd；其他：Bold / Black / Heavy / Semibold / Demi
const BOLD_FONT = /bold|black|heavy|semibold|demi|-medi\b|medium|cmbx|\bbx\d|-bd\b|,bd\b/i;

/** 让一让：pdf.js 和页面在同一个线程里，不让的话「取消」要等全部读完才收得到。setTimeout 在后台标签页里会被拖到一秒一次 */
export const breathe = () => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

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
    try { await page.getOperatorList(); fontsReady = true; } catch { /* 忽略 */ }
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
    for (const it of tc.items || []) {
      if (!it || typeof it.str !== 'string' || !it.transform) continue;
      const [a, b, c, d, e, f] = it.transform;
      // 旋转的文字（页边的 arXiv 编号、水印、竖排表头）不是正文
      if (Math.abs(b) > Math.abs(a) * 0.2 || Math.abs(c) > Math.abs(d) * 0.2) continue;
      const size = Math.hypot(c, d) || it.height || 0;
      const font = realName(it.fontName);
      items.push({ str: unicodeOf(it.str), x: e, y: f, w: it.width || 0, size, bold: BOLD_FONT.test(font), font });
    }
    pages.push({ width: viewport.width, height: viewport.height, items });
    if (page.cleanup) page.cleanup();
    onPage?.(i, n);
  }
  return pages;
}
