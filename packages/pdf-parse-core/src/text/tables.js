// PDF 里的表格：没有框线信息，只看字的位置。从「Table 1」这样的表注往下（或往上）找一行分成好几截的行，
// 再按各行共同空出来的竖条分列。分不出列的不硬凑，照旧当文字读。

import { scripted, unmarked } from './scripts.js';

export const TABLE_CAPTION = /^(?:(?:extended data|supplementary|supplemental) )?table\s+(?:[A-Z]?\.?\d+(?:\.\d+)?[A-Za-z]?|[IVX]+)(?![\w-])\s*([.:|]|$)?/i;
const ANY_CAPTION = /^(?:(?:extended data|supplementary|supplemental) )?(?:table|fig(?:ure)?\.?)\s+[A-Z]?\d+/i;
const EQUATION_NUMBER = /^\([A-Z]?\.?\d+(?:\.\d+)*[a-z]?\)$/;

const end = (it) => it.x + (it.w || 0);
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] || 0;

/** 一行里挨着的片段连成一截，空出半个多字就断开 */
function runsOf(line) {
  const runs = [];
  for (const it of line.items.filter((x) => x.str.trim()).sort((a, b) => a.x - b.x)) {
    const last = runs.at(-1);
    if (last && it.x - last.x1 < Math.max(it.size, last.size) * 0.62) { last.items.push(it); last.x1 = Math.max(last.x1, end(it)); last.size = Math.max(last.size, it.size); } else runs.push({ x0: it.x, x1: end(it), size: it.size, items: [it] });
  }
  return runs;
}

