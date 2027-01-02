// PDF 里的表格：没有框线信息，只看字的位置。从「Table 1」这样的表注往下（或往上）找一行分成好几截的行，
// 再按各行共同空出来的竖条分列。分不出列的不硬凑，照旧当文字读。

import { baseOf, cellBase, columnsOf, end, isCount, joinCell, median, runsOf, textOf } from './cells.js';
import { ruledTable } from './ruled.js';
import { scripted, unmarked } from './scripts.js';
import { withoutBullets, wrappedRows } from './wrapped.js';

export const TABLE_CAPTION = /^(?:(?:extended data|supplementary|supplemental) )?table\s+(?:[A-Z]?\.?\d+(?:\.\d+)?[A-Za-z]?|[IVX]+)(?![\w-])\s*([.:|]|$)?/i;
const ANY_CAPTION = /^(?:(?:extended data|supplementary|supplemental) )?(?:table|fig(?:ure)?\.?)\s+[A-Z]?\d+/i;
const EQUATION_NUMBER = /^\([A-Z]?\.?\d+(?:\.\d+)*[a-z]?\)$/;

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

/** 「OP12 | 一句很长的原话」：左边的短名字和表头第一格对齐，右边的话写在表头第二格上下 */
const labeled = ({ runs, size }, got) => got.length > 0 && got[0].runs.length === 2 && runs.length > 1
  && Math.abs(runs[0].x0 - got[0].runs[0].x0) < 1 && runs[0].x1 - runs[0].x0 < size * 12 && wordsIn(textOf(runs[0].items)) < 5
  && runs[1].x0 - runs[0].x1 > size * 1.3 && runs[1].x0 < got[0].runs[1].x1 && runs.at(-1).x1 > got[0].runs[1].x0;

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
  if (long && labeled(line, got)) return 'row';
  if (runs.length === 2 && median(got.map((l) => l.runs.length)) > 2 && runs.every((r) => r.x1 - r.x0 > width * 0.3 && wordsIn(textOf(r.items)) >= 4) && gaps[0] < line.size * 2.5) return 'prose'; // 表格下面接着两栏正文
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

/** 隔得远，可每一格都从上面那几列的左边写起：上面那一行有一格特别长 */
const sameColumns = (line, got) => line.runs.length > 3 && line.runs.filter((r) => got.some((l) => l.runs.some((o) => Math.abs(o.x0 - r.x0) < 1))).length >= line.runs.length * 0.8;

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
    if (kind === 'prose' || (gap > Math.max(line.size * 2.6, median(gaps) * 2.4) && !(gap < line.size * 5 && sameColumns(line, got)))) break;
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

/** 双栏页面上读过了头，把两栏正文也收了进来：从页面中间分开、两边都几乎写满的连着三行，从那里截断 */
function withoutProse(p, side, got) {
  if (!p.twoCol || !got.lines.length) return got;
  const mid = p.width / 2;
  const half = (Math.max(...got.lines.map((l) => l.runs.at(-1).x1)) - Math.min(...got.lines.map((l) => l.runs[0].x0))) / 2;
  const filled = (runs) => runs.reduce((n, r) => n + r.x1 - r.x0, 0) > half * 0.84;
  const prose = got.lines.map((l) => half * 2 > p.width * 0.6 && wordsIn(textOf(l.items)) >= 8 && !l.runs.some((r) => r.x0 < mid && r.x1 > mid)
    && filled(l.runs.filter((r) => r.x1 <= mid)) && filled(l.runs.filter((r) => r.x0 >= mid)));
  const three = prose.map((_, i) => prose[i] && prose[i + 1] && prose[i + 2]);
  if (!three.includes(true)) return got;
  const lines = side === 'below' ? got.lines.slice(0, prose.indexOf(true)) : got.lines.slice(prose.lastIndexOf(true) + 1);
  const rows = lines.filter((l) => l.runs.length > 1).length;
  const words = lines.filter((l) => wordsIn(textOf(l.items)) >= 5).length; // 剩下的也多半是话：本来就没有表（正文里刚好在行首的「Table 3.」）
  return rows > 2 && words <= lines.length * 0.5 ? { lines, rows } : { lines: [], rows: 0 };
}

/** 同一列上下都是数：是两行，不是一格换了行 */
const numbersUnder = (cells, above) => cells.some((c, k) => c && above[k] && isCount(c) && isCount(above[k]));

