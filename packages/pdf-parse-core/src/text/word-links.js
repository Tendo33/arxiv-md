// 正文里盖在字上的链接（「our code」「Multimedia Appendix 3」）：PDF 里点得开，读成文字就只剩字。这里把地址写回那几个字上。
import { plainUrl } from './ref-links.js';

// 每篇都有的：版权、作者主页、排版软件、更新检查
const NOISE = /^https?:\/\/(?:www\.)?(?:crossmark\.crossref\.org|creativecommons\.org|(?:\w+\.)?orcid\.org|w3\.org|renderx\.com)\b/i;
const ADDRESS = /https?:|www\.|\bdoi\b|\b10\.\d{4,9}\/|@|[\p{L}\d]\.(?:com|org|net|edu|gov|io|ai|cn|uk|html?|pdf)\b/iu;
const LONGEST = 160;
const CONTEXT = 16;

/** 一个链接盖住的词，和同一行里它前面的字。一个词盖住一半以上才算 */
function wordsUnder(items, { x0, y0, x1, y1 }) {
  const line = items.filter((it) => it.w > 0 && it.y + it.size * 0.3 >= y0 - 1 && it.y + it.size * 0.3 <= y1 + 1).sort((a, b) => a.x - b.x);
  // 有的文件把折行的链接框成一整块，连旁边的字也框进去了，分不清是哪几个字
  if (y1 - y0 > Math.max(0, ...line.filter((it) => it.x < x1 && it.x + it.w > x0).map((it) => it.size)) * 1.9) return null;
  const words = [];
  let end = -Infinity;
  for (const it of line) {
    const step = it.w / it.str.length;
    [...it.str.matchAll(/\S+/g)].forEach(({ 0: text, index }) => {
      const from = it.x + index * step;
      const to = from + text.length * step;
      const covered = Math.min(to, x1) - Math.max(from, x0) > (to - from) * 0.5;
      if (words.length && from - end < it.size * 0.1 && words.at(-1).covered === covered) words.at(-1).text += text;
      else words.push({ text, covered, apart: from - end > it.size * 3 });
      end = to;
    });
  }
  const first = words.findIndex((w) => w.covered);
  if (first < 0) return null;
  let start = first;
  while (start > 0 && !words[start].apart) start -= 1;
  return { text: words.filter((w) => w.covered).map((w) => w.text).join(''), before: words.slice(start, first).map((w) => w.text).join('').slice(-CONTEXT) };
}

/** 一个链接折成几行，或者在同一行里断开，是挨着的几个框 */
function phrases(page) {
  const all = [];
  let last = null;
  for (const link of page.links) {
    const words = NOISE.test(link.url) ? null : wordsUnder(page.items, link);
    if (!words) { last = null; continue; }
    const lower = last && last.y0 - link.y0;
    if (last?.url === link.url && (Math.abs(lower) < 2 ? link.x0 >= last.x1 - 2 && link.x0 - last.x1 < (link.y1 - link.y0) * 2 : lower > 0 && lower < (link.y1 - link.y0) * 2.5)) {
      all.at(-1).forms = all.at(-1).forms.flatMap((form) => (/\p{L}[-‐]$/u.test(form) ? [form + words.text, form.slice(0, -1) + words.text] : [form + words.text]));
    } else all.push({ url: link.url, before: words.before, forms: [words.text] });
    last = link;
  }
  return all.filter(({ forms: [text] }) => text.length <= LONGEST && /\p{L}{2}/u.test(text) && !ADDRESS.test(text));
}

/** 去掉空格和标记的文字，和每个字原来的位置 */
function flatten(text) {
  const flat = { text: '', at: [] };
  for (const { 0: char, index } of text.matchAll(/<\/?su[bp]>|\*\*|\s|./gsu)) {
    if (char.length > 2 || char === '**' || /\s/.test(char)) continue;
    for (let i = 0; i < char.length; i += 1) flat.at.push(index + i);
    flat.text += char;
  }
  return flat;
}

function places(flats, needle, skip) {
  const found = [];
  for (const { flat, holder } of flats) for (let i = flat.text.indexOf(needle); i >= 0; i = flat.text.indexOf(needle, i + 1)) found.push({ holder, start: flat.at[i + skip], end: flat.at[i + needle.length - 1] + 1 });
  return found;
}

/** 括号、句号不算在链接里：「(online supplemental file 2).」 */
function trimmed(text, start, end) {
  let [a, b] = [start, end];
  const pairs = () => { const part = text.slice(a, b); return part.split('(').length - part.split(')').length; };
  while (b > a && (/[\s.,;:]/.test(text[b - 1]) || (text[b - 1] === ')' && pairs() < 0))) b -= 1;
  while (a < b && text[a] === '(' && (pairs() > 0 || text[b - 1] === ')')) { if (text[b - 1] === ')' && pairs() === 0) b -= 1; a += 1; }
  return [a, b];
}

const written = (words, url) => {
  const inner = /^\[[^[\]]*\]$/.test(words) ? words.slice(1, -1) : words.replace(/[[\]]/g, '\\$&');
  return `[${inner}](${plainUrl(url).replace(/(?:%7B%7D|\{\})+$/i, '').replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)})`;
};

/**
 * 找得到、又只有一处，才写；拿不准的保持原样
 * @param {{ page: number, last: number, get: () => string, set: (text: string) => void }[]} holders 段落、图注、表格的格子
 * @param {{ items: object[], links?: object[] }[]} pages
 */
export function linkWords(holders, pages) {
  const marks = new Map();
  pages.forEach((page, i) => {
    const links = page.links?.length ? phrases(page) : [];
    if (!links.length) return;
    const flats = holders.filter((h) => h.page <= i && i <= h.last).map((holder) => ({ holder, flat: flatten(holder.get()) }));
    for (const { url, before, forms } of links) {
      let found = before ? forms.flatMap((form) => places(flats, before + form, before.length)) : [];
      if (!found.length) found = forms.flatMap((form) => places(flats, form, 0));
      if (found.length === 1) marks.set(found[0].holder, [...(marks.get(found[0].holder) || []), { ...found[0], url }]);
    }
  });
  for (const [holder, list] of marks) {
    let text = holder.get();
    let from = Infinity;
    for (const { url, ...found } of list.sort((a, b) => b.start - a.start)) {
      // 「Li E¹」：链接连单位的角标也盖住了，只写在名字上
      const mark = /\s*<sup>[^<]*$/.exec(text.slice(found.start, found.end))?.[0].length || 0;
      const [start, end] = trimmed(text, found.start, found.end - mark);
      const words = text.slice(start, end);
      if (end > from || /\*\*|<\/?su[bp]>|\]\(/.test(words)) continue;
      text = text.slice(0, start) + written(words, url) + text.slice(end);
      from = start;
    }
    holder.set(text);
  }
}
