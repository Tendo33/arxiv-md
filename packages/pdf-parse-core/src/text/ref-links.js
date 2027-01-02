// PDF 里的文献常带着看不见的链接：点「[CrossRef]」或者刊名就去那篇文章。读成文字时链接就没了，这里把它接回那条文献。

const DOI = /^https?:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/\S+)$/i;
const PUBMED = /^https?:\/\/(?:www\.)?(?:pubmed\.ncbi\.nlm\.nih\.gov\/\d|ncbi\.nlm\.nih\.gov\/(?:pubmed|entrez)\b)/i;
const PMC = /^https?:\/\/(?:(?:www\.)?ncbi\.nlm\.nih\.gov\/pmc\/|pmc\.ncbi\.nlm\.nih\.gov\/|(?:www\.)?europepmc\.org\/)/i;
/** 文献后面印着的去处，和它该去哪种网址 */
const NAMES = [
  [/\[Cross-? ?Ref\]/gi, (url) => DOI.test(url)],
  [/\[PubMed\]|\[Medline(?:: ?\d+)?\]/gi, (url) => PUBMED.test(url)],
  [/\[PMC free article\]/gi, (url) => PMC.test(url)],
  [/\[FREE Full text\]/gi, (url) => !DOI.test(url) && !PUBMED.test(url)],
];
const GATE = /^https?:\/\/(?:refhub|linkinghub)\.elsevier\.com\//i; // 出版商自己的中转地址，看不出是哪一篇
const ADDRESS = /https?:\/\/|www\.|\bdoi\b|\b10\.\d{4,9}\//i;

/** 同一个 DOI 有好几种写法，写成一种 */
export function plainUrl(url) {
  const doi = url.match(DOI)?.[1];
  if (!doi) return url;
  let name = doi;
  try { name = decodeURIComponent(doi); } catch { /* 本来就没有编码 */ }
  return `https://doi.org/${name.replace(/[\s<>"%]/g, encodeURIComponent)}`;
}

/**
 * 每个链接盖在哪一行上，就归哪条文献
 * @param {{ lines: object[] }[]} refs
 * @param {{ links?: { url: string, x0: number, y0: number, x1: number, y1: number }[] }[]} pages 和每行的 page 对应
 * @returns {Map<object, string[]>}
 */
export function linksOfRefs(refs, pages) {
  const found = new Map();
  const lines = refs.flatMap((ref) => ref.lines.map((line) => ({ ref, line })));
  for (const [i, { links = [] }] of pages.entries()) {
    const here = links.length ? lines.filter(({ line }) => line.page === i) : [];
    for (const { url, x0, y0, x1, y1 } of here.length ? links : []) {
      const middle = (y0 + y1) / 2;
      const off = ({ line }) => Math.abs(line.y + line.size * 0.3 - middle);
      const near = here.filter((each) => Math.min(x1, each.line.x1) - Math.max(x0, each.line.x0) > (x1 - x0) * 0.5 && off(each) < each.line.size);
      if (!near.length) continue;
      const { ref } = near.reduce((a, b) => (off(b) < off(a) ? b : a));
      const clean = plainUrl(url);
      const mine = found.get(ref) || [];
      if (!mine.includes(clean)) found.set(ref, [...mine, clean]);
    }
  }
  return found;
}

/** 印着去处的，去处变成链接；什么网址都没印的，DOI 写在最后，和网页存的笔记一样 */
export function withLinks(text, urls) {
  const left = [...urls];
  let out = text;
  for (const [name, fits] of NAMES) {
    out = out.replace(name, (printed) => {
      const at = left.findIndex(fits);
      if (at < 0) return printed;
      const [url] = left.splice(at, 1);
      return `${printed.replace(/- ?(?=Ref)/i, '')}(${url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)})`;
    });
  }
  if (out !== text || ADDRESS.test(text)) return out;
  const dois = left.filter((url) => DOI.test(url));
  const other = left.filter((url) => !DOI.test(url) && !GATE.test(url));
  // 一条里有两个不同的 DOI：分条分错了，或者说的不是这一篇，不猜
  const [url, more] = dois.length ? dois : other;
  return url && !more ? `${text} ${url}` : out;
}