/** 挨得近也是新的一行：记号下面还是记号，或者小标题（只有第一格）下面来了一整行 */
const startsRow = (cells, above) => cells.some((c, k) => c && above[k] && isCount(c) && isCount(above[k]))
  || Boolean(cells[0] && above[0] && above.filter(Boolean).length === 1 && cells.filter(Boolean).length > 2);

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
    // 数已经是下一行的了，第一格小写开头的还是上面那个名字没写完（「Previous practice / of cervical cancer」）
    const near = (k) => last[k] && last[k].y - r.y <= limit;
    const on = own ? filled.filter((k) => k === 0 && near(k) && /^\p{Ll}/u.test(r.cells[0])) : filled.filter(near);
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
  const own = rows.filter((r, i) => i && close(i) && gaps[i - 1] > size * 0.8 && numbersUnder(r.cells, rows[i - 1].cells)).length; // 上下都是数：各是一行，只是行距不太匀
  // 行与行之间明显比行内松，挨着的那些又大多缺第一列：整张表都是多行的单元格
  const wrapped = own <= close1.length * 0.5 && close1.length >= rows.length * 0.4 && close1.length < (rows.length - 1) * 0.97 && close1.filter((r) => !r.cells[0]).length >= close1.length * 0.35;
  const uneven = gaps.filter((g) => g > Math.max(tight, size) * 1.12).length >= Math.max(2, gaps.length * 0.15); // 行距有松有紧
  const out = [];
  rows.forEach((r, i) => {
    const above = out.at(-1);
    const numbers = above && numbersUnder(r.cells, above.cells);
    const part = above && !numbers && close(i) && (wrapped || (!r.cells[0] && filled(r) < filled(above) && i > 1 && r.cells.some((c) => /^[\p{Ll}(]/u.test(c)) && !r.cells.some((c) => /^[-−–]?[\d.]+%?$/.test(unmarked(c))))
      || (r.cells[0] && filled(r) === 1 && /^[\p{Ll}(]/u.test(r.cells[0]) && filled(above) > 1));
    if (numbers && uneven && close(i) && gaps[i - 1] <= size * 1.5 && above.cells[0] && /^\p{Ll}/u.test(r.cells[0])) { // 数是新的一行，第一格还在写上面那个名字；隔得比一行字还开的不算（「entity[T.Gemma 2]」是名字）
      above.cells[0] = joinCell(above.cells[0], r.cells[0]);
      out.push({ ...r, cells: ['', ...r.cells.slice(1)] });
    } else if (part) above.cells = above.cells.map((c, k) => joinCell(c, r.cells[k])); else out.push({ ...r });
  });
  return out;
}

/** 「875/1307 (66.9%) vs.」下面才是「325/454 (71.6%)」：这一行好几格都没说完，下一行又没有名字，是同一行 */
const UNFINISHED = /(?:\s(?:vs\.?|versus|and|or|of|to|with|the|plus)|[±+/=])$/i;
const HALF_RANGE = /\d(?:,|\s?[–—]|\sto)$/; // 「0.41,」下面只有「1.45」：一个区间折了行
function joinUnfinished(rows) {
  const out = [];
  for (const r of rows) {
    const above = out.at(-1);
    const values = above ? above.slice(1).filter(Boolean) : [];
    const open = values.filter((c) => UNFINISHED.test(c)).length;
    const halves = above && r.some(Boolean) && r.every((c, k) => !c || (k > 0 && HALF_RANGE.test(above[k]) && /^[-−–]?\d/.test(c)));
    const on = halves || (open >= 2 && open >= values.length * 0.5 && !r[0] && r.every((c, k) => !c || above[k]));
    if (on) out[out.length - 1] = above.map((c, k) => joinCell(c, r[k])); else out.push(r);
  }
  return out;
}

/** 每一行字在每一列里有哪些片段 */
function placed(lines, cols) {
  const over = (a, c) => Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0);
  const place = (run) => {
    const hit = cols.map((c, i) => [over(run, c), i]).filter(([n]) => n > 0);
    if (hit.length) return hit;
    return [cols.map((c, i) => [Math.max(c.x0 - run.x1, run.x0 - c.x1), i]).sort((a, b) => a[0] - b[0])[0]];
  };
  return lines.map((l) => {
    const cells = cols.map(() => []);
    for (const whole of l.runs) for (const run of runsOf({ items: whole.items.flatMap((it) => splitHeader(it, cols)) })) {
      const hit = place(run);
      const pieces = run.items.map((it) => ({ it, at: place({ x0: it.x, x1: end(it) }) }));
      if (hit.length > 1 && pieces.every((p) => p.at.length === 1) && new Set(pieces.map((p) => p.at[0][1])).size === hit.length) for (const p of pieces) cells[p.at[0][1]].push(p.it);
      else cells[hit[0][1]].push(...run.items); // 横跨几列的表头写在最左边那一列
    }
    return cells;
  });
}

