/** arXiv API（Atom）→ 元数据。不依赖 DOM：内容脚本、后台 Service Worker 和 to-md-mcp 都用它 */
import { extractArxivId } from '../utils/helpers.js';

/** arXiv API 的查询地址 */
export function arxivApiUrl(arxivId) {
  return `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`;
}

/** 新式 ID（YYMM.NNNNN）可直接推出提交年份，API 不可用时用作兜底 */
export function yearFromArxivId(arxivId) {
  const match = /^(\d{2})(\d{2})\.\d{4,5}/.exec(String(arxivId || ''));
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return 2000 + Number(match[1]);
}

const XML_ENTITIES = { lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&' };

function xmlText(raw) {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, dec, name) => {
      if (name) return XML_ENTITIES[name.toLowerCase()];
      return String.fromCodePoint(parseInt(hex || dec, hex ? 16 : 10));
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseArxivAtom(xml) {
  const entry = /<entry\b[^>]*>([\s\S]*?)<\/entry>/i.exec(String(xml || ''))?.[1];
  if (!entry) throw new Error('No entry found in API response');
  const field = (name) => xmlText(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(entry)?.[1]);
  const arxivId = extractArxivId(field('id'));
  // 查不到的 ID 也会返回一个 entry，但标题是 Error、id 指向错误说明页
  if (!arxivId) throw new Error(`arXiv API: ${field('summary') || 'paper not found'}`);
  const published = /^(\d{4})-/.exec(field('published'));
  return {
    arxivId,
    title: field('title'),
    authors: Array.from(entry.matchAll(/<author\b[^>]*>\s*<name\b[^>]*>([\s\S]*?)<\/name>/gi), (m) => xmlText(m[1])).filter(Boolean),
    abstract: field('summary'),
    year: published ? Number(published[1]) : null,
    subjects: Array.from(entry.matchAll(/<category\b[^>]*\bterm\s*=\s*["']([^"']+)["']/gi), (m) => xmlText(m[1])),
    pdfUrl: `https://arxiv.org/pdf/${arxivId}.pdf`,
    source: 'api',
  };
}
