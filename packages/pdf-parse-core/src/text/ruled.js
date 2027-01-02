// 画了线的表格：线说明表格到哪里为止、哪几行字是同一格、列在哪里断开。没画线、或者线说明不了的，返回 null，照旧按字的位置猜（tables.js）。

import { baseOf, cellBase, columnsOf, end, isCount, joinCell, median, runsOf, textOf } from './cells.js';
import { scripted } from './scripts.js';

const wordsIn = (text) => (text.match(/\p{L}{2,}/gu) || []).length;

/** 同一高度的横线段归在一起；首尾相接的连成一条 */
function levelsOf(rules) {
  const levels = [];
  for (const r of rules.filter((x) => x.y1 - x.y0 < 1 && x.x1 - x.x0 >= 6).sort((a, b) => b.y0 - a.y0)) {
    const last = levels.at(-1);
    if (last && last.y - r.y0 < 1.6) last.parts.push(r); else levels.push({ y: r.y0, parts: [r] });
  }
  return levels.map(({ y, parts }) => {
    const spans = [];
    for (const r of parts.sort((a, b) => a.x0 - b.x0)) {
      const last = spans.at(-1);
      if (last && r.x0 - last.x1 < 4) last.x1 = Math.max(last.x1, r.x1); else spans.push({ x0: r.x0, x1: r.x1 });
    }
    return { y, parts, spans };
  });
}

/** 从表注走到最靠近的长横线，再沿着一样宽的线走到头 */
function regionOf(p, caption, side, { linesOf, isCaption }) {
  const down = side === 'below';
  const levels = levelsOf(p.rules);
  if (!down) levels.reverse();
  const past = (y) => (down ? caption.y - y > 0 : y - caption.y > caption.size * 0.6);
  const near = levels.filter((l) => past(l.y) && Math.abs(caption.y - l.y) < caption.size * 9);
  const textIn = (x0, x1, ya, yb) => p.items.filter((it) => it.str.trim() && it.x >= x0 - 3 && end(it) <= x1 + 3 && it.y > Math.min(ya, yb) + 0.5 && it.y < Math.max(ya, yb) - 0.5);
  for (const first of near) {
    const edge = first.spans.find((s) => s.x1 - s.x0 > 90 && s.x0 < caption.x1 && s.x1 > caption.x0);
    if (!edge) continue;
    const { x0, x1 } = edge;
    const width = x1 - x0;
    // 表注和第一条线之间只能是表注自己换的行
    const between = linesOf(textIn(x0, x1, caption.y, first.y));
    if (between.some((l) => runsOf(l).length > 2 || (l.y !== caption.y && isCaption(textOf(l.items))))) return null;
    const got = [];
    for (const l of levels.slice(levels.indexOf(first))) {
      const spans = l.spans.filter((s) => s.x0 >= x0 - 4 && s.x1 <= x1 + 4);
      const beyond = l.spans.some((s) => (s.x0 < x0 - 4 && s.x1 > x0 + 4) || (s.x1 > x1 + 4 && s.x0 < x1 - 4));
      if (!spans.length || beyond) { if (beyond) break; continue; }
      if (got.length) {
        const text = linesOf(textIn(x0, x1, got.at(-1).y, l.y)).map((t) => ({ text: textOf(t.items), runs: runsOf(t) }));
        if (text.some((t) => isCaption(t.text))) break;
        // 一栏正文，或者从页面中间分开、几乎写满的两栏正文
        const mid = p.width / 2;
        const prose = text.filter((t) => wordsIn(t.text) >= 6 && t.runs.reduce((n, r) => n + r.x1 - r.x0, 0) > width * 0.8
          && (t.runs.length === 1 || (width > p.width * 0.7 && !t.runs.some((r) => r.x0 < mid && r.x1 > mid))));
        if (prose.length >= 3 && prose.length > text.length * 0.5) break;
      }
      got.push({ y: l.y, parts: l.parts.filter((s) => s.x0 >= x0 - 4 && s.x1 <= x1 + 4), spans, full: spans.reduce((n, s) => n + s.x1 - s.x0, 0) > width * 0.92 });
    }
    while (got.length && !got.at(-1).full) got.pop();
    if (got.length < 2) continue;
    // 一样宽的短线比整线还多：是旁边另一张窄一些的表
    const short = got.filter((l) => !l.full);
    const beside = p.items.some((it) => it.str.trim() && it.x >= x0 - 3 && end(it) <= x1 + 3 && it.y < Math.max(got[0].y, got.at(-1).y) && it.y > Math.min(got[0].y, got.at(-1).y)
      && short.length && (end(it) < short[0].spans[0].x0 || it.x > short[0].spans.at(-1).x1));
    if (!beside && short.length > got.length - short.length && short.every((l) => Math.abs(l.spans[0].x0 - short[0].spans[0].x0) < 2 && Math.abs(l.spans.at(-1).x1 - short[0].spans.at(-1).x1) < 2)) continue;
    if (!down) got.reverse();
    const lines = linesOf(textIn(x0, x1, got[0].y, got.at(-1).y)).sort((a, b) => b.y - a.y).map((l) => ({ ...l, runs: runsOf(l) })).filter((l) => l.runs.length);
    return lines.length ? { x0, x1, levels: got, lines } : null;
  }
  return null;
}