/** given：已经知道的列，空着的也留着 */
function gridOf(lines, given = null) {
  const found = given || columnsOf(lines);
  if (found.length < 2 || found.length > 30) return null;
  const size = median(lines.map((l) => l.size));
  const merged = withoutBullets(found, lines);
  const wrapped = merged.length > 1 && wrappedRows(placed(lines, merged), size);
  const cols = wrapped ? merged : found;
  const textRow = (l, cells) => { const base = baseOf(l.items); return { y: l.y, cells: cells.map((c) => scripted([...c].sort((a, b) => a.x - b.x), c.length ? cellBase(c, base) : base)) }; };
  const rows = wrapped ? [] : placed(lines, cols).map((cells, i) => textRow(lines[i], cells));
  const joined = wrapped || joinUnfinished(joinWrapped(rows, size).map((r) => r.cells).filter((r) => r.some(Boolean)));
  const used = cols.map((_, i) => Boolean(given) || joined.some((r) => r[i]));
  const table = joined.map((r) => r.filter((_, i) => used[i]));
  const several = table.filter((r) => r.filter(Boolean).length > 1).length;
  return table.length >= 2 && several >= 2 && several >= table.length * 0.4 ? Object.assign(table, { wrapped: Boolean(wrapped) }) : null;
}

/** 至少一半的格子有字的行：折行的碎片和小标题不算 */
const fullRows = (rows) => rows.filter((r) => r.filter(Boolean).length >= Math.max(2, r.length / 2)).length;

/** 前 n 行按列合成一行，去掉空白：同一个表头，这一页折成两行、那一页写在一行，也算一样 */
const headKey = (rows, n) => rows[0].map((_, k) => rows.slice(0, n).map((r) => r[k] || '').join('')).join('\u0001').replace(/\s+/g, '').toLowerCase();
const headText = (rows, n) => rows.slice(0, n).flat().join('').replace(/\s+/g, '').toLowerCase(); // 横跨几列的那一格，两页可能落在不同的列
const HEAD_ROWS = [3, 2, 1];

/** 表格写到页边时把页眉页脚也读了进来：从外头去掉。读的时候留着它，挨着页脚的小标题才不会被当成表格外的字 */
function offMargin(got, isMargin) {
  const lines = got.lines.filter((l) => !isMargin(l));
  return lines.length === got.lines.length ? got : { ...got, lines, rows: Math.min(got.rows, lines.length) };
}

/**
 * 表格写到页底、下一页接着写，又没有再印一遍表注：从下一页最上面一行读起，左右边和列数都对得上才接。
 * @returns {{ rows: string[][], items: Set<object> } | null}
 */
