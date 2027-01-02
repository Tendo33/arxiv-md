/**
 * 示意图里哪支箭头从哪指到哪。网页只有画好的线和字，没有留下作者的源代码，这里按坐标认：
 * 箭头尖落在哪条线的哪一头，线的两头各挨着哪处字，线的半腰挨着哪处字（箭头上的标注）。认不准的不猜，由调用的人决定怎么办。
 */
const NEAR = 30; // 线的一头离它指的字最远这么多；交换图里字的四周留得很宽
const TIP = 7; // 箭头尖的原点离线头最远这么多
const BESIDE = 18; // 标注的边离它那条线最远这么多
const SHORT = 2; // 比这还短的线是 xy-pic 在线头上点的记号
const GRID = 'ltx_tikzmatrix';
// 画在方块中间的记号（这个方块交换、是拉回），不属于哪支箭头
const SIGN = /^(?:\\(?:circlearrow\w*|acwopencirclearrow|cwopencirclearrow|[ul][lr]corner|square|Box|circ|checkmark|[RLUD]\w*arrow|[sn][we]arrow)|[\s{}])+$/;

const nameOf = (el) => (el.localName || el.tagName || '').toLowerCase();
const has = (el, name) => (el.getAttribute('class') || '').split(/\s+/).includes(name);
const childrenOf = (el) => Array.from(el.childNodes).filter((node) => node.nodeType === 1);
const numbers = (text) => (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) || []).map(Number);

// ---------- 坐标 ----------
const UNIT = [1, 0, 0, 1, 0, 0];
const times = ([a, b, c, d, e, f], [A, B, C, D, E, F]) => [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
const apply = ([a, b, c, d, e, f], [x, y]) => [a * x + c * y + e, b * x + d * y + f];
const less = (p, q) => [p[0] - q[0], p[1] - q[1]];
const size = (v) => Math.hypot(v[0], v[1]);
const unit = (v) => { const n = size(v) || 1; return [v[0] / n, v[1] / n]; };
const dot = (p, q) => p[0] * q[0] + p[1] * q[1];

/** 排成格子的标注：网页把最后一行的基线当成底边来摆，整张高了这一行基线以下的部分。返回该用的 transform */
export function gridTransform(grid) {
  const last = (el) => Number(/([-\d.]+)\)$/.exec(el.getAttribute('transform') || '')?.[1]);
  const rows = childrenOf(grid).filter((row) => has(row, `${GRID}_row`));
  const baseline = rows.length ? last(rows.at(-1)) : NaN;
  const own = grid.getAttribute('transform') || '';
  return baseline > 0 && baseline < last(grid) ? `matrix(1 0 0 -1 0 ${baseline})` : own;
}

function matrixOf(el) {
  const text = has(el, GRID) ? gridTransform(el) : el.getAttribute('transform') || '';
  return Array.from(text.matchAll(/(matrix|translate|scale|rotate)\(([^)]*)\)/g)).reduce((all, [, kind, args]) => {
    const v = numbers(args);
    if (kind === 'matrix') return v.length === 6 ? times(all, v) : all;
    if (kind === 'translate') return times(all, [1, 0, 0, 1, v[0] || 0, v[1] || 0]);
    if (kind === 'scale') return times(all, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    const t = ((v[0] || 0) * Math.PI) / 180;
    return times(all, [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0]);
  }, UNIT);
}

/** 路径上的点，曲线取几个点；一条路径里抬过笔的（网格、坐标刻度）分成几段 */
function strokesOf(d) {
  const strokes = [];
  let at = [0, 0];
  const go = (p) => { strokes.at(-1)?.points.push(p); at = p; };
  for (const [, code, args] of d.matchAll(/([a-z])([^a-z]*(?:e-?\d[^a-z]*)*)/gi)) {
    const v = numbers(args);
    const from = code === code.toLowerCase() ? () => at : () => [0, 0];
    const kind = code.toUpperCase();
    const point = (i) => [from()[0] + v[i], from()[1] + v[i + 1]];
    if (kind === 'M') {
      at = point(0);
      strokes.push({ points: [at], closed: false });
      for (let i = 2; i + 1 < v.length; i += 2) go(point(i));
    } else if (kind === 'Z') {
      if (strokes.length) strokes.at(-1).closed = true;
    } else if (kind === 'H') v.forEach((x) => go([from()[0] + x, at[1]]));
    else if (kind === 'V') v.forEach((y) => go([at[0], from()[1] + y]));
    else if (kind === 'L') for (let i = 0; i + 1 < v.length; i += 2) go(point(i));
    else if (kind === 'A') for (let i = 0; i + 6 < v.length; i += 7) go(point(i + 5));
    else if (kind === 'C') {
      for (let i = 0; i + 5 < v.length; i += 6) {
        const [p0, p1, p2, p3] = [at, point(i), point(i + 2), point(i + 4)];
        for (const t of [0.05, 0.25, 0.5, 0.75, 0.95, 1]) {
          const s = 1 - t;
          const mix = (k) => s ** 3 * p0[k] + 3 * s * s * t * p1[k] + 3 * s * t * t * p2[k] + t ** 3 * p3[k];
          go([mix(0), mix(1)]);
        }
      }
    }
  }
  return strokes.filter((stroke) => stroke.points.length > 1);
}

