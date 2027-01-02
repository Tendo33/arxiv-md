// 字母头上、脚下的符号：PDF 常常把它和字母分开存，直接连起来「Schölkopf」就成了「Sch¨olkopf」，「ŵ」成了「wˆ」。
// 符号和它的字母在页面上是叠着的：按位置找到那个字母，合成一个字。找不到就原样留着。

import { MATH_FONT } from './formulas.js';

const MARKS = { '¯': '\u0304', '˜': '\u0303', 'ˆ': '\u0302', '´': '\u0301', '`': '\u0300', '¨': '\u0308', '˙': '\u0307', '˘': '\u0306', 'ˇ': '\u030c', '˝': '\u030b', '˚': '\u030a', '¸': '\u0327', '˛': '\u0328' };
const SPACING = '¯˜ˆ´`¨˙˘ˇ˝˚¸˛';
const ALONE = new RegExp(`^\\s*([${SPACING}]|[\\u0300-\\u0337])\\s*$`, 'u');
const LAST = new RegExp(`^(.*?)(\\s*)([${SPACING}])$`, 'su');
const LETTER = /\p{L}/u;

// 字体宽度报得不准时会落到隔壁的字上：「Vélez」的撇不会在 l 上，没有点的 ı 总是在等它的符号
const USUAL = { '\u0301': /[aeiouyncszr]/i, '\u0300': /[aeiou]/i, '\u0308': /[aeiouy]/i, '\u0327': /[cstgklnr]/i, '\u0328': /[aeiu]/i, '\u030c': /[cszrengdtl]/i, '\u0306': /[agiu]/i };

const end = (it) => it.x + (it.w || 0);
const joined = (letter, mark) => `${/[\u0301\u0300\u0308\u0302\u0303\u0304\u0306\u030c]/.test(mark) ? { ı: 'i', ȷ: 'j' }[letter] || letter : letter}${mark}`.normalize('NFC');

/** 符号在横坐标 x：这个片段里叠着它的是第几个字。长片段只认头尾两个字，中间的估不准 */
function letterAt(it, x) {
  const chars = [...it.str];
  const inked = chars.findIndex((c) => c.trim());
  if (inked < 0) return -1;
  const place = Math.max(0, Math.min(chars.length - 1, Math.floor(((x - it.x) / (it.w || 1)) * chars.length)));
  const at = chars.length <= 3 ? place : place <= 1 ? inked : place >= chars.length - 2 ? chars.length - 1 : -1;
  return at >= 0 && LETTER.test(chars[at]) ? at : -1;
}

/** 单词里的符号：落在不该戴它的字上，就看左右紧挨着的那个字 */
function moveToUsual(spot, items, mark) {
  const it = items[spot.k];
  const chars = [...it.str];
  const touching = (o) => o?.str?.trim() && Math.abs(o.y - it.y) < it.size * 0.2;
  const near = [{ k: spot.k, at: spot.at - 1 }, { k: spot.k, at: spot.at + 1 }].filter((n) => chars[n.at]);
  if (!spot.at) { const k = items.findIndex((o) => touching(o) && o !== it && Math.abs(end(o) - it.x) < it.size * 0.15); if (k >= 0) near.unshift({ k, at: [...items[k].str].length - 1 }); }
  if (spot.at === chars.length - 1) { const k = items.findIndex((o) => touching(o) && o !== it && Math.abs(o.x - end(it)) < it.size * 0.15); if (k >= 0) near.push({ k, at: 0 }); }
  const letters = near.map((n) => ({ ...n, c: [...items[n.k].str][n.at] })).filter((n) => LETTER.test(n.c));
  const own = chars[spot.at];
  if (!letters.length || own === 'ı' || MATH_FONT.test(it.font || '') || !/\p{Script=Latin}/u.test(own)) return;
  const better = (/[\u0300-\u0308]/.test(mark) && letters.find((n) => n.c === 'ı')) || (USUAL[mark] && !USUAL[mark].test(own) && letters.find((n) => USUAL[mark].test(n.c)));
  if (better) Object.assign(spot, { k: better.k, at: better.at });
}

