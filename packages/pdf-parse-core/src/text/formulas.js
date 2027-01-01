// PDF 里单独成行的公式：文字层只剩一堆符号，上下标、分数线都没了。认出来合成一块，由 layout.js 写明在第几页，
// 免得被当成正文里的半句话。认法：缩进成行、没有几个普通单词，又有等号一类的符号或数学字体。

export const MATH_FONT = /^(?:CM(?:MI|SY|EX|BSY)|LMMath|MT(?:MI|SY|EX|GU)|MSBM|MSAM|rsfs|Euclid|Symbol|.*Math)/i;
const RELATION = /[=<>≤≥≈≃≅≡∼∝∈→↦⇒⇔≜≪≫≺⪯]|:=/;
const SYMBOL = /[=<>≤≥≈≃≅≡∼∝∈→↦⇒⇔∑∏∫∂∇√±×·∞∥∀∃∪∩⊂⊆⊕⊗+−|{}[\]()^_∗*/\d\u0370-\u03ff\u{1d400}-\u{1d7ff}]/gu;
const NAMES = /^(?:exp|log|ln|min|max|arg|argmin|argmax|sin|cos|tan|tanh|sup|inf|lim|det|diag|sign|sgn|softmax|sigmoid|relu|mlp|concat|attention|var|cov|tr|dim|rank|mod|and|if|for|otherwise|else|all|subject|with|where|loss|kl|mse|ce|norm)$/i;
const NUMBER = /^\((?:[A-Z]|S)?\.?\d+(?:[.-]\d+)*[a-z]?\)$/;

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
  const inset = (s) => { const c = place(s); return c && s.x0 - c.left > body * 0.8; };
  const core = (s, i) => {
    if (skip(s, i) || !inset(s) || s.size < body * 0.85 || s.size > body * 1.3 || s.bold) return false;
    const words = wordsOf(s.text);
    const share = mathShare(s);
    return RELATION.test(s.text) ? (words <= 1 && share > 0.25) || (words <= 5 && share > 0.5) : (s.chars ?? inked(s.text)) >= 5 && words === 0 && share > 0.5 && (s.math || 0) > 0.3;
  };
  // 求和的上下限、分子分母、括号的碎片、编号
  const piece = (s, i) => !skip(s, i) && !s.bold && (NUMBER.test(s.text) || (wordsOf(s.text) <= 1 && inset(s) && (mathShare(s) > 0.3 || inked(s.text) <= 6)));
  const group = new Map();
  for (let i = 0; i < segs.length; i += 1) {
    if (group.has(segs[i]) || !core(segs[i], i)) continue;
    const list = [segs[i]];
    for (const step of [-1, 1]) {
      for (let j = i + step; j >= 0 && j < segs.length; j += step) {
        const s = segs[j];
        const near = list.some((o) => o.page === s.page && (o.col === s.col || Math.abs(o.y - s.y) < body * 0.5) && Math.abs(o.y - s.y) <= leading * 1.45);
        if (!near || group.has(s) || !(core(s, j) || piece(s, j))) break;
        list.push(s);
      }
    }
    // 靠上、靠下的碎片可能是正文里的上下标：只留离公式主体近的
    const lines = [];
    for (const s of list.sort((a, b) => b.y - a.y || a.x0 - b.x0)) {
      const line = lines.at(-1);
      if (line && line[0].y - s.y < body * 0.35) line.push(s); else lines.push([s]);
    }
    const text = lines.map((l) => l.sort((a, b) => a.x0 - b.x0).map((s) => s.formula ?? s.text).join(' ')).join(' ').replace(/[\ue000-\uf8ff\p{Cc}]/gu, '').replace(/\s+/g, ' ').trim(); // 大括号的碎片是字体自己的编号，显示不出来
    const made = { text, segs: list, first: lines[0][0], last: lines.at(-1).at(-1) };
    for (const s of list) group.set(s, made);
  }
  return group;
}
