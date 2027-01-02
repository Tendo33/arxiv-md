// 一条公式的碎片 → 读得懂的几行字。分数线是画在页面上的线，照着它把上面、下面的字拼成 (a + b)/c；
// 根号的横线同理。求和号的上下限收进 _{…}^{…}，高括号放回自己那一行，几条方程各占一行。

import { scripted } from './scripts.js';

const TALL_FONT = /^(?:CMEX|MTEX|LMMathExt|txex)|Extension/i;
const OPERATOR = /^(?:[∑∏∫⋃⋂]|min|max|lim|sup|inf|arg\s?min|arg\s?max)$/;
const ONE_THING = /^(?:[\p{L}\p{N}.∞]|[̀-ͯ¯˜ˆ′'])+(?:[_^](?:\{[^{}]*\}|[^\s{]))*$/u;
const RELATION = /[=<>≤≥≈≃≅≡∼∝∈→⇒⇔]/;
const GOES_ON = /^[=<>≤≥≈≡∼∝+−×·,.;)\]}/-]|^\(?\d+[a-z]?\)$/;
const UNFINISHED = /[=<>≤≥≈≡∼∝+−×·(]$/;

// 高括号是几截拼的，中间那截还重复好几次：每个只留一个
// 后一半是 Symbol、TeX 字体里这几截自己的编号
const PIECES = [['{', /[⎧⎨⎩\uf8f1-\uf8f3]/], ['}', /[⎫⎬⎭\uf8fc-\uf8fe]/], ['(', /[⎛⎜⎝\uf8eb-\uf8ed]/], [')', /[⎞⎟⎠\uf8f6-\uf8f8]/], ['[', /[⎡⎢⎣\uf8ee-\uf8f0]/], [']', /[⎤⎥⎦\uf8f9-\uf8fb]/]];
const TOPS = /[⎧⎫⎛⎞⎡⎤\uf8f1\uf8fc\uf8eb\uf8f6\uf8ee\uf8f9]/;
const MIDDLE = /[⎪\uf8f4]/; // 左右大括号共用的那一截

const end = (it) => it.x + (it.w || 0);
const middle = (it) => it.x + (it.w || 0) / 2;
const tidy = (text) => text.replace(/([([{]) +/g, '$1').replace(/(?<=[\p{L}\p{N})}]) +(?=[_^])/gu, '').replace(/ +([)\]},;])/g, '$1');
const SCRIPT = /<(su[bp])>[^<]*<\/\1>/g;
const WRAPPED = /^√[\p{L}\p{N}]+$|^√?\((?:[^()]|\([^()]*\))*\)$/u; // 已经在一对括号、一个根号里
const grouped = (text) => (ONE_THING.test(text.replace(SCRIPT, '')) || WRAPPED.test(text) ? text : `(${text})`);

function wholeBrackets(items) {
  const kept = [];
  for (const it of [...items].sort((a, b) => b.y - a.y)) {
    const text = it.str.trim();
    const bare = [...text].filter((c) => !MIDDLE.test(c)).join('');
    const [whole] = (bare && PIECES.find(([, piece]) => [...bare].every((c) => piece.test(c)))) || [];
    if (!whole && (bare || !text)) { kept.push(it); continue; }
    const above = kept.findLast((o) => (whole ? o.bracket === whole : /[{}]/.test(o.bracket)) && Math.abs(o.x - it.x) < it.size * 0.8 && o.bottom - it.y < it.size * 2.5);
    if (above && !TOPS.test(text)) above.bottom = it.y; else kept.push({ ...it, str: whole || '{', bracket: whole || '{', bottom: it.y, tall: true });
  }
  return kept;
}