/** @param {object[]} items 一页的文字片段 */
export function withAccents(items) {
  const out = items.map((it) => it);
  const marked = (i, at, mark, from) => {
    const chars = [...out[i].str];
    chars[at] = joined(chars[at], mark);
    // 符号来自公式字体：下面这一个字母也是公式里的
    const font = chars.length === 1 && MATH_FONT.test(from.font || '') && !/EX|Ext/i.test(from.font) ? from.font : out[i].font;
    out[i] = { ...out[i], str: chars.join(''), font };
  };
  for (const [i, it] of items.entries()) {
    if (!it || typeof it.str !== 'string') continue;
    const [, sign] = ALONE.exec(it.str) || [];
    if (sign) {
      if (sign === '\u0338' || sign === '\u0337') continue;
      const x = it.x + (MARKS[sign] ? (it.w || 0) / 2 : 0);
      const [best] = out.flatMap((o, k) => {
        if (k === i || !o || !o.str?.trim() || Math.abs(o.y - it.y) > it.size * 0.5 || o.size > it.size * 1.6 || o.size < it.size * 0.85 || x < o.x - it.size * 0.05 || x > end(o) + it.size * (MARKS[sign] ? 0.25 : 0.1)) return []; // 斜体字母的帽子偏右
        const at = letterAt(o, Math.min(x, end(o)));
        return at < 0 ? [] : [{ k, at, far: Math.abs(o.y - it.y) + Math.max(0, x - end(o)) - (k === i + 1 && MARKS[sign] ? it.size : 0) }]; // TeX 先写符号，紧接着写它的字母;
      }).sort((a, b) => a.far - b.far);
      if (!best) continue;
      moveToUsual(best, out, MARKS[sign] || sign);
      marked(best.k, best.at, MARKS[sign] || sign, it);
      out[i] = null;
      // 旁边的空白是给符号让的位置：和字母叠着，或者根本没有宽度
      const base = out[best.k];
      for (const k of [i - 1, i + 1]) {
        const o = out[k];
        if (o && o.str === ' ' && Math.abs(o.y - base.y) < 1 && ((o.x > base.x - 0.1 && o.x < end(base) - 0.1) || (Math.abs(o.x - end(base)) < 1 && o.w < it.size * 0.12))) out[k] = null;
      }
      continue;
    }
    const [, before, space, last] = LAST.exec(it.str) || [];
    if (!last) continue;
    // 「Basakşehı˙r」：没有点的 ı 加上点
    if (last === '˙' && before.endsWith('ı')) { out[i] = { ...out[i], str: `${out[i].str.slice(0, -2)}i` }; continue; }
    const k = items.findIndex((o, j) => j > i && j < i + 4 && o?.str?.trim());
    const next = out[k];
    if (!next || Math.abs(next.y - it.y) > it.size * 0.5 || next.x > end(it) + it.size * 0.05 || next.x < end(it) - it.size * 1.2 || !LETTER.test(next.str[0])) continue;
    // 「Kami ´nska」：空的那一点是给符号让的位置，不是词间的空格
    const inside = LETTER.test(before.at(-1) || '') && /^\p{Ll}/u.test(next.str) && joined(next.str[0], MARKS[last]).length === 1;
    marked(k, 0, MARKS[last], it);
    const str = `${out[i].str.slice(0, out[i].str.length - space.length - 1)}${inside ? '' : space}`;
    out[i] = { ...out[i], str, w: Math.max(0, next.x - it.x) };
  }
  // 「X ̅」：自己带着组合符号的，中间不留空
  return out.filter(Boolean).map((it) => (typeof it.str === 'string' && /\p{L} +\p{M}/u.test(it.str) ? { ...it, str: it.str.replace(/(\p{L}) +(?=\p{M})/gu, '$1') } : it));
}