/** 列：竖线，或者每格一段的横线接头的地方。有的格子里还分着几列，就不算数 */
function columnsByRule({ x0, x1, levels, lines }, rules) {
  const top = levels[0].y;
  const bottom = levels.at(-1).y;
  const marks = [];
  const mark = (x, weight) => { if (x < x0 + 5 || x > x1 - 5) return; const m = marks.find((o) => Math.abs(o.x - x) < 2.5); if (m) m.n += weight; else marks.push({ x, n: weight }); };
  const full = levels.filter((l) => l.full);
  for (const l of full) for (const x of new Set(l.parts.map((s) => Math.round(s.x0)))) mark(x, 1 / full.length);
  for (const r of rules) if (r.x1 - r.x0 < 1 && r.y1 > bottom && r.y0 < top) mark(r.x0, (Math.min(r.y1, top) - Math.max(r.y0, bottom)) / (top - bottom));
  const edges = marks.filter((m) => m.n >= 0.5).map((m) => m.x).sort((a, b) => a - b);
  if (!edges.length) return null;
  const crossing = lines.filter((l) => l.items.some((it) => edges.some((x) => it.x < x - 2 && end(it) > x + 2))).length;
  if (crossing > lines.length * 0.2) return null;
  const cols = [x0 - 3, ...edges].map((x, i) => ({ x0: x, x1: edges[i] ?? x1 + 3 }));
  const inner = (c) => ({ x0: c.x0 + 3, x1: c.x1 - 3 }); // 字会往线外探出一两点
  const split = cols.some((c) => {
    const inside = lines.map((l) => l.runs.filter((r) => (r.x0 + r.x1) / 2 > c.x0 && (r.x0 + r.x1) / 2 < c.x1).length).filter(Boolean);
    return inside.length >= 3 && inside.filter((n) => n > 1).length > inside.length * 0.25;
  });
  return split ? null : cols.map(inner);
}

const columnAt = (cols, a, b) => {
  let best = 0;
  let most = -Infinity;
  cols.forEach((c, i) => { const n = Math.min(b, c.x1) - Math.max(a, c.x0); if (n > most) { most = n; best = i; } });
  return best;
};

/** 两条整线之间的字：一格一格。中间的短线只切开它盖住的那几列，别的列是上下合并的格子 */
function bandRows(lines, cuts, cols) {
  const rows = Array.from({ length: cuts.length + 1 }, () => cols.map(() => ''));
  for (const l of lines) {
    const base = baseOf(l.items);
    const cells = cols.map(() => []);
    for (const run of l.runs) {
      const at = run.items.map((it) => columnAt(cols, it.x, end(it)));
      if (new Set(at).size > 1 && run.items.every((it, i) => end(it) <= cols[at[i]].x1 + 3)) run.items.forEach((it, i) => cells[at[i]].push(it));
      else cells[columnAt(cols, run.x0, run.x1)].push(...run.items);
    }
    cells.forEach((items, k) => {
      if (!items.length) return;
      const mid = (cols[k].x0 + cols[k].x1) / 2;
      let row = 0;
      cuts.forEach((c, i) => { if (c.y > l.y && c.spans.some((s) => s.x0 < mid && s.x1 > mid)) row = i + 1; });
      rows[row][k] = joinCell(rows[row][k], scripted([...items].sort((a, b) => a.x - b.x), cellBase(items, base)));
    });
  }
  return rows.filter((r) => r.some(Boolean));
}