function continuation(pages, at, { lines, rows }, { linesOf, body, isMargin }) {
  const [p, next] = [pages[at], pages[at + 1]];
  if (!next || next.width !== p.width) return null;
  const x0 = Math.min(...lines.map((l) => l.runs[0].x0));
  const x1 = Math.max(...lines.map((l) => l.runs.at(-1).x1));
  const textOn = (page) => linesOf(page.items.filter((it) => it.str.trim() && end(it) > x0 && it.x < x1)).sort((a, b) => b.y - a.y).filter((l) => !isMargin(page, l));
  const bottom = Math.min(...lines.map((l) => l.y));
  if (textOn(p).some((l) => l.y < bottom - 1)) return null; // 表格下面还有字：写完了
  const upper = textOn(next);
  const [top] = upper;
  if (!top || ANY_CAPTION.test(textOf(top.items))) return null;
  const caption = { text: '', x0, x1, y: top.y + top.size * 1.2, size: top.size };
  const fits = (list) => list?.length > 1 && list.some((l) => Math.abs(l.y - top.y) < 1)
    && Math.abs(Math.min(...list.map((l) => l.runs[0].x0)) - x0) < top.size * 2 && Math.max(...list.map((l) => l.runs.at(-1).x1)) < x1 + top.size * 3;
  const ruled = ruledTable(next, caption, 'below', { linesOf, isCaption: (text) => ANY_CAPTION.test(text), gridOf });
  const mid = p.width / 2;
  const area = x1 <= mid * 1.03 ? [0, mid] : x0 >= mid * 0.97 ? [mid * 0.97, p.width] : [0, p.width];
  const around = next.items.filter((it) => it.str.trim() && it.x >= area[0] - 2 && end(it) <= area[1] + 2);
  // 接过来的行里不能还有剩下的字：那张表更宽，是另一张
  const whole = (list) => { const mine = new Set(list.flatMap((l) => l.items)); return !around.some((it) => !mine.has(it) && list.some((l) => Math.abs(l.y - it.y) < 3)); };
  const wanted = (table) => table && table[0].length === rows[0].length;
  const inside = linesOf(around).sort((a, b) => b.y - a.y).map((l) => ({ ...l, runs: runsOf(l) })).filter((l) => l.runs.length && l.y < caption.y);
  const byText = () => {
    const got = inside.length ? grow(inside, { i: -1, y: caption.y }, 1, { body, x0: Math.min(...inside.map((l) => l.runs[0].x0)), x1: Math.max(...inside.map((l) => l.runs.at(-1).x1)) }) : { lines: [] };
    const { lines: mine } = withoutProse(next, 'below', got);
    return fits(mine) ? { table: gridOf(mine), lines: mine } : null;
  };
  const found = [fits(ruled?.lines) && withoutProse(next, 'below', ruled) === ruled && ruled, byText()].find((t) => t && wanted(t.table) && whole(t.lines));
  if (!found) return null;
  const low = Math.min(...found.lines.map((l) => l.y));
  if (next.segs.some((o) => o.y > low && ANY_CAPTION.test(o.text))) return null; // 「Table 4. Cont.」写在表格左边或上面：有自己的表注
  // 表头又印了一遍
  const skip = HEAD_ROWS.find((n) => n < found.table.length && HEAD_ROWS.some((m) => m < rows.length && (headKey(found.table, n) === headKey(rows, m) || (n === m && headText(found.table, n) === headText(rows, m))))) || 0;
  return { rows: found.table.slice(skip), lines: found.lines, items: new Set(found.lines.flatMap((l) => l.items)) };
}

/**
 * @param {{ width: number, items: object[], segs: object[], twoCol: boolean }[]} pages
 * @param {{ linesOf: (items: object[]) => { y: number, size: number, items: object[] }[], body: number, font: string, isMargin?: Function }} deps isMargin：页眉页脚
 * @returns {{ page: number, caption: object | null, rows: string[][], items: Set<object> }[]} items：进了表格的片段，不再当正文读。caption 为 null：上一页那张表的后半截，行已经接在那张表里
 */
