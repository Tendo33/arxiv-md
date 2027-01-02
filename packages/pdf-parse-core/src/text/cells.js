// 认表格用的小工具：把一行切成几截、分列、接上换行的单元格。按字距分的表（tables.js）和画了线的表（ruled.js）都用。

import { joinUrl, urlGoesOn } from './links.js';
import { unmarked } from './scripts.js';

export const end = (it) => it.x + (it.w || 0);
export const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] || 0;

/** 一行里挨着的片段连成一截，空出半个多字就断开 */
export function runsOf(line) {
  const runs = [];
  for (const it of line.items.filter((x) => x.str.trim()).sort((a, b) => a.x - b.x)) {
    const last = runs.at(-1);
    if (last && it.x - last.x1 < Math.max(it.size, last.size) * 0.62) { last.items.push(it); last.x1 = Math.max(last.x1, end(it)); last.size = Math.max(last.size, it.size); } else runs.push({ x0: it.x, x1: end(it), size: it.size, items: [it] });
  }
  return runs;
}

export function textOf(items) {
  let text = '';
  let at = null;
  for (const it of [...items].sort((a, b) => a.x - b.x)) {
    if (at !== null && it.x - at > it.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
    text += it.str;
    at = end(it);
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** 这一行大多数字的字号和基线：认单元格里的上标、下标用 */
export function baseOf(items) {
  const most = (of, list) => { const by = new Map(); for (const it of list) by.set(of(it), (by.get(of(it)) || 0) + it.str.trim().length); return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; };
  const size = most((it) => Math.round(it.size * 2) / 2, items);
  return { size, y: most((it) => it.y, items.filter((it) => Math.abs(it.size - size) < 0.5)) };
}

/** 同一行里的格子不一定一样高（两行的表头旁边，一行的格子居中）：格子里有正常大小的字，就用它自己的基线 */
export function cellBase(items, line) {
  const own = baseOf(items);
  return own.size >= line.size * 0.95 && own.size <= line.size * 1.05 ? { ...line, y: own.y } : line;
}

/** 各行共同空出来的竖条把表格分成几列 */
export function columnsOf(lines) {
  const counts = lines.map((l) => l.runs.length).filter((n) => n > 1).sort((a, b) => a - b);
  const many = counts[Math.floor(counts.length * 0.7)];
  const rows = lines.filter((l) => l.runs.length > 1);
  const even = rows.filter((l) => l.runs.length >= many * 0.9);
  const full = even.length >= Math.max(3, rows.length * 0.4) ? even : rows.filter((l) => l.runs.length >= many * 0.6); // 格子最全的那些行说了算，横跨几列的表头不算
  const left = Math.floor(Math.min(...lines.flatMap((l) => l.runs.map((r) => r.x0))));
  const right = Math.ceil(Math.max(...lines.flatMap((l) => l.runs.map((r) => r.x1))));
  const cover = new Array(right - left + 1).fill(0);
  for (const l of full) for (const r of l.runs) for (let x = Math.round(r.x0) - left; x < Math.round(r.x1) - left; x += 1) cover[x] += 1;
  const open = Math.floor(full.length * 0.08);
  const wide = median(lines.map((l) => l.size)) * 0.4;
  const cols = [];
  let cur = null;
  let empty = 0;
  for (let x = 0; x < cover.length; x += 1) {
    if (cover[x] > open) { if (!cur || empty >= wide) { cur = { x0: x + left, x1: x + left + 1 }; cols.push(cur); } cur.x1 = x + left + 1; empty = 0; } else empty += 1;
  }
  // 别的行里有一格落在空处：那里还有一列
  for (const r of rows.filter((l) => !full.includes(l)).flatMap((l) => l.runs)) if (!cols.some((c) => r.x0 < c.x1 + 1 && r.x1 > c.x0 - 1)) cols.push({ x0: r.x0, x1: r.x1 });
  // 只有一个数的行，数在所有列的右边：合并几行写的 p 值，也是一列
  const last = Math.max(...cols.map((c) => c.x1));
  const aside = lines.filter((l) => l.runs.length === 1 && l.runs[0].x0 > last + wide && /^[<>＜＞≤≥=~]?\s*\d[\d.,]*\s?\S{0,2}$/.test(textOf(l.runs[0].items))).map((l) => l.runs[0]);
  if (aside.length) cols.push({ x0: Math.min(...aside.map((r) => r.x0)), x1: Math.max(...aside.map((r) => r.x1)) });
  return cols.sort((a, b) => a.x0 - b.x0);
}

export const NUMERIC = /^[-−–+]?[\d.,]+(?:\s?[×x%±].*)?$/;

/** 数，或者「✓」「+」「★」这样单独一个记号 */
export const isValue = (c) => NUMERIC.test(unmarked(c)) || /^[^\p{L}\p{P}]\p{Ll}?$/u.test(unmarked(c));

/** 一个数，或者「55 (58%)」「0.14 (0.1–1.45)」这样的：上下都是，就是两行 */
export const isCount = (c) => isValue(c) || /^[<>~≤≥−–-]?\d[\d.,/]*\s*(?:%|[([±]|$)/.test(unmarked(c));

export const MAYBE_HYPHEN = '\u00ad'; // 跟在连字符后面：这里换过行，连字符是断词加的还是本来就有的，等看了全文再定

/** 接上单元格里换的行；行末断开的词合回去，「HLA-」下面的「DRB1」、「1.00–」下面的「6.00」中间不加空格 */
export function joinCell(a, b) {
  if (!a || !b) return a || b;
  if (urlGoesOn(a, b)) return joinUrl(a, b);
  if (/\p{Ll}[-‐]$/u.test(a) && /^\p{Ll}/u.test(b)) return a + MAYBE_HYPHEN + b;
  return a + (/[\p{L}\p{N})][-‐–]$/u.test(a) && /^[\p{L}\p{N}]/u.test(b) ? '' : ' ') + b;
}