/** 这几行字各是一行，不是一格换的行：同一列上下都是数，或者大多数行每一格都写着 */
function severalRows(lines, cols) {
  const filled = lines.map((l) => { const cells = cols.map(() => []); for (const r of l.runs) cells[columnAt(cols, r.x0, r.x1)].push(...r.items); return cells.map((c) => textOf(c)); });
  const number = (c) => isCount(c) || /^[\d.,%\s]+$/.test(c);
  const values = cols.some((_, k) => filled.slice(1).some((c, i) => c[k] && filled[i][k] && number(c[k]) && number(filled[i][k])));
  const later = filled.slice(1).flat().filter(Boolean);
  if (!values && later.filter((c) => /^\p{Ll}/u.test(c)).length >= later.length * 0.35) return false; // 好几列都是折了行的长句子
  return values || (filled.length > 2 && filled.filter((c) => c.filter(Boolean).length >= Math.max(2, cols.length * 0.75)).length > filled.length * 0.6);
}

/** 短线只框出几个格子（底色标出显著的数），不是分行的线：没被切开的那一列里，同一段上下叠着三个以上的数 */
function boxedCells(lines, cuts, cols) {
  return cols.some((c, k) => {
    const mid = (c.x0 + c.x1) / 2;
    const mine = cuts.filter((t) => t.spans.some((s) => s.x0 < mid && s.x1 > mid));
    const counts = new Map();
    for (const l of lines) {
      const text = textOf(l.runs.filter((r) => columnAt(cols, r.x0, r.x1) === k).flatMap((r) => r.items));
      const part = mine.filter((t) => t.y > l.y).length;
      if (text && isCount(text)) counts.set(part, (counts.get(part) || 0) + 1);
    }
    return [...counts.values()].some((n) => n >= 3);
  });
}

/** 表头有两行，下面一行写得更全：上面那行横跨几列，是另一行；不然就是一格换的行 */
function headRows({ lines, cuts }, cols) {
  if (cuts.length || lines.length < 2) return bandRows(lines, cuts, cols);
  const rows = lines.map((l) => bandRows([l], [], cols)[0]);
  const filled = (r) => r.filter(Boolean).length;
  const at = rows.findIndex((r, i) => i && filled(r) >= filled(rows[i - 1]) + 2);
  return at > 0 ? [...bandRows(lines.slice(0, at), [], cols), ...bandRows(lines.slice(at), [], cols)] : bandRows(lines, [], cols);
}

/** 第一列大多空着、上下又不都是数：一格写了好几行的长句子 */
const firstEmpty = (lines, cols) => lines.length > 3 && lines.filter((l) => columnAt(cols, l.runs[0].x0, l.runs[0].x1) > 0).length >= lines.length * 0.6
  && !lines.slice(1).some((l, i) => l.runs.some((r) => isCount(textOf(r.items)) && lines[i].runs.some((o) => Math.abs(o.x0 - r.x0) < 6 && isCount(textOf(o.items)))));

/** 两条线之间其实有几行：行与行的空比行内的大，新的一行又写了好几格 */
function apart(lines, cols) {
  const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y);
  const usual = median(gaps);
  const out = [[lines[0]]];
  lines.slice(1).forEach((l, i) => {
    const filled = new Set(l.runs.map((r) => columnAt(cols, r.x0, r.x1))).size;
    if (gaps[i] > usual * 1.12 && gaps[i] > l.size && filled >= Math.max(2, cols.length * 0.5)) out.push([l]); else out.at(-1).push(l);
  });
  return out;
}

/**
 * 两条线之间其实是几行（「Before」「After」、「Female」「Male」），组名和 p 值写在中间、管着这几行：
 * grouped：只认一个组名、每行又有自己的名字的。
 * 有两列叠着数，或者一列叠着数、旁边一列在同样的高度写着各自的名字。折行的字、中间的字归第一行；看不出来的返回 null
 */