function textOf(items) {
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
function baseOf(items) {
  const most = (of, list) => { const by = new Map(); for (const it of list) by.set(of(it), (by.get(of(it)) || 0) + it.str.trim().length); return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; };
  const size = most((it) => Math.round(it.size * 2) / 2, items);
  return { size, y: most((it) => it.y, items.filter((it) => Math.abs(it.size - size) < 0.5)) };
}

/** pdf.js 把几列表头并成了一个片段（「R1-Zero R1-Dev1 R1-Dev2」）：词数正好等于跨过的列数、每列一个词，就分开。只跨两三列的可能真是一个合并的表头（Dev Set Accuracy），不动 */
function splitHeader(it, cols) {
  const under = cols.map((c, i) => [Math.min(end(it), c.x1) - Math.max(it.x, c.x0), i]).filter(([n]) => n > 0).map(([, i]) => i);
  const words = it.str.trim().split(/\s+/);
  return under.length >= 4 && words.length === under.length ? words.map((str, k) => ({ ...it, str, x: cols[under[k]].x0, w: cols[under[k]].x1 - cols[under[k]].x0 })) : [it];
}

const wordsIn = (text) => (text.match(/\p{L}{2,}/gu) || []).length;

/** 右边一列写的是长句子：前面还有别的格子，长的那一截又正好从上面某一列的左边写起 */
const longCell = (line, run, got) => line.runs.indexOf(run) > 0 && run.x0 - line.runs[line.runs.indexOf(run) - 1].x1 > line.size * 0.9
  && got.some((l) => l.runs.length > 1 && l.runs.slice(1).some((r) => Math.abs(r.x0 - run.x0) < 1));

/** 这一行是表格的一行、一句正文，还是看不出来（表格里的小标题、单元格换的行） */
function kindOf(line, { x0, x1, body }, got = []) {
  const left = got.length ? Math.min(...got.map((l) => l.runs[0].x0)) : Infinity;
  const { runs } = line;
  const width = x1 - x0;
  const text = textOf(line.items);
  if (ANY_CAPTION.test(text)) return 'caption';
  if (line.size > body * 1.12 && wordsIn(text)) return 'prose'; // 小标题
  if (runs.length === 1 && left > x0 - 1 && runs[0].x0 > left + line.size * 3 && runs[0].x0 > x0 + line.size * 3) return 'single'; // 靠里的一列换的行
  const gaps = runs.slice(1).map((r, i) => r.x0 - runs[i].x1);
  const long = runs.some((r) => r.x1 - r.x0 > width * 0.55 && wordsIn(textOf(r.items)) >= 6);
  if (got.length && runs.length > 1 && longCell(line, runs.at(-1), got)) return 'row';
  if (long || (wordsIn(text) >= 8 && Math.max(0, ...gaps) < line.size * 1.3)) return 'prose';
  if (runs.length < 2 || (runs.length === 2 && EQUATION_NUMBER.test(textOf(runs[1].items)))) return 'single';
  return 'row';
}

/** 右半边全是长句子，可每一行都和左边的格子在同一条线上，行距也跟着左边一会儿松一会儿紧：是表格的最后一列，不是旁边那一栏正文 */
function lastColumn(lines, isRight) {
  const yOf = (r) => r.items[0].y; // 自己的高度：两栏的字高低差一点也会算成同一行
  const right = lines.map((l) => ({ run: l.runs.find(isRight), rest: l.runs.filter((r) => !isRight(r)) })).filter((l) => l.run);
  const level = right.filter((l) => l.rest.some((r) => Math.abs(yOf(r) - yOf(l.run)) < 0.3));
  const loose = right.filter((l) => l.rest.length && !level.includes(l));
  const gaps = right.slice(1).map((l, i) => yOf(right[i].run) - yOf(l.run));
  const usual = median(gaps);
  const at = median(right.map((l) => l.run.x0));
  return right.length >= 4 && level.length >= right.length * 0.6 && loose.length <= right.length * 0.1
    && gaps.filter((g) => Math.abs(g - usual) > usual * 0.08).length >= gaps.length * 0.25
    && right.filter((l) => Math.abs(l.run.x0 - at) < 1).length >= right.length * 0.9;
}

/** 表头上面横跨几列的那一行（「Dev Set」）：不靠左边，只有几个字 */
const overhead = (line, { x0, x1 }) => line.runs[0].x0 > x0 + (x1 - x0) * 0.25 && wordsIn(textOf(line.items)) < 8;

/** 从表注往一个方向走，收下连着的表格行 */
function grow(lines, from, step, area) {
  const got = [];
  let held = [];
  let y = from.y;
  let skipped = 0;
  const gaps = [];
  for (let i = from.i + step; i >= 0 && i < lines.length; i += step) {
    const line = lines[i];
    const gap = Math.abs(y - line.y);
    const kind = kindOf(line, area, got);
    if (kind === 'caption') break;
    if (!got.length) {
      if (kind !== 'row') { // 表注自己的后几行；表格上面、表注和表格之间的说明
        skipped += 1;
        if (skipped > 12 || gap > Math.max(line.size, area.body) * (skipped === 1 ? 4 : 2.6)) break; // 表格字号小，和表注之间的空是按正文字号留的
        y = line.y;
        if (kind === 'single' && step > 0) held.push(line); else held = [];
        continue;
      }
      if (gap > line.size * 5) break;
      if (step < 0) held = [];
      got.push(...held.filter((h) => overhead(h, area)), line);
      held = [];
      y = line.y;
      continue;
    }
    if (kind === 'prose' || gap > Math.max(line.size * 2.6, median(gaps) * 2.4)) break;
    gaps.push(gap);
    y = line.y;
    if (kind === 'row') { got.push(...held, line); held = []; } else { held.push(line); if (held.length > 8) break; }
  }
  if (step > 0 && got.length > 1) { // 最后一行的单元格也可能换行
    const left = Math.min(...got.map((l) => l.runs[0].x0));
    for (const l of held) { if (l.runs[0].x0 < left + l.size * 3 || got.at(-1).y - l.y > l.size * 1.4) break; got.push(l); }
  }
  if (step < 0 && got.length > 1) for (const l of held) { if (!overhead(l, area) || l.y - got.at(-1).y > l.size * 1.6) break; got.push(l); }
  return { lines: step > 0 ? got : got.reverse(), rows: got.filter((l) => l.runs.length > 1).length };
}

/** 各行共同空出来的竖条把表格分成几列 */
function columnsOf(lines) {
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
  return cols.sort((a, b) => a.x0 - b.x0);
}

const NUMERIC = /^[-−–+]?[\d.,]+(?:\s?[×x%±].*)?$/;

/** 同一列上下都是数：是两行，不是一格换了行 */
const numbersUnder = (cells, above) => cells.some((c, k) => NUMERIC.test(unmarked(c)) && NUMERIC.test(unmarked(above[k])));

/** 数，或者「✓」「+」「★」这样单独一个记号 */
const isValue = (c) => NUMERIC.test(unmarked(c)) || /^[^\p{L}\p{P}]\p{Ll}?$/u.test(unmarked(c));

/** 挨得近也是新的一行：记号下面还是记号，或者小标题（只有第一格）下面来了一整行 */
const startsRow = (cells, above) => cells.some((c, k) => isValue(c) && isValue(above[k]))
  || Boolean(cells[0] && above[0] && above.filter(Boolean).length === 1 && cells.filter(Boolean).length > 2);

/** 接上单元格里换的行；行末断开的词合回去 */
const joinCell = (a, b) => (a && b ? `${a.replace(/(\p{Ll})-$/u, '$1')}${/\p{Ll}-$/u.test(a) && /^\p{Ll}/u.test(b) ? '' : ' '}${b}` : a || b);

/**
 * 单元格里的行距和行与行之间的距离是两个不同的数（10 和 15），而且各出现好几次：返回中间的分界。分不清就是 0。
 * 看最常见的两个，不看最小的：几列没对齐时会冒出更小的数
 */
function leadingLimit(rows, size) {
  const gaps = rows.slice(1).map((r, i) => rows[i].y - r.y);
  if (gaps.filter((g) => g < size * 0.8).length > gaps.length * 0.1) return 0; // 公式拆成的上下几块：行距说明不了什么
  const counts = new Map();
  gaps.forEach((gap) => { const g = Math.round(gap * 2) / 2; if (g >= size) counts.set(g, (counts.get(g) || 0) + 1); });
  const near = (g) => [...counts].reduce((n, [x, k]) => n + (Math.abs(x - g) <= 0.5 ? k : 0), 0);
  const common = [...counts.keys()].sort((a, b) => near(b) - near(a) || a - b);
  const other = common.find((g) => Math.max(g, common[0]) / Math.min(g, common[0]) >= 1.12);
  if (!other || near(other) < 2) return 0;
  const limit = (common[0] + other) / 2;
  const close = rows.map((r, i) => [r, rows[i - 1]]).filter(([r, above]) => above && above.y - r.y <= limit);
  const filled = (r) => r.cells.filter(Boolean).length;
  const goesOn = close.filter(([r, above]) => !r.cells[0] || filled(r) < filled(above)).length; // 第一格也会换行（「Baum et al.,」下面「2011 [13]」）
  const own = close.filter(([r, above]) => startsRow(r.cells, above.cells)).length;
  return goesOn >= 2 && goesOn >= close.length * 0.5 && own <= close.length * 0.1 ? limit : 0;
}

/** 整张表都是多行的单元格：每一格看自己那一列的上一行，离得近就是接着写，离得远就是新的一行。同一行里几格的小行也这样分开 */
function joinByColumn(rows, limit) {
  const out = [];
  const last = []; // 每一列最近的一格：在哪一行、写到哪儿
  rows.forEach((r, i) => {
    const filled = r.cells.map((c, k) => (c ? k : -1)).filter((k) => k >= 0);
    const own = i && startsRow(r.cells, rows[i - 1].cells);
    const on = own ? [] : filled.filter((k) => last[k] && last[k].y - r.y <= limit);
    const gap = i ? rows[i - 1].y - r.y : Infinity;
    const above = out.at(-1);
    // 上下居中的格子：和这一行别的格子错开，那一格又还空着
    const fits = (k) => above && !above.cells[k] && gap <= limit && (on.some((j) => last[j].row === above) || on.length === 0);
    const fresh = filled.filter((k) => !on.includes(k));
    const whole = fresh.length && fresh.every(fits) ? above : null;
    let row = whole;
    for (const k of on) { const at = last[k]; at.row.cells[k] = joinCell(at.row.cells[k], r.cells[k]); at.y = r.y; }
    if (fresh.length && !row) { row = { y: r.y, cells: r.cells.map(() => '') }; out.push(row); }
    if (fresh.includes(0) && row !== above) last.length = 0; // 第一列写了新的名字：上面各列都到此为止
    for (const k of fresh) { row.cells[k] = r.cells[k]; last[k] = { row, y: r.y }; }
  });
  return out;
}

/** 单元格里的字换了行：第一列空着、又紧挨着上一行的，并回上一行 */
function joinWrapped(rows, size) {
  const limit = leadingLimit(rows, size);
  if (limit) return joinByColumn(rows, limit);
  const gaps = rows.slice(1).map((r, i) => rows[i].y - r.y);
  const tight = Math.min(...gaps.filter((g) => g > size * 0.5));
  const close = (i) => gaps[i - 1] <= Math.max(tight * 1.2, size * 1.05);
  const filled = (r) => r.cells.filter(Boolean).length;
  const close1 = rows.filter((r, i) => i && close(i));
  // 行与行之间明显比行内松，挨着的那些又大多缺第一列：整张表都是多行的单元格
  const wrapped = close1.length >= rows.length * 0.4 && close1.length < (rows.length - 1) * 0.97 && close1.filter((r) => !r.cells[0]).length >= close1.length * 0.35;
  const out = [];
  rows.forEach((r, i) => {
    const above = out.at(-1);
    const numbers = above && numbersUnder(r.cells, above.cells);
    const part = above && !numbers && close(i) && (wrapped || (!r.cells[0] && filled(r) < filled(above) && i > 1 && r.cells.some((c) => /^[\p{Ll}(]/u.test(c)) && !r.cells.some((c) => /^[-−–]?[\d.]+%?$/.test(unmarked(c))))
      || (r.cells[0] && filled(r) === 1 && /^[\p{Ll}(]/u.test(r.cells[0]) && filled(above) > 1));
    if (part) above.cells = above.cells.map((c, k) => joinCell(c, r.cells[k])); else out.push({ ...r });
  });
  return out;
}

function gridOf(lines) {
  const cols = columnsOf(lines);
  if (cols.length < 2 || cols.length > 30) return null;
  const size = median(lines.map((l) => l.size));
  const over = (a, c) => Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0);
  const place = (run) => {
    const hit = cols.map((c, i) => [over(run, c), i]).filter(([n]) => n > 0);
    if (hit.length) return hit;
    return [cols.map((c, i) => [Math.max(c.x0 - run.x1, run.x0 - c.x1), i]).sort((a, b) => a[0] - b[0])[0]];
  };
  const rows = lines.map((l) => {
    const cells = cols.map(() => []);
    const base = baseOf(l.items);
    for (const whole of l.runs) for (const run of runsOf({ items: whole.items.flatMap((it) => splitHeader(it, cols)) })) {
      const hit = place(run);
      const pieces = run.items.map((it) => ({ it, at: place({ x0: it.x, x1: end(it) }) }));
      if (hit.length > 1 && pieces.every((p) => p.at.length === 1) && new Set(pieces.map((p) => p.at[0][1])).size === hit.length) for (const p of pieces) cells[p.at[0][1]].push(p.it);
      else cells[hit[0][1]].push(...run.items); // 横跨几列的表头写在最左边那一列
    }
    return { y: l.y, cells: cells.map((c) => scripted([...c].sort((a, b) => a.x - b.x), base)) };
  });
  const joined = joinWrapped(rows, size).map((r) => r.cells).filter((r) => r.some(Boolean));
  const used = cols.map((_, i) => joined.some((r) => r[i]));
  const table = joined.map((r) => r.filter((_, i) => used[i]));
  const several = table.filter((r) => r.filter(Boolean).length > 1).length;
  return table.length >= 2 && several >= 2 && several >= table.length * 0.4 ? table : null;
}

/**
 * @param {{ width: number, items: object[], segs: object[], twoCol: boolean }[]} pages
 * @param {{ linesOf: (items: object[]) => { y: number, size: number, items: object[] }[], body: number, font: string }} deps
 * @returns {{ page: number, caption: object, rows: string[][], items: Set<object> }[]} items：进了表格的片段，不再当正文读
 */
export function findTables(pages, { linesOf, body, font }) {
  const found = [];
  pages.forEach((p, page) => {
    const mid = p.width / 2;
    for (const caption of p.segs) {
      const m = TABLE_CAPTION.exec(caption.text);
      if (!m || (m[1] === undefined && !caption.bold && !caption.boldStart && caption.size > body - 0.4 && caption.font === font)) continue;
      const half = caption.x1 <= mid * 1.03 ? { x0: 0, x1: mid } : caption.x0 >= mid * 0.97 ? { x0: mid * 0.97, x1: p.width } : null;
      const options = [];
      for (const area of half ? [{ x0: 0, x1: p.width }, half] : [{ x0: 0, x1: p.width }]) {
        const items = p.items.filter((it) => it.x >= area.x0 - 2 && end(it) <= area.x1 + 2);
        const lines = linesOf(items).sort((a, b) => b.y - a.y).map((l) => ({ ...l, runs: runsOf(l) })).filter((l) => l.runs.length);
        const shown = { body, x0: Math.min(...lines.map((l) => l.runs[0].x0)), x1: Math.max(...lines.map((l) => l.runs.at(-1).x1)) };
        const i = lines.findIndex((l) => Math.abs(l.y - caption.y) < l.size * 0.5);
        if (i < 0) continue;
        const from = { i, y: lines[i].y };
        options.push({ below: grow(lines, from, 1, shown), above: grow(lines, from, -1, shown) });
      }
      // 表注只占半栏：旁边那半也得是表格，才当成横跨两栏的表；是正文、是另一张表的，只在这一栏里找
      const across = (o) => {
        const isBeside = (r) => (half.x0 ? r.x0 < mid * 0.97 : r.x1 > mid * 1.03);
        const beside = o.lines.map((l) => l.runs.filter(isBeside)).filter((l) => l.length);
        const ys = o.lines.map((l) => l.y);
        const prose = beside.filter((l) => l.length === 1 && l[0].x1 - l[0].x0 > mid * 0.6);
        return beside.length >= o.lines.length * 0.6 && (prose.length < beside.length * 0.3 || (!half.x0 && lastColumn(o.lines, isBeside)))
          && !p.segs.some((s) => s !== caption && TABLE_CAPTION.test(s.text) && s.y > Math.min(caption.y, ...ys) - caption.size * 4 && s.y < Math.max(caption.y, ...ys) + caption.size * 4 && (half.x0 ? s.x1 <= mid * 1.03 : s.x0 >= mid * 0.97));
      };
      const most = (side) => options.map((o) => o[side]).find((o, i) => o.rows >= 2 && (i || !half || across(o))) || { lines: [], rows: 0 };
      found.push({ page, caption, below: most('below'), above: most('above') });
    }
  });
  // 同一篇里表注要么都在上面、要么都在下面
  const good = (side) => found.filter((f) => f[side].rows >= 2 && f[side].rows >= f[side === 'below' ? 'above' : 'below'].rows).length;
  const usual = good('above') > good('below') ? 'above' : 'below';
  const other = usual === 'above' ? 'below' : 'above';
  const used = new Set();
  const out = [];
  for (const f of found) {
    for (const side of [usual, other]) {
      const lines = f[side].lines.filter((l) => !l.items.some((it) => used.has(it)));
      const rows = f[side].rows >= 2 && lines.length >= 2 && gridOf(lines);
      if (!rows) continue;
      const items = new Set(lines.flatMap((l) => l.items));
      for (const it of items) used.add(it);
      out.push({ page: f.page, caption: f.caption, rows, items });
      break;
    }
  }
  return out;
}

/** Markdown 表格：第一行当表头 */
export function tableMarkdown(rows) {
  const line = (r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
  return [line(rows[0]), `|${' --- |'.repeat(rows[0].length)}`, ...rows.slice(1).map(line)].join('\n');
}
