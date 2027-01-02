/** 每格都是长句的表：一格折成好几行，行与行之间只有更宽一点的空白。按每一列自己的行距找出这些空白，一段空白之间是一行 */

import { end, isCount, joinCell, median, textOf } from './cells.js';
import { scripted } from './scripts.js';

const BULLET = /^[•▪◦‣●∙]$/;

/** 一格里的字：大字先排成行，角标跟着挨着它的那一行走 */
function linesIn(items, size) {
  const small = (it) => it.size < size * 0.9;
  const lines = [];
  for (const it of items.filter((o) => !small(o)).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((l) => Math.abs(l.y - it.y) <= size * 0.45);
    if (line) line.items.push(it); else lines.push({ y: it.y, items: [it] });
  }
  for (const it of items.filter(small)) {
    const beside = (l) => l.items.some((o) => it.x - end(o) < size * 0.8 && o.x - end(it) < size * 0.8);
    const near = lines.filter((l) => Math.abs(l.y - it.y) < size * 0.8).sort((a, b) => beside(b) - beside(a) || Math.abs(a.y - it.y) - Math.abs(b.y - it.y))[0];
    if (near) near.items.push(it); else lines.push({ y: it.y, items: [it] });
  }
  return lines.sort((a, b) => b.y - a.y).map((l) => ({ ...l, items: l.items.sort((a, b) => a.x - b.x) }));
}

/** 一格里两行字之间的距离：各列里反复出现的最小的那个 */
function leadingOf(columns, size) {
  const gaps = columns.flatMap((lines) => lines.slice(1).map((l, i) => lines[i].y - l.y)).filter((g) => g > size * 0.9);
  const near = (g) => gaps.filter((o) => Math.abs(o - g) <= 0.4).length;
  return gaps.sort((a, b) => a - b).find((g) => near(g) >= Math.max(3, gaps.length * 0.15)) || 0;
}

/** 只有圆点的一列并到右边那一列 */
export function withoutBullets(cols, lines) {
  const runs = lines.flatMap((l) => l.runs);
  const out = cols.map((c) => ({ ...c }));
  for (let i = out.length - 2; i >= 0; i -= 1) {
    const inside = runs.filter((r) => r.x0 < out[i].x1 && r.x1 > out[i].x0 && r.x1 - r.x0 < r.size * 1.5);
    const marks = inside.filter((r) => BULLET.test(textOf(r.items))).length;
    if (marks >= 2 && marks >= inside.length * 0.8 && out[i].x1 - out[i].x0 < 12) { out[i + 1].x0 = out[i].x0; out.splice(i, 1); }
  }
  return out;
}

/** 挨得近也是新的一行：每一格都另起一句；或者上面只有第一列写着组名，别的列从这里才开始（上下居中的不算） */
function splitAt(band, leading) {
  const ys = [...new Set(band.flatMap((c) => c.map((l) => l.y)))].sort((a, b) => b - a);
  const lineAt = (c, y) => c.find((l) => l.y - y < 1 && y - l.y < leading * 0.4);
  const middle = (c) => (c[0].y + c.at(-1).y) / 2;
  const others = band.slice(1).filter((c) => c.length);
  const centred = band[0].length > 0 && others.some((c) => Math.abs(middle(c) - middle(band[0])) < leading * 0.3);
  const cuts = ys.slice(1).filter((y) => {
    if (ys[0] - y < leading * 0.5) return false; // 就是第一行，各列的字高低差一点
    const here = band.map((c) => lineAt(c, y)?.text);
    if (band.length > 2 && here.every((t) => t && /^[\p{Lu}\d]/u.test(t))) return true;
    return !centred && here[0] && /^[\p{Lu}\d]/u.test(here[0]) && here.filter(Boolean).length > 1 && others.every((c) => c[0].y <= y + 1);
  });
  const own = cuts.filter((y, i) => !i || cuts[i - 1] - y > leading * 0.5);
  if (!own.length) return [band];
  const part = (y) => own.filter((c) => y <= c + 1).length;
  return [0, ...own].map((_, i) => band.map((c) => c.filter((l) => part(l.y) === i)));
}

/**
 * @param {object[][][]} rows 一行字一行，每格是片段
 * @param {number} size 表格的字号
 * @returns {string[][] | null} 看不出是这种表就是 null
 */
export function wrappedRows(rows, size) {
  const width = rows[0].length;
  const columns = Array.from({ length: width }, (_, k) => linesIn(rows.flatMap((r) => r[k]), size));
  const leading = leadingOf(columns, size);
  if (!leading) return null;
  const ys = columns.flat().map((l) => l.y).sort((a, b) => b - a);
  const starts = [ys[0], ...ys.filter((y, i) => i && ys[i - 1] - y > leading * 1.15)];
  if (starts.length < (width > 3 && rows.length > 8 ? 2 : 3)) return null;
  const at = (y) => starts.findLastIndex((s) => y <= s + 0.01);
  const loose = starts.map(() => columns.map(() => []));
  columns.forEach((lines, k) => lines.forEach((l) => loose[at(l.y)][k].push({ y: l.y, text: textOf(l.items), items: l.items })));
  const bands = loose.flatMap((b) => splitAt(b, leading)).filter((b) => b.some((c) => c.length));
  // 一段里其实有好几行：上下都是数，或者好几格同时另起一句
  const tall = bands.filter((b) => b.some((c) => c.length > 1));
  if (tall.length < Math.max(2, bands.length * 0.3)) return null;
  const texts = bands.flat(2).map((l) => l.text);
  if (texts.filter((t) => /^[^\p{L}]*\d/u.test(t) || t.length < 4).length > texts.length * 0.5) return null; // 一张数表
  const pairs = bands.flatMap((b) => b.flatMap((c) => c.slice(1).map((l, i) => [c[i].text, l.text])));
  if (pairs.filter(([a, b]) => isCount(a) && isCount(b)).length > pairs.length * 0.06) return null;
  const later = tall.flatMap((b) => [...new Set(b.flatMap((c) => c.slice(1).map((l) => l.y)))].map((y) => b.map((c) => c.find((l, i) => i && Math.abs(l.y - y) < 1)?.text).filter(Boolean)));
  const own = later.filter((cells) => cells.length > 1 && cells.every((c) => /^[\p{Lu}\d]/u.test(c))).length;
  if (own > later.length * 0.25) return null;
  const textAt = (c) => c.reduce((text, l) => joinCell(text, scripted(l.items, { size, y: median(l.items.filter((it) => it.size >= size * 0.9).map((it) => it.y)) || l.y })), '');
  return bands.map((b) => b.map(textAt));
}
