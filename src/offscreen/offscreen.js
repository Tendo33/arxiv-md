import { initOffscreenDownload } from '../utils/offscreen-download.js';
import { PDF_CHANNEL } from '../utils/pdf-channel.js';

/** pdf.js 很大，要读 PDF 时才装进来 */
let loading = null;
const loadReader = () => (loading ||= new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = 'pdf-text.js';
  script.onload = () => resolve(globalThis.__arxivMdReadPdf);
  script.onerror = () => { loading = null; reject(new Error('pdf-text.js did not load')); };
  document.head.append(script);
}));

function initPdfReader() {
  const channel = new BroadcastChannel(PDF_CHANNEL);
  const stops = new Map();
  channel.onmessage = async ({ data: { type, id, url } }) => {
    if (type === 'stop') stops.get(id)?.abort();
    if (type !== 'read') return;
    const stop = new AbortController();
    stops.set(id, stop);
    const tell = (kind) => (done, total) => channel.postMessage({ type: kind, id, done, total });
    try {
      const read = await loadReader();
      channel.postMessage({ type: 'done', id, result: await read(url, { signal: stop.signal, onBytes: tell('bytes'), onPage: tell('page') }) });
    } catch (error) {
      channel.postMessage({ type: 'failed', id, code: typeof error?.code === 'string' ? error.code : 'pdf_parse' });
    } finally {
      stops.delete(id);
    }
  };
}

initPdfReader(); // 先接好这个：后台收到 ready 就会来要
initOffscreenDownload();
