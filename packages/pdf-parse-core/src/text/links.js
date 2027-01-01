// 网址在 PDF 里常常是碎的：排版软件为了能换行，把它切成一字一段，每段前面塞一个没有宽度的空格；
// 或者在行末折断。这里判断一段字是不是还在网址里，在的话不加空格。

const OPEN = /(?:https?:?\/{0,2}|www\.|\bdoi\.org|\b10\.\d{4,9}(?:\/|$)|\bdoi:?\s*10\.\d{0,9}$)[^\s<>"“”]*$/i; // 结尾还在网址里（也算不带 https 的 DOI）
const START = /^["“(<[]*(?:https?:\/\/|www\.|doi\.org\/|10\.\d{4,9}\/)/i;
/** 网址后面的括号、逗号：到头了。「S1047-2797(01)」这样自己成对的括号不算 */
const closed = (s) => /[\]>,;]$/.test(s) || (s.endsWith(')') && s.split(')').length > s.split('(').length);
// 网址后面常跟的词，和下一条文献的开头（「4 Ioannidis」「12. Smith」）
const AFTER = /^(?:[([]?(?:accessed|available|published|retrieved|received|cited|archived|last|and|or|in|on|for|to|with|the|is|was|were|are|as|at|by|of|from|which|that|this|using|see|we|all|under|pmid|pmcid|medline|epub|doi)(?![\w/-])|\d{1,3}\.?\s+\p{Lu})/iu;

/** 网址还没完，换行后的这一段接着它 */
export function urlGoesOn(text, next) {
  const url = text.match(OPEN)?.[0];
  if (!url || closed(url)) return false;
  const first = next.match(/^\S+/)?.[0] || '';
  if (!/^[\p{L}\p{N}(/_%?=&~#.:-]/u.test(first) || START.test(first) || AFTER.test(next)) return false;
  if (/(?:^https?:?\/{0,2}|^www\.|doi\.org|(?:^|[\s/:])10\.\d*|[/_=?&%~#:-])$/i.test(url)) return true;
  if (/^[-_/=?&%][\p{L}\p{N}]/u.test(first)) return true;
  const bare = first.replace(/[.,;:)\]]+$/, '');
  if (/\.$/.test(url)) return /^[\p{Ll}\d]/u.test(first) ? /[\d./_-]/.test(bare) : /^[A-Z]*\d[\w.()-]*$/.test(bare);
  if (/\d/.test(bare)) return !/^(?:19|20)\d\d$/.test(bare);
  return /^[\p{Ll}\d]+[./_-]\S+$/u.test(bare) || /^(?:html?|pdf|aspx?|php|full|abstract)$/i.test(bare);
}

const REAL = /(?:news-room|wp-content|fact-sheets?|r-project|by-n[cd]|long-term|open-access)$/i;

/** 接上换了行的网址。行末的连字符：同一节里还有别的连字符（annurev-marine-010318）就是网址自己的，不然是排版加的（creativecom-mons.org） */
export function joinUrl(text, next, keep = false) {
  if (keep || !/\p{L}[-‐]$/u.test(text) || !/^\p{Ll}/u.test(next)) return text + next;
  const before = text.slice(0, -1).match(/[^\s/?=&]*$/)[0];
  const after = next.match(/^[^\s/?=&]*/)[0];
  const word = after.match(/^\p{L}+/u)[0];
  return /[-‐]/.test(before + after) || REAL.test(`${before}-${word}`) ? text + next : text.slice(0, -1) + next;
}

const apart = (a, b) => (Math.abs(a.y - b.y) < a.size * 0.1 ? Math.abs(b.x - a.x - (a.w || 0)) / a.size : Infinity);

/** 「 d」「 o」「 i」「.」「 o」「r」「g」：网址里的碎片，去掉开头没有宽度的空格，和中间很窄的空片段 */
export function closeLinks(page) {
  const all = (page.items || []).filter((it) => it?.str !== '');
  const items = [];
  // 从第 i 段起，挨着的几段去掉空格连起来是什么
  const ahead = (i) => {
    let s = (all[i].str || '').trim();
    for (let j = i + 1; j < all.length && s.length < 24 && !/\s/.test(s) && apart(all[j - 1], all[j]) < 0.08; j += 1) s += all[j].str.trim();
    return s;
  };
  let text = ''; // 到现在为止的网址；空的表示不在网址里
  let prev = null;
  for (let i = 0; i < all.length; i += 1) {
    const it = all[i];
    const str = it?.str || '';
    const piece = str.trim();
    const gap = prev ? apart(prev, it) : Infinity;
    if (text && !piece && all[i + 1]?.str.trim() && apart(prev, all[i + 1]) < 0.15 && !closed(text) && urlGoesOn(text, ahead(i + 1))) { prev = { ...prev, w: all[i + 1].x - prev.x }; continue; }
    if (text && gap === Infinity && !urlGoesOn(text, ahead(i))) text = '';
    let kept = it;
    if (text && gap < 0.08 && /^\s/.test(str)) {
      const more = /\s/.test(piece) ? /[/_:-]$/.test(text) || (!/\.$/.test(text) && /^\S*[\d/]/.test(piece)) : !/[.,;]$/.test(text) || !/^(?:\p{Lu}\p{Ll}+|\d{1,3}\.)$/u.test(piece);
      if (piece && more && !closed(text) && !AFTER.test(piece)) kept = { ...it, str: str.trimStart() }; else text = '';
    } else if (text && gap >= 0.08 && gap !== Infinity) text = '';
    items.push(kept);
    prev = it;
    if (text) { text += kept.str; if (/\s/.test(text)) text = text.match(OPEN)?.[0] || ''; continue; }
    // 网址从这一段开始？「h」「 t」「t」「 ps」要连着后面几段一起看
    const tail = str.match(/\S+$/)?.[0] || '';
    if (!/^["“(<[]*[hwd1]/i.test(tail)) continue;
    const more = all[i + 1] && apart(it, all[i + 1]) < 0.08 ? ahead(i + 1) : '';
    if (START.test(tail + more) || /^https?:/i.test(tail)) text = tail;
  }
  return { ...page, items };
}
