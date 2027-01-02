/**
 * 论文标题。多数网页标得清楚；有的论文自己排版首页，网页里只有一段大号字，这时不能拿第一个章节标题（「1 Introduction」）顶替。
 */
export const squeeze = (text) => text.replace(/\s+/g, ' ').trim();
export const letters = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const PLACEHOLDER = /^arXiv(?: Paper)?[\s:]*[\w./-]*\d{4,}(?:v\d+)?$|^[\d.]+(?:v\d+)?$/i; // 查不到资料时先填的编号
const SPACING = /\[-?[\d.]+\s*(?:em|ex|pt|cm|mm|in)\]/g; // 换行命令的间距参数「[.12em]」
const OPENING = 12; // 标题在最前面这几段里
const LONGEST = 300;

/** 公式写成读得懂的字：「GL_3」「10^5」「(∞,n)」。网页里同一条公式写了三遍（显示的、LaTeX、替代文字），只读显示的 */
function formulaText(node) {
  const kids = Array.from(node.children || []);
  const name = (node.localName || node.nodeName).toLowerCase();
  if (name === 'annotation' || name === 'annotation-xml') return '';
  const [base, low, high] = kids.map(formulaText);
  const mark = (sign, part) => (part ? sign + (part.length > 1 && !/^\d+$/.test(part) ? `(${part})` : part) : '');
  if (name === 'msub') return base + mark('_', low);
  if (name === 'msup') return base + (/^['′″‴*∗†‡∘]+$/.test(low) ? low : mark('^', low));
  if (name === 'msubsup') return base + mark('_', low) + mark('^', high);
  if (name === 'mfrac') return `${base}/${low}`;
  return kids.length ? kids.map(formulaText).join('') : node.textContent.replace(/[\u2061-\u2064]/g, '').trim();
}

/** 在副本上去掉脚注，换行当空格 */
export function textOf(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll('.ltx_pubnotes, .ltx_note').forEach((note) => note.remove());
  copy.querySelectorAll('math').forEach((math) => math.replaceWith(el.ownerDocument.createTextNode(formulaText(math))));
  copy.querySelectorAll('br, .ltx_break').forEach((br) => br.replaceWith(el.ownerDocument.createTextNode(' ')));
  return squeeze(copy.textContent.replace(SPACING, ' '));
}

/** 第一个章节或摘要之前的段落 */
function openingLines(root) {
  const lines = [];
  for (const el of root.querySelectorAll('.ltx_p, .ltx_title, .ltx_abstract')) {
    if (!el.matches('.ltx_p') || lines.length === OPENING) break;
    if (!el.querySelector('.ltx_p') && textOf(el)) lines.push(el);
  }
  return lines;
}

/** 整段是大号字 */
function isLarge(line) {
  const sized = [line, ...line.querySelectorAll('[style*="font-size"]')].find((el) => Number(/font-size:\s*(\d+)/.exec(el.getAttribute('style') || '')?.[1]) >= 120);
  return Boolean(sized) && textOf(sized).length >= textOf(line).length * 0.9;
}

const isBold = (line) => textOf(line).length >= 20 && Array.from(line.querySelectorAll('.ltx_font_bold')).some((el) => textOf(el) === textOf(line));

/** 排版命令的参数，不是话：没有连着的两个词，或者是「名字=值」 */
const isLeftover = (line) => !line.querySelector('img, svg, math, .ltx_note') && !/https?:/.test(textOf(line)) && (/\w=/.test(textOf(line)) || !/\p{L}{2,}[,.]? \p{L}{2,}/u.test(textOf(line)));

const LABEL = /^(?:(?:research|original|review) )?(?:article|paper|letter|preprint|review|technical report)$/i;

/** 首页上写标题的那几段：对得上已知标题的，或者最前面的大号字 */
function titleLines(lines, given) {
  if (given) {
    for (let from = 0; from < lines.length; from += 1) {
      for (let to = from + 1; to <= Math.min(from + 3, lines.length); to += 1) {
        if (letters(lines.slice(from, to).map(textOf).join('')) === letters(given)) return lines.slice(from, to);
      }
    }
    return [];
  }
  const from = lines.findIndex((line, i) => (isLarge(line) || (i === 0 && isBold(line))) && !LABEL.test(textOf(line)));
  if (from < 0 || from > 3 || lines.slice(0, from).some((line) => textOf(line).length > 40)) return []; // 前面只会有报告编号、「Research Article」
  const more = /[:–—]$/.test(textOf(lines[from])) && lines[from + 1] && isLarge(lines[from + 1]);
  return lines.slice(from, from + (more ? 2 : 1));
}

/**
 * 认出标题，并保证正文第一行就是它。
 * @param {Element} root 正文
 * @param {string} [known] 摘要页或接口给的标题
 */
export function settleTitle(root, known = '') {
  const own = root.querySelector('.ltx_title_document') || Array.from(root.querySelectorAll('h1.ltx_title')).find((h) => !/\bltx_title_\w/.test(h.getAttribute('class')));
  if (own && textOf(own)) {
    // 标题前面可能排着作者（IEEE 的新模板），也可能是网页转换器没认出的命令留下的参数（「001」「bibarxiv」）
    openingLines(root).filter(isLeftover).forEach((line) => line.remove());
    root.prepend(own);
    return textOf(own).replace(/^[\s:]+/, ''); // 开头的图标没有字，只剩「: Direct Your Avatar」
  }
  const given = PLACEHOLDER.test(squeeze(known)) ? '' : squeeze(known);
  const lines = openingLines(root);
  const found = titleLines(lines, given);
  const read = found.map(textOf).join(' ');
  const title = given || (read.length <= LONGEST ? read : '');
  if (!title) return '';
  const heading = root.ownerDocument.createElement('h1');
  heading.setAttribute('class', 'ltx_title ltx_title_document');
  heading.textContent = title;
  for (const line of found) {
    heading.append(...Array.from(line.querySelectorAll('.ltx_note')).filter((note) => !note.parentElement.closest('.ltx_note'))); // 标题上的脚注跟着走
    line.remove();
  }
  root.prepend(heading);
  return title;
}