// 一条文献最后的去处：「[FREE Full text](…) [doi: 10.…] [Medline: 123](…)」「[CrossRef](…) [PubMed](…)」「doi: 10.…」
const LINKED = '(?:\\(https?:[^()\\s]*\\))?';
const PLACE = `\\[(?:CrossRef|PubMed(?: Central)?|PMC free article|FREE Full text|Medline(?:: ?\\d+)?|doi: ?10\\.\\d{4,9}/[^\\]]+)\\]${LINKED}`;
const TAIL = new RegExp(`(?:(?:^|\\s+)(?:${PLACE}\\.?|https?://\\S+|(?:doi:? ?)?10\\.\\d{4,9}/\\S{3,}))+$`, 'i');

/** 写成一种：「https://doi.org/10.… PMID: 123」。能点，也短；同一篇的其他去处不重复写。没有 DOI 的，留下能找到它的那一个 */
export function plainTail(text) {
  const tail = TAIL.exec(text)?.[0].trim();
  if (!tail) return text;
  const named = Array.from(tail.matchAll(/(?<![\w/.(])(?:doi:? ?)?(10\.\d{4,9}\/[^\]]*?)(?=\]|\s*$)/gi), ([, doi]) => doi);
  const urls = Array.from(tail.matchAll(/https?:[^()\s]*(?:\([^()\s]*\)[^()\s]*)*/g), ([url]) => plainUrl(url));
  const printed = urls.filter((url) => tail.includes(` ${url}`) || tail.startsWith(url)); // 本来就写着的网址
  const dois = new Set(urls.filter((url) => DOI.test(url)).map((url) => url.toLowerCase()));
  const [whole, ...others] = new Set(named.map((doi) => plainUrl(`https://doi.org/${doi.replace(/\s+/g, '').replace(/[‐‑–]/g, '-').replace(/[.,;]$/, '')}`)));
  if (whole?.endsWith('-')) return text; // 印到一半就断了
  for (const doi of [whole, ...others]) if (doi) dois.add(doi.toLowerCase());
  if (dois.size > 1) return text; // 两个不同的 DOI：不知道哪个是这一篇
  const doi = whole || urls.find((url) => DOI.test(url));
  const pmid = tail.match(/Medline: ?(\d+)/i)?.[1] || urls.filter((url) => PUBMED.test(url)).map((url) => url.match(/(?:\/pubmed\/|nih\.gov\/|list_uids=)(\d+)/)?.[1]).find(Boolean);
  const other = doi ? printed.filter((url) => !DOI.test(url)) : urls.filter((url) => !PUBMED.test(url));
  const places = [doi || (pmid && !other.length ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : ''), ...new Set(other), pmid && (doi || other.length) ? `PMID: ${pmid}` : ''].filter(Boolean);
  return places.length ? `${text.slice(0, text.length - tail.length)}${places.join(' ')}` : text;
}

/** 印着的网址被排版打散了（「h t t ps : // d o i. org/10…」），链接里有完整的：把中间的空格去掉 */
export function mendUrls(text, urls) {
  if (!/\s/.test(text)) return text;
  let out = text;
  let flat = null; // 去掉空格的文字，和每个字原来的位置
  for (const bare of urls) {
    if (!flat) {
      flat = { text: '', at: [] };
      for (let i = 0; i < out.length; i += 1) if (!/\s/.test(out[i])) { flat.text += out[i]; flat.at.push(i); }
    }
    for (let from = flat.text.indexOf(bare); from >= 0; from = flat ? flat.text.indexOf(bare, from + bare.length) : -1) {
      const start = from - (flat.text.slice(Math.max(0, from - 8), from).match(/https?:\/\/$/i)?.[0].length || 0);
      const [a, b] = [flat.at[start], flat.at[from + bare.length - 1] + 1];
      const printed = out.slice(a, b);
      if (!/\s/.test(printed)) continue;
      out = out.slice(0, a) + printed.replace(/\s/g, '') + out.slice(b);
      flat = null;
    }
  }
  return out;
}

/** 整篇的链接，去掉 https://，长的在前：短的常是长的开头 */
export const bareUrls = (pages) => [...new Set(pages.flatMap(({ links = [] }) => links.map(({ url }) => url.replace(/^https?:\/\//i, '').replace(/\/$/, ''))))]
  .filter((url) => url.length >= 10).sort((a, b) => b.length - a.length);