/** 横线上面（up）或下面紧挨着的那些片段：第一行，加上它的上下限、上下标 */
function stack(items, bar, up) {
  const near = items.filter((it) => middle(it) > bar.x0 - 1 && middle(it) < bar.x1 + 1 && end(it) < bar.x1 + it.size * 0.6 && it.x > bar.x0 - it.size * 0.6)
    .map((it) => [it, (it.y - bar.y0) * (up ? 1 : -1)]).filter(([, d]) => d > 0).sort((a, b) => a[1] - b[1]);
  const big = Math.max(0, ...near.filter(([it, d]) => d < it.size * 1.6).map(([it]) => it.size));
  const first = near.find(([it, d]) => it.size > big * 0.8 && !it.tall && d < big * (near.some(([o]) => OPERATOR.test(o.str.trim())) ? 2.1 : 1.6));
  if (!first) return [];
  return near.filter(([it, d]) => {
    const from = d - first[1];
    return Math.abs(from) < big * 0.3 || (it.tall && Math.abs(from) < big * 1.3) || (it.size < big * 0.8 && Math.abs(from) < big * 1.25);
  }).map(([it]) => it);
}

/** 分数线、根号的横线：从短到长，里面的先拼好 */
function withBars(items, bars, read) {
  let left = items;
  for (const bar of [...bars].sort((a, b) => (a.x1 - a.x0) - (b.x1 - b.x0))) {
    const below = stack(left, bar, false);
    if (!below.length) continue;
    const size = Math.max(...below.map((it) => it.size));
    const root = left.find((it) => it.str.trim() === '√' && Math.abs(end(it) - bar.x0) < size * 0.4 && Math.abs(it.y - bar.y0) < size * 2);
    const above = root ? [] : stack(left, bar, true);
    if (!root && (!above.length || bar.y0 - Math.max(...below.filter((it) => !it.tall).map((it) => it.y)) < size * 0.45)) continue;
    const wide = (list) => Math.max(...list.map(end)) - Math.min(...list.map((it) => it.x));
    if (!root && bar.x1 - bar.x0 > Math.max(wide(above), wide(below)) + size * 1.2) continue; // 比上下的字长得多：是表格的线
    const used = new Set([...below, ...above, root]);
    const rest = left.filter((it) => !used.has(it));
    const level = rest.filter((it) => !it.tall && Math.abs(it.y - (bar.y0 - it.size * 0.25)) < it.size * 0.2);
    const close = level.filter((it) => it.x - bar.x1 < it.size && bar.x0 - end(it) < it.size); // 「z_{1−α/2}」：跟着紧挨着的那几个小字
    const beside = close.length ? close : level;
    const line = root ? below.find((it) => it.size === size) : null;
    const big = line ? size : Math.max(size, ...above.map((it) => it.size), ...beside.map((it) => it.size));
    const x = root ? root.x : bar.x0;
    left = [...rest, {
      x, w: bar.x1 - x, size: big, y: line ? line.y : (beside[0]?.y ?? bar.y0 - big * 0.25), font: '',
      str: root ? `√(${read(below)}) ` : ` ${grouped(read(above))}/${grouped(read(below))} `,
    }];
  }
  return left;
}

/** 字体里的高括号、求和号从顶上往下画，y 记的是顶：放回左右紧挨着的那一行 */
function settled(items) {
  return items.map((it) => {
    if (!it.tall) return it;
    const lines = items.filter((o) => !o.tall && o.size > it.size * 0.8 && o.y < it.y + it.size * 0.3 && o.y > it.y - it.size * 2.6 && o.x - end(it) < it.size * 4 && it.x - end(o) < it.size * 4);
    const aim = it.y - (it.bottom < it.y ? 0 : it.size); // 几截拼的括住好几行，放在第一行
    const line = lines.sort((a, b) => Math.abs(a.y - aim) - Math.abs(b.y - aim))[0];
    return line ? { ...it, y: line.y, top: it.y } : it;
  });
}