function stacked(lines, cols, grouped = false) {
  if (lines.length < 2 || lines.length > 16) return null;
  const at = lines.map((l) => bandRows([l], [], cols)[0] || cols.map(() => ''));
  const number = (c) => /^[-−–<>]?\d[\d.,]*\s*(%|\(|$)/.test(c);
  const columns = cols.map((_, k) => at.map((r, i) => (number(r[k]) ? i : -1)).filter((i) => i >= 0));
  const main = columns.filter((c) => c.length > 1).sort((a, b) => b.length - a.length)[0];
  if (!main) return null;
  const own = (k) => at.every((r, i) => Boolean(r[k]) === main.includes(i)) && main.every((m) => !/^[\p{Ll}(]/u.test(at[m][k]));
  const named = cols.some((_, k) => own(k) && main.every((m) => !number(at[m][k]))) && !own(0) && (at.some((r, i) => r[0] && !main.includes(i)) || (at.some((r) => r[0]) && at.filter((r) => r[0]).length < main.length));
  const numbers = main.length <= 3 && columns.filter((c) => c.join() === main.join()).length >= 2;
  if (!named && !numbers) return null;
  if (grouped && !(named && at.filter((r) => r[0]).length === 1)) return null;
  return main.map((n, i) => cols.map((_, k) => {
    if (own(k)) return at[n][k];
    return i ? '' : at.reduce((text, r) => joinCell(text, r[k]), '');
  }));
}

/** @returns {{ weak: boolean, table: string[][], lines: object[] } | null} */
export function ruledTable(p, caption, side, deps) {
  if (!p.rules?.length) return null;
  const region = regionOf(p, caption, side, deps);
  if (!region) return null;
  const { lines, levels } = region;
  const full = levels.filter((l) => l.full);
  const drawn = columnsByRule(region, p.rules);
  const below = lines.filter((l) => full.length > 2 && l.y < full[1].y);
  const byText = [lines, below].filter((list) => list.some((l) => l.runs.length > 1)).map(columnsOf);
  const cols = drawn || byText.sort((a, b) => b.length - a.length)[0] || [];
  if (cols.length < 2 || cols.length > 30) return null;
  const bands = full.slice(1).map((l, i) => ({
    lines: lines.filter((t) => t.y < full[i].y && t.y > l.y),
    cuts: levels.filter((c) => !c.full && c.y < full[i].y - 2 && c.y > l.y + 2),
  })).filter((b) => b.lines.length);
  const body = bands.slice(1);
  const mixed = body.filter((b) => b.lines.length > 1 && !b.cuts.length && severalRows(b.lines, cols) && !stacked(b.lines, cols, true)).length; // 一组名字管着几行的，线照样分了组
  const pieces = (b) => (drawn && !b.cuts.length ? apart(b.lines, cols) : [b.lines]);
  const cut = (b) => b.cuts.length > 0 && b.cuts.length >= b.lines.length * 0.2; // 格子之间的短线够密：一行一条
  const byLine = body.reduce((n, b) => n + b.cuts.length + 1, 0) < 3 || mixed > body.length * 0.25; // 线只分了几大段，不是一行一条
  const table = bands.flatMap((b, i) => {
    if (i === 0 && bands.length > 1) return headRows(b, cols);
    const rows = !byLine && !b.cuts.length && stacked(b.lines, cols);
    if (rows) return rows;
    if (b.cuts.length && boxedCells(b.lines, b.cuts, cols)) return deps.gridOf(b.lines, cols) || bandRows(b.lines, b.cuts, cols);
    if (!byLine && !(b.lines.length > 1 && !b.cuts.length && severalRows(b.lines, cols))) return pieces(b).flatMap((list) => bandRows(list, b.cuts, cols));
    if (cut(b)) return bandRows(b.lines, b.cuts, cols);
    if (drawn && firstEmpty(b.lines, cols)) return pieces(b).flatMap((list) => bandRows(list, [], cols));
    return deps.gridOf(b.lines, cols) || bandRows(b.lines, b.cuts, cols);
  });
  const width = Math.max(...table.map((r) => r.length));
  const several = table.filter((r) => r.filter(Boolean).length > 1).length;
  if (table.length < 2 || several < 2 || (!drawn && several < table.length * 0.4)) return null;
  return { weak: byLine && !drawn, headOnly: bands.length === 1, drawn: Boolean(drawn), table: table.map((r) => [...r, ...Array(width - r.length).fill('')]), lines };
}
