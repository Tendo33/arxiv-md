// arXiv 的列表页、搜索结果页、作者页：认出来，并读出上面的论文
import { extractArxivId } from './arxiv-ids';

const LIST_PATH = /^\/(?:list|search|a|catchup)(?:\/|$)/;

/** 是论文列表页就返回去掉锚点的网址，否则返回空字符串 */
export function paperListUrl(url) {
  try {
    const { protocol, host, pathname, search } = new URL(url);
    if (pathname.startsWith('/search') && !search) return ''; // 还没搜，只有一张表单
    return protocol === 'https:' && host === 'arxiv.org' && LIST_PATH.test(pathname) ? `https://arxiv.org${pathname}${search}` : '';
  } catch {
    return '';
  }
}

const clean = (node, label) => String(node?.textContent || '').replace(/\s+/g, ' ').trim().replace(label, '').trim();

/**
 * 列表页是 <dt> 编号 + <dd> 题录，搜索结果是 li.arxiv-result；作者页的每一对外面多包一层 div。
 * @returns {{ id: string, title: string, authors: string, noHtml: boolean }[]} 去重，保持页面上的顺序
 */
export function readPaperList(doc) {
  const papers = new Map();
  // 列表页会列出每篇有哪些格式；搜索结果页和有些作者页一篇都不列 HTML，那就无从知道
  const listsHtml = Boolean(doc.querySelector('dl dt a[href*="/html/"]'));
  for (const row of doc.querySelectorAll('dl dt, li.arxiv-result')) {
    const result = row.tagName === 'LI';
    const id = extractArxivId(row.querySelector('a[href*="/abs/"]')?.getAttribute('href')?.replace(/^\/abs\//, 'https://arxiv.org/abs/'));
    if (!id || papers.has(id)) continue;
    let info = row;
    if (!result) do { info = info.nextElementSibling; } while (info && info.tagName !== 'DD' && info.tagName !== 'DT');
    papers.set(id, {
      id,
      title: clean(info?.querySelector(result ? 'p.title' : '.list-title'), /^Title:/) || `arXiv:${id}`,
      authors: clean(info?.querySelector(result ? 'p.authors' : '.list-authors'), /^Authors?:/).replace(/ ,/g, ','),
      noHtml: !result && listsHtml && Boolean(row.querySelector('a[href*="/pdf/"]')) && !row.querySelector('a[href*="/html/"]'),
    });
  }
  return [...papers.values()];
}
