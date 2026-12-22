/** 把 Markdown 里的在线图片下载下来，链接改成 images/NN-name.ext；下载失败的保留在线链接 */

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

/**
 * @param {string} markdown
 * @param {{ fetchImpl?: typeof fetch, onProgress?: (done: number, total: number) => void }} [options]
 * @returns {Promise<{ markdown: string, images: { filename: string, data: Uint8Array }[], failed: number }>}
 */
export async function localizeImages(markdown, { fetchImpl = (...args) => fetch(...args), onProgress = () => {} } = {}) {
  const urls = [...new Set([...markdown.matchAll(LINK)].map((m) => m[2] || m[4]))];
  const saved = new Map();
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < urls.length) {
      const index = next++;
      const url = urls[index];
      try {
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit' });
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
  return {
    markdown: markdown.replace(LINK, (match, md, mdUrl, img, imgUrl) => {
      const file = saved.get(mdUrl || imgUrl);
      return file ? `${md || img}${IMAGE_DIR}/${file.filename}` : match;
    }),
    images: urls.filter((url) => saved.has(url)).map((url) => saved.get(url)),
    failed: urls.length - saved.size,
  };
}