const boxOf = (points) => {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const areaOf = (box) => (box[2] - box[0]) * (box[3] - box[1]);
const middleOf = (box) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
const within = (box, [x, y], slack = 0) => x >= box[0] - slack && x <= box[2] + slack && y >= box[1] - slack && y <= box[3] + slack;
const nearestIn = (box, [x, y]) => [Math.min(Math.max(x, box[0]), box[2]), Math.min(Math.max(y, box[1]), box[3])];
const join = (boxes) => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];

const farFrom = (boxes, p) => Math.min(...boxes.map((box) => size(less(nearestIn(box, p), p))));

/** 一处字离线多远（字的边到线），离线的正中多远（0 在正中，0.5 在线头） */
function beside(points, boxes) {
  const middle = middleOf(join(boxes));
  let far = Infinity;
  points.slice(1).forEach((b, i) => {
    const step = less(b, points[i]);
    for (let k = 0; k <= 16; k += 1) far = Math.min(far, farFrom(boxes, [points[i][0] + (step[0] * k) / 16, points[i][1] + (step[1] * k) / 16]));
  });
  return { far, along: Math.min(...boxes.map((box) => Math.abs(alongLine(points, middleOf(box)) - 0.5)), Math.abs(alongLine(points, middle) - 0.5)) };
}

/** 线段上离这个点最近的一点 */
function nearestOn(a, b, p) {
  const step = less(b, a);
  const t = Math.min(1, Math.max(0, dot(less(p, a), step) / (dot(step, step) || 1)));
  return [a[0] + step[0] * t, a[1] + step[1] * t];
}

/** 离这个点最近的地方在线的百分之几 */
function alongLine(points, p) {
  let best = { far: Infinity, along: 0 };
  let before = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const step = less(b, a);
    const on = nearestOn(a, b, p);
    const far = size(less(p, on));
    if (far < best.far) best = { far, along: before + size(less(on, a)) };
    before += size(step);
  }
  return best.along / (before || 1);
}

// ---------- 图里有什么 ----------
/** 箭头尖：几笔小线，最前面是一个尖。钩子、竖杠、尾巴上的开口不算。返回尖的位置和朝向 */
function tipOf(g, matrix) {
  const inner = childrenOf(g);
  if (!inner.length || inner.length > 2 || !/matrix|translate/.test(g.getAttribute('transform') || '') || !inner.every((el) => nameOf(el) === 'path')) return null;
  const own = times(matrix, matrixOf(g));
  const origin = apply(own, [0, 0]);
  const strokes = inner.map((el) => strokesOf(el.getAttribute('d') || ''));
  if (strokes.some((all) => all.length !== 1)) return null;
  const points = strokes.flatMap(([stroke]) => stroke.points);
  if (areaOf(boxOf(points)) > 400) return null;
  if (inner.length === 2) { // xy-pic：从尖上分出去的两道弧
    const ends = strokes.map(([{ points: p }]) => p.at(-1));
    if (!strokes.every(([{ points: p }]) => p.length === 2 && size(p[0]) < 0.01) || Math.abs(size(ends[0]) - size(ends[1])) > 0.5) return null;
    const back = [ends[0][0] + ends[1][0], ends[0][1] + ends[1][1]];
    if (size(back) < 4) return null;
    return { at: origin, to: unit(less(origin, apply(own, back))), xy: true };
  }
  if (g.getAttribute('stroke-dasharray') !== 'none') return null;
  const front = Math.max(...points.map((p) => p[0]));
  const atFront = points.filter((p) => p[0] > front - 0.3);
  const wide = Math.max(...points.map((p) => Math.abs(p[1])));
  if (wide < 0.5 || atFront.some((p) => Math.abs(p[1]) > wide * 0.35) || !points.some((p) => p[1] > wide * 0.6) || !points.some((p) => p[1] < -wide * 0.6)) return null;
  return { at: origin, to: unit(less(apply(own, [1, 0]), origin)) };
}

