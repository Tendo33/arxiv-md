// 读 PDF 的文字：只有论文没有网页版时才装进后台的隐藏页（pdf.js 约 1 MB，不放进 background.js）。
// 直接从 arXiv 下载，在本机读文字层，不发给任何第三方服务。
// legacy：普通版要用 Chrome 145 前后才有的函数，更早的浏览器里每一份 PDF 都会读不出来
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { extractPages } from '@pdf-core/text/extract';
import { layoutPdfText } from '@pdf-core/text/layout';

globalThis.pdfjsWorker = pdfjsWorker; // 不另开 worker：隐藏页里没有别的事要做

export const MAX_BYTES = 80 * 1000 * 1000;
export const TIMEOUT_MS = 120000;

const failure = (code) => Object.assign(new Error(code), { code });

async function download(url, signal, onBytes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop, { once: true });
  try {
    const response = await fetch(url, { credentials: 'omit', signal: controller.signal });
    if (!response.ok) throw failure(response.status === 404 ? 'pdf_missing' : 'pdf_http');
    const total = response.headers.get('content-encoding') ? 0 : Number(response.headers.get('content-length')) || 0;
    if (total > MAX_BYTES) throw failure('pdf_too_large');
    const parts = [];
    let done = 0;
    const reader = response.body.getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      parts.push(next.value);
      done += next.value.byteLength;
      if (done > MAX_BYTES) { controller.abort(); throw failure('pdf_too_large'); }
      onBytes(done, done > total ? 0 : total);
    }
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== '%PDF') throw failure('pdf_not_pdf');
    return bytes;
  } catch (error) {
    if (signal.aborted) throw failure('canceled');
    if (error.code && typeof error.code === 'string') throw error;
    throw failure(controller.signal.aborted ? 'pdf_timeout' : 'pdf_network');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

/** @returns {Promise<{ markdown: string, pages: number, read: number }>} read：读了前几页，太长的 PDF 不会全读 */
export async function readPdfText(url, { signal, onBytes, onPage }) {
  const data = await download(url, signal, onBytes);
  // 不执行 PDF 里的脚本、不用 eval 编译字体；要字体真名（fontExtraProperties）才认得出粗体小标题
  const task = pdfjs.getDocument({ data, isEvalSupported: false, enableScripting: false, disableFontFace: true, fontExtraProperties: true, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const text = layoutPdfText(await extractPages(pdf, { signal, onPage }));
    // 扫描版没有文字层：每页不到 100 个字就当没有
    if (text.chars < Math.max(200, text.pages * 100)) throw failure('pdf_no_text');
    return { markdown: text.markdown, pages: pdf.numPages, read: text.pages };
  } catch (error) {
    if (signal.aborted) throw failure('canceled');
    throw typeof error.code === 'string' ? error : failure('pdf_parse');
  } finally {
    task.destroy();
  }
}

globalThis.__arxivMdReadPdf = readPdfText;
