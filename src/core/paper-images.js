/** 把 Markdown 里的在线图片下载下来，链接改成 images/NN-name.ext；下载失败的保留在线链接。直接画在网页上的图从论文 HTML 里取，存成 SVG */
import { DRAWING_LINK, drawingsAt } from './drawing-links';
import { drawingsOf } from './paper-drawings-svg';

export const IMAGE_DIR = 'images';
const CONCURRENCY = 3; // 对 arXiv 保持克制
const TIMEOUT_MS = 20000;
const TYPE_EXT = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp',
};
const LINK = /(!\[(?:(?!\]\().)*\]\()(https?:\/\/[^)\s]+)(?=[)\s])|(<img\b[^>]*?\bsrc=")(https?:\/\/[^"]+)(?=")/g;

function stemOf(url) {
  let base = '';
  try { base = decodeURIComponent(new URL(url).pathname.split('/').pop()); } catch { /* 用默认名 */ }
  return base.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'image';
}

/** 画里嵌的照片：SVG 当图片显示时不会再去取外面的文件，得放进来 */
async function embedImages(svg, sources, page, fetchImpl, limit) {
  let out = svg;
  for (const src of new Set(sources)) {
    try {
      const response = await fetchImpl(new URL(src, page).href, { signal: limit(), credentials: 'omit' });
      const type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!response.ok || !TYPE_EXT[type]) continue;
      const bytes = new Uint8Array(await response.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      out = out.replaceAll(`src="${src.replace(/&/g, '&amp;')}"`, `src="data:${type};base64,${btoa(text)}"`);
    } catch { /* 少一张小照片，线和字还在 */ }
  }
  return out;
}

/** 论文里 id 指的那几张图，嵌的照片也放进去：id → 一张张 SVG。取不到的不在里面 */
export async function loadDrawings(page, ids, { fetchImpl = (...args) => fetch(...args), fetchPaper = fetchImpl, limit = () => AbortSignal.timeout(TIMEOUT_MS) } = {}) {
  const response = await fetchPaper(page);
  const html = response.ok ? await response.text() : '';
  const all = {};
  for (const id of new Set(ids)) {
    const found = html ? drawingsOf(html, id) : [];
    if (found.length) all[id] = await Promise.all(found.map(({ svg, images }) => embedImages(svg, images, page, fetchImpl, limit)));
  }
  return all;
}

/**
 * @param {string} markdown
 * @param {{ fetchImpl?: typeof fetch, fetchPaper?: typeof fetch, onProgress?: (done: number, total: number) => void, signal?: AbortSignal }} [options]
 * @returns {Promise<{ markdown: string, images: { filename: string, data: Uint8Array }[], failed: number }>}
 */
export async function localizeImages(markdown, { fetchImpl = (...args) => fetch(...args), fetchPaper = fetchImpl, onProgress = () => {}, signal } = {}) {
  const limit = () => (signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS));
  const drawn = [...new Set([...markdown.matchAll(DRAWING_LINK)].map((m) => `${m[2]}#${m[3]}`))];
  const urls = [...new Set([...markdown.matchAll(LINK)].map((m) => m[2] || m[4])), ...drawn];
  const drawings = new Map();
  const papers = new Map();
  const saved = new Map();
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < urls.length && !signal?.aborted) {
      const index = next++;
      const url = urls[index];
      try {
        if (index >= urls.length - drawn.length) {
          const [page, id] = url.split('#');
          if (!papers.has(page)) papers.set(page, fetchPaper(page).then(async (response) => ({ ok: response.ok, text: await response.text() })));
          const fetched = papers.get(page).then(({ ok, text }) => ({ ok, text: async () => text }));
          const found = (await loadDrawings(page, [id], { fetchImpl, fetchPaper: () => fetched, limit }))[id] || [];
          const files = found.map((svg, i) => ({
            filename: `${String(index + 1).padStart(2, '0')}-${stemOf(`https://x/${id}.svg`)}${i ? `-${i + 1}` : ''}.svg`,
            data: new TextEncoder().encode(svg),
          }));
          if (files.length) drawings.set(url, files);
          done += 1;
          onProgress(done, urls.length);
          continue;
        }
        const response = await fetchImpl(url, { signal: limit(), credentials: 'omit' });
        const ext = TYPE_EXT[String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()];
        if (response.ok && ext) {
          const filename = `${String(index + 1).padStart(2, '0')}-${stemOf(url)}.${ext}`;
          saved.set(url, { filename, data: new Uint8Array(await response.arrayBuffer()) });
        }
      } catch { /* 保留在线链接，计入 failed */ }
      done += 1;
      onProgress(done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  const links = new Map();
  for (const m of markdown.matchAll(DRAWING_LINK)) links.set(`${m[2]}#${m[3]}`, { nth: 0, all: (links.get(`${m[2]}#${m[3]}`)?.all || 0) + 1 });
  return {
    markdown: markdown.replace(LINK, (match, md, mdUrl, img, imgUrl) => {
      const file = saved.get(mdUrl || imgUrl);
      return file ? `${md || img}${IMAGE_DIR}/${file.filename}` : match;
    }).replace(DRAWING_LINK, (match, label, page, id) => {
      const url = `${page}#${id}`;
      const link = links.get(url);
      return drawingsAt(drawings.get(url) || [], link.nth++, link.all).map((file) => `![${label}](${IMAGE_DIR}/${file.filename})`).join(' ') || match;
    }),
    images: urls.flatMap((url) => saved.get(url) || drawings.get(url) || []),
    failed: urls.length - saved.size - drawings.size,
  };
}
