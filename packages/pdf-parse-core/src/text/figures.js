/** 图里的字：坐标轴上的数、图例、流程图方框里的词。它们不是正文，归到那张图的图注下面 */

const FIGURE = /^(?:(?:extended data |supplementary )?fig(?:ure)?\.?)\s*(?:S|[A-Z]\.?)?\d+/i;
const SMALL_WORD = /(?<![\p{L}\d])(?:the|of|and|to|in|a|an|is|are|was|were|for|with|that|by|on|from|as|we|this|which|at|be)(?![\p{L}\d])/giu;
/** 一节的标题：「3.2 Results」「3 | Results」「Methods」 */
const NUMBERED = /^(?:(?:\d+\.)*\d{1,2}|[A-Z](?:\.\d+)+)\.?\s+(?:\|\s*)?\p{Lu}\p{L}{2}/u;
const NAMED = /^(?:abstract|introduction|background|results?|discussion|conclusions?|methods?|materials and methods|references|limitations)\b/i;
const EQUATION = /\(\d{1,3}[a-z]?\)$|^\(?\d{1,3}[a-z]?\)$/;
const ELSEWHERE = /https?:|doi\.org|^www\.|^[*†‡§]+\s?\p{L}|^\p{Lu}{2,}\s?[=:]\s?\p{L}+ \p{L}+.*[,;]|^(?:table|notes?|sources?|abbreviations?)\b|^(?:\d{1,2}|[•▪◦‣●∙])[.)]?\s+\p{L}+(?:\s+\p{L}+){5}/iu;

const FEW = 3; // 只有一两截的多半是上一段或表格注释的尾巴，留在原处

const words = (text) => text.split(/\s+/).length;
/** 像一句话：词多，而且有 the、of 这样的词 */
const isSentence = (text) => words(text) >= 7 && (text.match(SMALL_WORD) || []).length >= Math.max(2, words(text) * 0.12);

/**
 * 从每条图注往上，把碎字收进来，碰到正文、标题、表格、别的图注就停。
 * @param {object[]} all 全文的行（已经标好 col）
 * @param {{pages:object[], cols:Map, body:number, font:string, leading:number, isCaption:(s:object) => boolean}} look
 * @returns {Map<object, object[]>} 图注那一行 → 图里的字，从上到下
 */
export function wordsInFigures(all, { pages, cols, body, font, leading, isCaption }) {
  const found = new Map();
  const taken = new Set();
  pages.forEach((page, n) => {
    const lines = all.filter((s) => s.page === n).sort((a, b) => b.y - a.y);
    const captions = lines.filter((s) => FIGURE.test(s.text) && isCaption(s));
    if (!captions.length) return;
    const stops = new Set();
    for (const [i, s] of lines.entries()) {
      const { left, right } = cols.get(s.col) || { left: 0, right: page.width };
      const inBody = Math.abs(s.size - body) <= 0.6 && s.font === font;
      const wide = s.x1 - s.x0 > (right - left) * 0.6;
      const above = lines.slice(0, i).findLast((o) => o.y > s.y + 1 && o.x0 < s.x1 && o.x1 > s.x0);
      const goesOn = above && stops.has(above) && above.y - s.y < Math.max(leading * 1.25, s.size * 1.5) && Math.abs(above.size - s.size) <= 0.6;
      if (s.table || isCaption(s) || goesOn || isSentence(s.text) || ELSEWHERE.test(s.text)
        || (s.size > body - 1 && (NUMBERED.test(s.text) || NAMED.test(s.text)))
        || (inBody && (wide || EQUATION.test(s.text) || (Math.abs(s.x0 - left) < 2 && /\p{L}{3}/u.test(s.text) && /[.:;,]$/.test(s.text))))) stops.add(s);
    }
    for (const c of captions) {
      const whole = c.col.endsWith('one');
      const near = lines.filter((s) => s.y > c.y + 1 && (whole || s.col === c.col || s.col.endsWith('one'))).reverse();
      const end = near.findIndex((s) => stops.has(s));
      if (end < 0 && n === 0) continue; // 第一页最上面是题目和作者
      const mine = (end < 0 ? near : near.slice(0, end)).filter((s) => !taken.has(s));
      if (mine.length < FEW) continue;
      for (const s of mine) taken.add(s);
      found.set(c, mine.reverse());
    }
  });
  return found;
}
