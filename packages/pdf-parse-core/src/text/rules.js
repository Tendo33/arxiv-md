// 页面上画的横线和竖线：从 pdf.js 的操作列表里读，表格按它分行分列。填色的长方形（隔行底色、用细长方形画的线）取它的边。
// 编号是 pdf.js 的 OPS；这里不引 pdf.js，测试会核对编号没有变。
export const OPS_USED = { save: 10, restore: 11, transform: 12, stroke: 20, closeStroke: 21, fill: 22, eoFill: 23, fillStroke: 24, eoFillStroke: 25, closeFillStroke: 26, closeEOFillStroke: 27, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75, constructPath: 91 };
const O = OPS_USED;
const STROKES = new Set([O.stroke, O.closeStroke]);
const FILLS = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
const POINTS = [2, 2, 6, 4, 0]; // moveTo、lineTo、curveTo、quadraticCurveTo、closePath 各带几个数
const SHORTEST = 6;
const TINY = 2.5; // 「1/2」的分数线只有一个字宽：短横线也留着给公式用，排表格时不看（longRules）
const MOST = 20000; // 图里的线多得没用，到这么多就不读了
const MOST_TINY = 2000;

/** 排表格用的线 */
export const longRules = (rules) => (rules || []).filter((r) => r.x1 - r.x0 >= SHORTEST || r.y1 - r.y0 >= SHORTEST);

const multiply = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

/** 一条路径拆成几段折线；带曲线的那段不要 */
function polylines(data) {
  const out = [];
  let cur = null;
  for (let i = 0; i < data.length;) {
    const op = data[i];
    const n = POINTS[op];
    if (n === undefined) return [];
    if (op === 0) { cur = { points: [[data[i + 1], data[i + 2]]] }; out.push(cur); }
    else if (op === 1) cur?.points.push([data[i + 1], data[i + 2]]);
    else if (op === 4) { if (cur) cur.points.push(cur.points[0]); } else if (cur) cur.curved = true;
    i += 1 + n;
  }
  return out.filter((p) => !p.curved && p.points.length > 1).map((p) => p.points);
}

/** @returns {{ x0: number, x1: number, y0: number, y1: number }[]} 横线 y0≈y1，竖线 x0≈x1；坐标和文字片段一样，往上是大 */
export function rulesOf(list) {
  const out = [];
  const tiny = [];
  let m = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const add = ([ax, ay], [bx, by]) => {
    const r = { x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) };
    const w = r.x1 - r.x0;
    const h = r.y1 - r.y0;
    if ((h < 1 && w >= SHORTEST) || (w < 1 && h >= SHORTEST)) out.push(r);
    else if (h < 0.3 && w >= TINY && tiny.length < MOST_TINY) tiny.push(r);
  };
  (list?.fnArray || []).forEach((fn, k) => {
    const args = list.argsArray[k];
    if (fn === O.save) stack.push(m);
    else if (fn === O.restore || fn === O.paintFormXObjectEnd) m = stack.pop() || m;
    else if (fn === O.transform) m = multiply(m, args);
    else if (fn === O.paintFormXObjectBegin) { stack.push(m); if (args?.[0]) m = multiply(m, args[0]); } else if (fn === O.constructPath && out.length < MOST) {
      const [op, [data] = []] = args;
      if (!data || (!STROKES.has(op) && !FILLS.has(op))) return;
      for (const line of polylines(data)) {
        const points = line.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
        if (STROKES.has(op)) { points.slice(1).forEach((p, i) => add(points[i], p)); continue; }
        const xs = points.map((p) => p[0]);
        const ys = points.map((p) => p[1]);
        const box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        if (points.some(([x, y]) => (Math.abs(x - box[0]) > 0.5 && Math.abs(x - box[1]) > 0.5) || (Math.abs(y - box[2]) > 0.5 && Math.abs(y - box[3]) > 0.5))) continue; // 不是长方形
        const thinX = box[1] - box[0] < 2;
        const thinY = box[3] - box[2] < 2;
        if (thinY) add([box[0], box[2]], [box[1], box[2]]);
        else if (thinX) add([box[0], box[2]], [box[0], box[3]]);
        else { add([box[0], box[2]], [box[1], box[2]]); add([box[0], box[3]], [box[1], box[3]]); add([box[0], box[2]], [box[0], box[3]]); add([box[1], box[2]], [box[1], box[3]]); }
      }
    }
  });
  return [...out, ...tiny];
}
