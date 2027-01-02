// PDF 里单独成行的公式：文字层只剩一堆符号，上下标、分数线都没了。认出来合成一块，由 layout.js 写明在第几页，
// 免得被当成正文里的半句话。认法：缩进成行、没有几个普通单词，又有等号一类的符号或数学字体。

export const MATH_FONT = /^(?:CM(?:MI|SY|EX|BSY)|LMMath|MT(?:MI|SY|EX|GU)|MSBM|MSAM|rsfs|Euclid|Symbol|.*Math)/i;
const RELATION = /[=<>≤≥≈≃≅≡∼∝∈→↦⇒⇔≜≪≫≺⪯]|:=/;
const SYMBOL = /[=<>≤≥≈≃≅≡∼∝∈→↦⇒⇔∑∏∫∂∇√±×·∞∥∀∃∪∩⊂⊆⊕⊗+−|{}[\]()^_∗*/\d\u0370-\u03ff\u{1d400}-\u{1d7ff}]/gu;
const NAMES = /^(?:exp|log|ln|min|max|arg|argmin|argmax|sin|cos|tan|tanh|sup|inf|lim|det|diag|sign|sgn|softmax|sigmoid|relu|mlp|concat|attention|var|cov|tr|dim|rank|mod|and|if|for|otherwise|else|all|subject|with|where|loss|kl|mse|ce|norm)$/i;
const NUMBER = /^\((?:[A-Z]|S)?\.?\d+(?:[.-]\d+)*[a-z]?\)$/;