/** 高括号右上角、右下角的小字离那一行很远：挪近，才认得出是它的上标、下标 */
function corners(items) {
  const moved = new Map();
  for (const it of items.filter((o) => o.tall && /[)\]}|∥∣]$/.test(o.str.trim()))) {
    let edge = end(it);
    for (const o of items.filter((c) => !c.tall && c.size < it.size * 0.8 && c.x > edge - it.size * 0.2 && Math.abs(c.y - it.y) < it.size * 2.6).sort((a, b) => a.x - b.x)) {
      const up = o.y - it.y > it.size * 0.55;
      if (o.x - edge > it.size * 0.3 || (!up && it.y - o.y < it.size * 0.45)) break;
      moved.set(o, { ...o, y: it.y + it.size * (up ? 0.5 : -0.3) });
      edge = end(o);
    }
  }
  return items.map((it) => moved.get(it) || it);
}

/** 正常大小的字定行，小字跟着紧挨着的那一行走 */
function rowsOf(items) {
  const most = Math.max(...items.map((it) => it.size));
  const rows = [];
  const add = (it, near) => {
    const row = rows.filter((r) => near(r)).sort((a, b) => Math.abs(a.y - it.y) - Math.abs(b.y - it.y))[0];
    if (row) row.items.push(it); else rows.push({ y: it.y, size: it.size, items: [it] });
    return row;
  };
  for (const it of items.filter((o) => o.size >= most * 0.8)) add(it, (r) => Math.abs(r.y - it.y) < most * 0.35);
  for (const it of items.filter((o) => o.size < most * 0.8).sort((a, b) => a.x - b.x)) {
    const beside = (o) => it.x - end(o) < most * 0.8 && o.x - end(it) < most * 0.8;
    const row = add(it, (r) => (r.size >= most * 0.8 ? Math.abs(r.y - it.y) < most * 0.75 : Math.abs(r.y - it.y) < it.size * 0.45) && r.items.some(beside));
    if (row && row.size >= most * 0.8) row.items[row.items.length - 1] = { ...it, y: Math.max(row.y - most * 0.45, Math.min(row.y + most * 0.7, it.y)) };
  }
  return rows;
}

/** 求和号上面、下面的小字 */
function withLimits(items, read) {
  let left = items;
  for (const op of items.filter((it) => OPERATOR.test(it.str.trim()))) {
    const limit = (from, to) => {
      const runs = [];
      for (const it of left.filter((o) => o !== op && o.size < op.size * 0.8 && o.y - op.y > op.size * from && o.y - op.y < op.size * to).sort((a, b) => a.x - b.x)) {
        const run = runs.at(-1);
        if (run && it.x - end(run.at(-1)) < op.size * 0.4) run.push(it); else runs.push([it]);
      }
      const run = runs.find((r) => Math.abs((r[0].x + end(r.at(-1))) / 2 - middle(op)) < op.size * 0.6) || [];
      left = left.filter((it) => !run.includes(it));
      return run.length ? read(run) : '';
    };
    const low = limit(-1.9, -0.55);
    const high = limit(0.6, 2);
    if (low || high) left = left.map((it) => (it === op ? { ...op, str: `${op.str.trim()}${low && `_{${low}}`}${high && `^{${high}}`} ` } : it));
  }
  return left;
}

/**
 * 句子里的分数：线上线下都是小一号的字，线正好在这行字的半腰。拼成一个片段放回这一行，from 留着原来的碎片
 * @param {object[]} items 这一页的文字片段
 * @param {object[]} rules 这一页画的线
 */