export function findTables(pages, { linesOf, body, font, isMargin = () => false }) {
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
        const grown = (name, step) => withoutProse(p, name, offMargin(grow(lines, from, step, shown), (l) => isMargin(p, l)));
        options.push({ below: grown('below', 1), above: grown('above', -1) });
      }
      // 表注只占半栏：旁边那半也得是表格，才当成横跨两栏的表；是正文、是另一张表的，只在这一栏里找
      const across = (o) => {
        const isBeside = (r) => (half.x0 ? r.x0 < mid * 0.97 : r.x1 > mid * 1.03);
        const beside = o.lines.map((l) => l.runs.filter(isBeside)).filter((l) => l.length);
        const ys = o.lines.map((l) => l.y);
        const prose = beside.filter((l) => l.length === 1 && l[0].x1 - l[0].x0 > mid * 0.6 && (half.x0 ? l[0].x1 < mid * 1.06 : l[0].x0 > mid * 0.94)); // 跨过中线的不是旁边那一栏
        return beside.length >= o.lines.filter((l) => l.runs.length > 1).length * 0.6 && beside.length >= o.lines.length * 0.4 && (prose.length < beside.length * 0.3 || (!half.x0 && lastColumn(o.lines, isBeside)))
          && !p.segs.some((s) => s !== caption && TABLE_CAPTION.test(s.text) && s.y > Math.min(caption.y, ...ys) - caption.size * 4 && s.y < Math.max(caption.y, ...ys) + caption.size * 4 && (half.x0 ? s.x1 <= mid * 1.03 : s.x0 >= mid * 0.97));
      };
      const most = (side) => options.map((o) => o[side]).find((o, i) => o.rows >= 2 && (i || !half || across(o))) || { lines: [], rows: 0 };
      const ruled = (side) => {
        const t = ruledTable(p, caption, side, { linesOf, isCaption: (text) => ANY_CAPTION.test(text), gridOf });
        return t && withoutProse(p, side, t) === t ? { ...t, rows: t.table.length } : null; // 圈进了正文：没画底线，借了页脚的线
      };
      // 线一行一条的听线的；只画了表头和底的，线说明不了哪里分行，照旧按字距，找不到才用线圈出来的那一块
      const side = (name) => { const t = ruled(name); const o = most(name); if (t?.drawn && !(t.headOnly && o.rows > t.rows + 2)) return t; if (o.rows < 2 || !t) return t || o; const grid = gridOf(o.lines); const wide = grid?.[0].length || 0; if (t.headOnly || (grid?.wrapped && o.lines.length > t.lines.length * 0.6 && wide >= t.table[0].length - 1 && fullRows(grid) >= fullRows(t.table) * 0.9)) return o; const cutShort = name === 'below' && wide <= t.table[0].length && fullRows(t.table) > fullRows(gridOf(o.lines) || []) * 1.3 + 1; if (cutShort) return { ...t, rows: o.rows }; return wide && (t.weak || wide > t.table[0].length) ? o : t; }; // 按字距读过了头、分不出列，或者读到一半就断了：听线的。往上找时线会把隔壁那张表一起圈进来，不算
      found.push({ page, caption, below: side('below'), above: side('above') });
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
      const { table, lines: all } = f[side];
      const lines = all.filter((l) => !l.items.some((it) => used.has(it)));
      if (table && lines.length < all.length) continue;
      const rows = table || (f[side].rows >= 2 && lines.length >= 2 && gridOf(lines));
      if (!rows) continue;
      const items = new Set(lines.flatMap((l) => l.items));
      for (const it of items) used.add(it);
      const table0 = { page: f.page, caption: f.caption, rows, items };
      out.push(table0);
      let part = side === 'below' && { lines, rows };
      for (let at = f.page; part; at += 1) {
        part = continuation(pages, at, part, { linesOf, body, isMargin });
        if (!part || [...part.items].some((it) => used.has(it))) break;
        for (const it of part.items) used.add(it);
        table0.rows = [...table0.rows, ...part.rows];
        out.push({ page: at + 1, caption: null, rows: part.rows, items: part.items });
        part.rows = rows; // 表头和列数都照第一页的比
      }
      break;
    }
  }
  return out;
}

const NOTE = /^(?:<sup>(?:[a-z]|\d{1,2}|[*†‡§]+)<\/sup>|[*∗†‡§]|(?:notes?|abbreviations?|sources?|model summary)\b|https?:\/\/doi\.org\/\S+$)/i;
const SHORT_FORMS = /^[\p{L}\d-]{1,12}(?:, |: | ?= ?)\p{L}[^;]*; ?[\p{L}\d-]{1,12}(?:, |: | ?= ?)\p{L}/u; // 「FGDs, focus group discussions; IDIs, in-depth interviews.」
const isNote = ([first, ...rest]) => rest.length > 0 && Boolean(first) && rest.every((c) => !c) && (first.length >= 90 || NOTE.test(first) || SHORT_FORMS.test(first));

/** 表格底线下面的注释也读成了行：只有第一格有字、又像注释的最后几行，写到表格下面 */
export function splitNotes(rows) {
  let n = rows.length;
  while (n > 2 && isNote(rows[n - 1])) n -= 1;
  return { rows: rows.slice(0, n), notes: rows.slice(n).map(([text]) => text) };
}

/** Markdown 表格：第一行当表头 */
export function tableMarkdown(rows) {
  const line = (r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
  return [line(rows[0]), `|${' --- |'.repeat(rows[0].length)}`, ...rows.slice(1).map(line)].join('\n');
}