/** 顶格的行里，这些不是公式：列表、「where …」半句话、统计数（「*p < 0.05」「F(1,143) = 30.85」）、原文直接写出来的 LaTeX */
const NOT_ALONE = /^[•●○▪–-]\s|^(?:where|and|with|for|notes?)\b|\\|95%|\bp\s*[<=≤]\s*\.?\d|^[^\p{L}]*(?:p|n|r|t|f|df|sd)\s*(?:[=<>≤≥]\s*[−-]?[\d.]|\(\d)|\bF\s*\(?\d|^[^(]*\)\.?$/iu;
const BRACKETS = /^[\s⎛-⎳{}()[\]|]+$/;

/** 高括号是上、中、下几截拼的，中间那截还重复好几次：每个括号只留一个。没有最上面那截就用剩下的第一截 */
const TALL = [['{', '⎧', '⎨⎩⎪'], ['}', '⎫', '⎬⎭'], ['(', '⎛', '⎜⎝'], [')', '⎞', '⎟⎠'], ['[', '⎡', '⎢⎣'], [']', '⎤', '⎥⎦']];
const wholeBrackets = (text) => TALL.reduce((t, [whole, top, rest]) => {
  const parts = new RegExp(`[${rest}]`, 'g');
  return t.includes(top) ? t.replaceAll(top, ` ${whole} `).replace(parts, ' ') : t.replace(parts, (c, at) => (t.search(parts) === at ? ` ${whole} ` : ' '));
}, text);

const inked = (s) => s.replace(/\s/g, '').length;
const wordsOf = (text) => (text.match(/[A-Za-z\u00c0-\u024f]{3,}/g) || []).filter((w) => !NAMES.test(w)).length;
const mathShare = (s) => Math.max(s.math || 0, (s.text.match(SYMBOL) || []).length / Math.max(1, inked(s.text)));

/**
 * @param {object[]} segs 按阅读顺序排好的行段
 * @param {{ cols: Map<string, { left: number, right: number }>, body: number, leading: number, skip: (s: object, i: number) => boolean }} context
 * @returns {Map<object, { text: string, first: object, last: object, segs: object[] }>} 行段 → 它所在的那条公式
 */
export function findFormulas(segs, { cols, body, leading, skip }) {
  const place = (s) => cols.get(s.col);
  const inset = (s, by = 0.6) => { const c = place(s); return c && s.x0 - c.left > body * by; };
  const rows = new Map();
  for (const s of segs) if (rows.has(s.page)) rows.get(s.page).push(s); else rows.set(s.page, [s]);
  const beside = (s) => rows.get(s.page).filter((o) => o !== s && Math.abs(o.y - s.y) < body * 0.7);
  /** 右边单独排着编号「(3)」：这一行是公式，里面有单词也算 */
  const numbered = (s) => s.text.includes('=') && s.chars < 120 && beside(s).some((o) => NUMBER.test(o.text) && o.x0 - s.x1 > body * 2);
  /** 顶格排的公式：上下和正文隔得比行距宽。段落里刚好全是符号的一行不是 */
  const apart = (s) => (s.math || 0) + mathShare(s) > 0.5 && !NOT_ALONE.test(s.text) && !/<\s*\|/.test(s.text) && inked(s.text) >= 5
    && !rows.get(s.page).some((o) => o !== s && o.x0 < s.x1 && o.x1 > s.x0 && wordsOf(o.text) > 1 && Math.abs(o.y - s.y) < leading * 1.2);
  const core = (s, i) => {
    if (skip(s, i)) return false;
    if (numbered(s)) return true;
    if (!(inset(s, NOT_ALONE.test(s.text) ? 0.8 : 0.6) || apart(s)) || s.size < body * (s.math > 0.25 && s.text.includes('=') ? 0.7 : 0.85) || s.size > body * 1.3 || s.bold) return false;
    const words = wordsOf(s.text);
    const share = mathShare(s);
    return RELATION.test(s.text) ? (words <= 1 && share > 0.25) || (words <= 5 && share > 0.5) || (share > 0.3 && s.math > 0.25 && !/\p{L}{4}/u.test(s.text)) : (s.chars ?? inked(s.text)) >= 5 && words === 0 && share > 0.5 && (s.math || 0) > 0.3;
  };
  // 求和的上下限、分子分母、括号的碎片、编号
  const piece = (s, i) => !skip(s, i) && !s.bold && (BRACKETS.test(s.text) || NUMBER.test(s.text) || (wordsOf(s.text) <= 1 && inset(s) && (mathShare(s) > 0.3 || inked(s.text) <= 6)));
  // 贴着公式、比正常行距还近的几个字：粗体的变量、顶格的分子分母
  const touching = (s, o) => o.page === s.page && (o.col === s.col || [o.col, s.col].some((c) => c.endsWith('one'))) 
    && ((Math.abs(o.y - s.y) < leading * 0.85 && s.x0 - o.x1 < body * 4 && o.x0 - s.x1 < body * 4) || (Math.abs(o.y - s.y) < body * 0.5 && (NUMBER.test(s.text) || NUMBER.test(o.text))));
  const scrap = (s, list) => wordsOf(s.text) === 0 && inked(s.text) <= 12 && list.some((o) => touching(s, o));
  const group = new Map();
  for (let i = 0; i < segs.length; i += 1) {
    if (group.has(segs[i]) || !core(segs[i], i)) continue;
    const list = [segs[i]];
    for (const step of [-1, 1]) {
      for (let j = i + step; j >= 0 && j < segs.length; j += step) {
        const s = segs[j];
        const near = list.some((o) => o.page === s.page && (o.col === s.col || Math.abs(o.y - s.y) < body * 0.5) && Math.abs(o.y - s.y) <= leading * 1.45);
        if (!near || group.has(s) || !(core(s, j) || piece(s, j) || scrap(s, list))) break;
        list.push(s);
      }
    }
    for (const s of list) group.set(s, list);
  }
  // 一条公式的几块被认成了左栏、右栏，阅读顺序就隔开了：贴着的并回来
  for (let again = true; again;) {
    again = false;
    for (const [i, s] of segs.entries()) {
      const mine = group.get(s);
      if (!mine && (skip(s, i) || !scrap(s, [s]))) continue;
      const other = rows.get(s.page).find((o) => group.has(o) && group.get(o) !== mine && touching(s, o));
      if (!other) continue;
      const list = group.get(other);
      for (const o of mine || [s]) { list.push(o); group.set(o, list); }
      again = true;
    }
  }
  for (const list of new Set(group.values())) {
    const lines = [];
    for (const s of list.sort((a, b) => b.y - a.y || a.x0 - b.x0)) {
      const line = lines.at(-1);
      if (line && line[0].y - s.y < body * 0.35) line.push(s); else lines.push([s]);
    }
    const text = wholeBrackets(lines.map((l) => l.sort((a, b) => a.x0 - b.x0).map((s) => s.formula ?? s.text).join(' ')).join(' ')).replace(/[\ue000-\uf8ff\p{Cc}]/gu, '').replace(/\s+/g, ' ').trim(); // 大括号的碎片是字体自己的编号，显示不出来
    const made = { text, segs: list, first: lines[0][0], last: lines.at(-1).at(-1) };
    for (const s of list) group.set(s, made);
  }
  return group;
}