export function withFractions(items, rules) {
  const thin = (rules || []).filter((r) => r.y1 - r.y0 < 1 && r.x1 - r.x0 > 2);
  const joined = (bar) => thin.some((r) => r !== bar && Math.abs(r.y0 - bar.y0) < 0.5 && (Math.abs(r.x1 - bar.x0) < 1 || Math.abs(r.x0 - bar.x1) < 1)); // 一截接一截：是表格的线
  let left = items;
  for (const bar of [...thin].sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))) {
    const level = left.filter((it) => it.str.trim() && it.size > 6 && Math.abs(it.y + it.size * 0.25 - bar.y0) < it.size * 0.12);
    const before = level.filter((it) => it.x < bar.x0 && bar.x0 - end(it) < it.size * 1.5 && end(it) - bar.x0 < it.size * 0.3).sort((a, b) => b.x - a.x)[0];
    const after = level.filter((it) => end(it) > bar.x1 && it.x - bar.x1 < it.size * 1.5 && bar.x1 - it.x < it.size * 0.3).sort((a, b) => a.x - b.x)[0];
    const beside = [before, after].filter(Boolean).sort((a, b) => b.size - a.size)[0];
    if (!beside || bar.x1 - bar.x0 > beside.size * 16 || joined(bar)) continue;
    const em = beside.size;
    // 正常大小的字要贴得更近才算，不然会拿走上一行、下一行的字
    const near = left.filter((it) => it.str.trim() && !it.from && Math.abs(it.y - bar.y0) < em * 1.3
      && (it.size < em * 0.86 || (it.size < em * 1.1 && ((it.y > bar.y0 + em * 0.15 && it.y < bar.y0 + em * 0.8) || (it.y < bar.y0 - em * 0.6 && it.y > bar.y0 - em * 1.15)))));
    // 上下是正常大小的字：单独成行的公式也这样排，那边另有办法（readMath），这里只管句子里的
    const wordy = () => {
      let [x0, x1] = [bar.x0, bar.x1];
      const far = (it) => Math.max(it.x - bar.x1, bar.x0 - end(it));
      const row = [...level].sort((a, b) => far(a) - far(b))
        .filter((it) => it.x - x1 < em * 2.5 && x0 - end(it) < em * 2.5 && ([x0, x1] = [Math.min(x0, it.x), Math.max(x1, end(it))])); // 连着的才是同一行，隔开的是旁边那一栏
      return (row.map((it) => it.str).join(' ').match(/\p{L}{3,}/gu) || []).length > 2;
    };
    if (near.some((it) => it.size >= em * 0.86 && it.str.trim() !== '√' && middle(it) > bar.x0 && middle(it) < bar.x1) && !wordy()) continue;
    // 根号是从顶上往下画的：放到它后面那个字的高度
    const under = (it) => near.filter((o) => o !== it && Math.abs(o.x - end(it)) < it.size * 0.4 && o.y < it.y && it.y - o.y < it.size * 1.2).sort((a, b) => b.size - a.size)[0];
    const source = new Map(near.map((it) => [it.str.trim() === '√' && under(it) ? { ...it, y: under(it).y } : it, it]));
    const pieces = [...stack([...source.keys()], bar, true), ...stack([...source.keys()], bar, false)];
    const inside = thin.filter((r) => r.x0 >= bar.x0 - 1 && r.x1 <= bar.x1 + 1 && Math.abs(r.y0 - bar.y0) < em);
    const made = withBars(pieces, inside, inSentence);
    if (made.length !== 1 || !made[0].str.includes('/')) continue;
    const from = pieces.map((it) => source.get(it));
    const used = new Set(from);
    // 线旁边还有没收进来的字：拼出来就缺了东西，宁可不拼
    if (left.some((it) => it.str.trim() && !used.has(it) && middle(it) > bar.x0 && middle(it) < bar.x1 && it.y > bar.y0 - em * 0.95 && it.y < bar.y0 + em * 0.8)) continue;
    const shown = `${/[\p{L}\p{N})]\s*$/u.test(before?.str || '') ? ' ' : ''}${made[0].str.trim()}${/^\s*[\p{L}\p{N}(]/u.test(after?.str || '') ? ' ' : ''}`;
    // 后面紧跟着逗号、句号：中间补的窄空格不要
    const edge = after && /^\s*[,.;)\]]/.test(after.str) && after.x - bar.x1 < em * 0.6 ? after.x : bar.x1;
    left = [...left.filter((it) => !used.has(it) && !(edge > bar.x1 && !it.str.trim() && it.x > bar.x0 && it.x < edge && Math.abs(it.y - bar.y0) < em)), { ...beside, x: bar.x0, w: edge - bar.x0, str: shown.replace(/<\/?su[bp]>/g, ''), shown, from }];
  }
  return left;
}