/** 依次列出线、箭头尖和字。分行写的一处字算一处 */
function collect(svg) {
  const found = { lines: [], tips: [], shapes: [], texts: [], order: 0 };
  const walk = (el, matrix, dashed, block) => {
    const name = nameOf(el);
    const order = found.order++;
    if (name === 'foreignobject') {
      const own = times(matrix, matrixOf(el));
      const [w, h] = ['width', 'height'].map((side) => parseFloat(el.getAttribute(side)) || 0);
      const box = boxOf([[0, 0], [w, 0], [0, h], [w, h]].map((p) => apply(own, p)));
      if (!el.textContent.trim()) return;
      if (block) { block.boxes.push(box); block.labels.push(el); } else found.texts.push({ order, boxes: [box], labels: [el], cell: false });
      return;
    }
    if (name === 'path' || name === 'line' || name === 'rect' || name === 'circle' || name === 'ellipse') {
      const v = (key) => parseFloat(el.getAttribute(key)) || 0;
      const around = (x, y, w, h) => `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
      const d = { path: () => el.getAttribute('d') || '', line: () => `M ${v('x1')} ${v('y1')} L ${v('x2')} ${v('y2')}`, rect: () => around(v('x'), v('y'), v('width'), v('height')),
        circle: () => around(v('cx') - v('r'), v('cy') - v('r'), 2 * v('r'), 2 * v('r')), ellipse: () => around(v('cx') - v('rx'), v('cy') - v('ry'), 2 * v('rx'), 2 * v('ry')) }[name]();
      const own = times(matrix, matrixOf(el));
      const strokes = strokesOf(d).map((stroke) => ({ ...stroke, points: stroke.points.map((p) => apply(own, p)) }));
      for (const stroke of strokes) {
        if (stroke.closed || (stroke.points.length > 3 && size(less(stroke.points[0], stroke.points.at(-1))) < 1)) found.shapes.push({ order, box: boxOf(stroke.points) });
      }
      if (strokes.length === 1 && !strokes[0].closed) found.lines.push({ order, points: strokes[0].points, dashed: dashed || /[1-9]/.test(el.getAttribute('stroke-dasharray') || '') });
      return;
    }
    const tip = name === 'g' && tipOf(el, matrix);
    if (tip) { found.tips.push({ order, ...tip }); return; }
    const dash = el.getAttribute('stroke-dasharray');
    // 钩子、竖杠这些画在线尾的小记号：不是线
    if (name === 'g' && dash === 'none' && childrenOf(el).length && childrenOf(el).every((x) => nameOf(x) === 'path' && areaOf(boxOf([[0, 0], ...strokesOf(x.getAttribute('d') || '').flatMap((stroke) => stroke.points)])) < 200)) { found.order -= 1; return; }
    const own = name === 'svg' ? matrix : times(matrix, matrixOf(el));
    // 交换图的格子各算一处；一处字分了几行写的，也用同一种格子，只是每格没有单独居中
    const cells = has(el, GRID) && childrenOf(el).some((row) => childrenOf(row).some((cell) => /translate\(/.test(cell.getAttribute('transform') || '')) || childrenOf(row).length > 1);
    let inner = block;
    if (has(el, GRID) && !cells && !block) { inner = { order, boxes: [], labels: [], cell: false }; found.texts.push(inner); }
    if (has(el, `${GRID}_col`) && !block) { inner = { order, boxes: [], labels: [], cell: true }; found.texts.push(inner); }
    for (const child of childrenOf(el)) walk(child, own, dash ? /[1-9]/.test(dash) : dashed, inner);
  };
  walk(svg, UNIT, false, null);
  found.texts = found.texts.filter((text) => text.labels.length);
  found.texts.forEach((text) => { text.box = join(text.boxes); });
  // 为了突出，同一处字画了两遍
  const sameWords = (a, b) => a.labels.map((label) => label.textContent.trim()).join() === b.labels.map((label) => label.textContent.trim()).join();
  found.texts.forEach((text, i) => {
    text.again = found.texts.slice(0, i).some((other) => size(less(middleOf(other.box), middleOf(text.box))) < 4 && sameWords(other, text));
  });
  found.texts = found.texts.filter((text) => !text.again);
  return found;
}

// ---------- 连起来 ----------
/** 线头挨着哪处字。两处差不多近的认不准 */
function endAt(point, out, nodes) {
  const ranked = nodes.map((node) => {
    const inside = within(node.box, point);
    if (inside && node.framed) { // 在框里：离框边远的，说的是框里面的东西
      const [x, y] = point;
      return { node, far: Math.min(x - node.box[0], node.box[2] - x, y - node.box[1], node.box[3] - y) };
    }
    const way = less(nearestIn(node.box, point), point);
    const ahead = dot(way, out);
    const side = Math.abs(way[0] * out[1] - way[1] * out[0]);
    if (!inside && ahead < -1) return { node, far: Infinity };
    return { node, far: inside ? 0 : Math.hypot(ahead, 2 * side) };
  }).sort((a, b) => a.far - b.far);
  const [first, second] = ranked;
  if (!first || first.far > (first.node.framed ? NEAR / 2 : NEAR)) return null;
  if (second && second.far < Math.max(first.far * 1.5, first.far + 3)) return null;
  return first.node;
}

const texOf = (text) => text.labels.map((label) => label.querySelector('math')?.getAttribute('alttext') || label.textContent).join(' ');
const isSign = (text) => SIGN.test(texOf(text).replace(/\\(?:display|text|script|scriptscript)style(?![a-zA-Z])/g, ''));
const isSmall = (text) => text.labels.length === 1 && /^\s*\{?\s*\\scriptstyle/.test(text.labels[0].querySelector('math')?.getAttribute('alttext') || '');

/**
 * @param {Element} svg
 * @returns {{ arrows: { from: Element[], to: Element[], on: Element[][], dashed: boolean, both: boolean, equal: boolean, way: number[] }[], unread: number }}
 *   from、to、on 都是标注的 foreignObject，同一处字的 from、to 是同一个数组；way 是箭头的方向；unread 是两头没认准的箭头有几支
 */
export function arrowsOf(svg) {
  const { lines, tips, shapes, texts } = collect(svg);
  const shafts = new Map();
  let stray = 0;
  for (const tip of tips) {
    let best = null;
    for (const line of lines) {
      const length = line.points.slice(1).reduce((sum, p, i) => sum + size(less(p, line.points[i])), 0);
      if (length < SHORT) continue;
      for (const head of [0, 1]) {
        const points = head ? line.points : [...line.points].reverse();
        // xy-pic 的弯箭头一直画到字的正中，箭头尖停在字的边上
        const passed = tip.xy && points.length > 3 ? points.findIndex((p, i) => i > points.length / 2 && dot(less(p, tip.at), tip.to) >= 0) : -1;
        if (passed > 0 && farFrom([[...tip.at, ...tip.at]], nearestOn(points[passed - 1], points[passed], tip.at)) < 2 && dot(unit(less(points[passed], points[passed - 1])), tip.to) > 0.9) {
          const score = Math.abs(line.order - tip.order) / 100;
          if (!best || score < best.score) best = { score, line, head };
          continue;
        }
        const far = size(less(points.at(-1), tip.at));
        const out = unit(less(points.at(-1), points.findLast((p) => size(less(points.at(-1), p)) > 0.5) || points[0]));
        if (far > TIP || dot(out, tip.to) < 0.7) continue;
        const score = far + Math.abs(line.order - tip.order) / 100;
        if (!best || score < best.score) best = { score, line, head };
      }
    }
    if (!best) { stray += 1; continue; }
    const shaft = shafts.get(best.line) || { heads: new Set() };
    shaft.heads.add(best.head);
    shafts.set(best.line, shaft);
  }
  if (!shafts.size) return { arrows: [], unread: stray };

  // 箭头上的标注：紧跟着箭头画的（TikZ），或者小一号的（xy-pic、tikz-cd）
  const on = new Map(Array.from(shafts.keys(), (line) => [line, []]));
  const marks = new Set();
  const all = Array.from(shafts.keys());
  // 压在线上的标注下面垫的白底不算
  const isBacking = (shape) => texts.some((text) => text.order > shape.order && text.order < shape.order + 4 && within(shape.box, middleOf(text.box)) && shape.box[3] - shape.box[1] < 1.9 * (text.box[3] - text.box[1]) && all.some((line) => beside(line.points, [shape.box]).far === 0 && beside(line.points, [shape.box]).along < 0.3));
  const backings = new Set(shapes.filter(isBacking));
  const solid = [...lines.filter((line) => !shafts.has(line)), ...shapes.filter((shape) => !backings.has(shape)), ...texts].map((x) => x.order);
  for (const text of texts) {
    if (text.cell) continue;
    if (isSign(text)) { text.mark = true; continue; }
    const near = all.map((line) => ({ line, ...beside(line.points, text.boxes) })).sort((a, b) => a.far - b.far);
    const drawnBy = all.filter((line) => line.order < text.order).at(-1);
    const follows = drawnBy && !solid.some((order) => order > drawnBy.order && order < text.order && !marks.has(order)) ? near.find((x) => x.line === drawnBy) : null;
    // 没有 TeX 原文的看不出字号：紧挨着线的正中就算
    const middle = !text.labels.some((label) => label.querySelector('math[alttext]')) && near[0].far < 8 && near[0].along < 0.2;
    if (!follows && !isSmall(text) && !middle) continue;
    // 紧跟着画的那支优先；来回两支并排的箭头常接连画完再写标注，这时挑近的那支
    const twin = near[0].line;
    const paired = follows && twin.order < drawnBy.order && !texts.some(({ order }) => order > twin.order && order < drawnBy.order);
    const pick = follows && !(paired && near[0].far + 2 < follows.far) ? follows : near[0];
    // 写在线头外面的是线头指的东西
    if (pick.far > BESIDE || pick.along > 0.42) continue;
    if (pick !== follows && near[1] && near[1].far < near[0].far + 2) continue;
    on.get(pick.line).push(text);
    marks.add(text.order);
    text.mark = true;
  }

  // 节点：框着字的最小的框，连同直接写在里面的字；没有框的字自己就是节点
  const whole = join([...texts.map((t) => t.box), ...lines.map((l) => boxOf(l.points))]);
  const frames = new Map();
  const nodes = [];
  for (const text of texts) {
    if (text.mark) continue;
    const frame = text.cell ? null : shapes.filter((shape) => within(shape.box, middleOf(text.box)) && areaOf(shape.box) > areaOf(text.box) * 0.6 && areaOf(shape.box) < areaOf(whole) * 0.6)
      .sort((a, b) => areaOf(a.box) - areaOf(b.box))[0];
    const key = frame && frame.box.map(Math.round).join();
    if (key && frames.has(key)) { frames.get(key).labels.push(...text.labels); continue; }
    const node = { box: frame ? frame.box : text.box, labels: [...text.labels], framed: Boolean(frame) };
    if (key) frames.set(key, node);
    nodes.push(node);
  }

  const arrows = [];
  let unread = stray;
  for (const [line, { heads }] of shafts) {
    const points = heads.has(1) ? line.points : [...line.points].reverse();
    const outOf = (list) => unit(less(list.at(-1), list.findLast((p) => size(less(list.at(-1), p)) > 0.5) || list[0]));
    const to = endAt(points.at(-1), outOf(points), nodes);
    const from = endAt(points[0], outOf([...points].reverse()), nodes);
    if (!to || !from || to === from) { unread += 1; continue; }
    arrows.push({ from: from.labels, to: to.labels, on: on.get(line).map((text) => text.labels), dashed: line.dashed, both: heads.size > 1, equal: false, way: unit(less(points.at(-1), points[0])) });
  }
  // 没有箭头的双线是等号：挨着的两条，或者同一条线先粗后细描两遍
  const plain = lines.filter((line) => !shafts.has(line) && size(less(line.points.at(-1), line.points[0])) > 8);
  const paired = new Set();
  for (const line of plain) {
    const twin = plain.find((other) => other.order > line.order && other.order < line.order + 9 && !paired.has(line) && other.points.length === line.points.length && other.points.every((p, k) => size(less(p, line.points[k])) < 5));
    if (!twin) continue;
    paired.add(line).add(twin);
    const way = unit(less(line.points.at(-1), line.points[0]));
    const to = endAt(line.points.at(-1), way, nodes);
    const from = endAt(line.points[0], less([0, 0], way), nodes);
    if (to && from && to !== from) arrows.push({ from: from.labels, to: to.labels, on: [], equal: true, way });
  }
  return { arrows, unread };
}