/** 句子里的上下标和正文一样写成 <sup>、<sub> */
function inSentence(items) {
  const parts = [...items].sort((a, b) => a.x - b.x);
  const size = Math.max(...parts.map((p) => p.size));
  const y = parts.find((p) => p.size === size).y;
  return tidy(scripted(parts, { size, y }));
}

const NUMBER = /^\((?:[A-Z]|S)?\.?\d+(?:[.-]\d+)*[a-z]?\)$/;

/** 最右边隔开排着的编号「(17)」：不是公式里的字，先拿出来。{ rest, numbers: [{ y, text }] } */
function withoutNumbers(items) {
  const numbers = [];
  for (const last of items.filter((it) => !it.tall && /\)$/.test(it.str.trim()))) {
    const line = items.filter((it) => !it.tall && Math.abs(it.y - last.y) < last.size * 0.2 && it.x <= last.x).sort((a, b) => b.x - a.x);
    const run = [];
    for (const it of line) { if (run.length && run.at(-1).x - end(it) > last.size * 0.5) break; run.push(it); }
    const text = run.map((it) => it.str.trim()).reverse().join('').replace(/\s/g, '');
    if (NUMBER.test(text)) numbers.push({ run, y: last.y, x: run.at(-1).x, size: last.size, text });
  }
  const used = new Set(numbers.flatMap((n) => n.run));
  const rest = items.filter((it) => !used.has(it));
  // 紧跟在字后面的「(2)」是式子的一部分；上下别的行可以一直写到编号跟前
  const apart = (n) => rest.every((it) => n.x - end(it) > n.size * (Math.abs(it.y - n.y) < n.size ? 1 : -0.1));
  return rest.length && numbers.every(apart) ? { rest, numbers } : { rest: items, numbers: [] };
}

/**
 * @param {object[]} items 这条公式的文字片段
 * @param {object[]} rules 这一页画的线
 */
export function readMath(items, rules) {
  const { rest: inked, numbers } = withoutNumbers(items.filter((it) => it.str.trim()).map((it) => ({ ...it, tall: TALL_FONT.test(it.font || '') })));
  const bars = (rules || []).filter((r) => r.y1 - r.y0 < 1 && inked.some((it) => middle(it) > r.x0 - 1 && middle(it) < r.x1 + 1 && Math.abs(it.y - r.y0) < it.size * 1.6));
  const rows = (list) => rowsOf(corners(withLimits(settled(list), one))).sort((a, b) => b.y - a.y).map((line) => {
    const at = (it) => it.x - (/^\s*[′']\s*$/.test(it.str) ? it.size * 0.3 : 0); // 撇号和下标叠在一起时，撇号在前
    const parts = line.items.sort((a, b) => at(a) - at(b));
    const size = Math.max(...parts.map((p) => p.size));
    const base = parts.filter((p) => p.size > size * 0.9);
    const y = base.map((p) => p.y).sort((a, b) => a - b)[Math.floor(base.length / 2)];
    return { y, text: tidy(scripted(parts, { size, y, formula: true })) };
  }).filter((row) => row.text);
  function one(list) { return rows(list).map((row) => row.text).join(' '); }
  const out = [];
  for (const { y, text } of rows(withBars(wholeBrackets(inked), bars, one))) {
    const last = out.at(-1);
    if (last && (!RELATION.test(text) || GOES_ON.test(text) || UNFINISHED.test(last.text) || !RELATION.test(last.text))) { last.text += ` ${text}`; last.ys.push(y); } else out.push({ text, ys: [y] });
  }
  // 只有一个编号：它管整条公式，写在最后。有几个就各归离得最近的那一条
  for (const number of numbers) {
    const far = (line) => Math.min(...line.ys.map((y) => Math.abs(y - number.y)));
    const line = numbers.length === 1 ? out.at(-1) : [...out].sort((a, b) => far(a) - far(b))[0];
    if (line) line.text += ` ${number.text}`;
  }
  return out.map((line) => line.text).join('\n');
}
