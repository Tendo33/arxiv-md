/**
 * 论文标题和作者。多数网页标得清楚；有的论文自己排版首页，网页里只有一段大号字，这时不能拿第一个章节标题（「1 Introduction」）顶替。
 */
const squeeze = (text) => text.replace(/\s+/g, ' ').trim();
const letters = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const PLACEHOLDER = /^arXiv(?: Paper)?[\s:]*[\w./-]*\d{4,}(?:v\d+)?$|^[\d.]+(?:v\d+)?$/i; // 查不到资料时先填的编号
const OPENING = 12; // 标题在最前面这几段里
const LONGEST = 300;

/** 在副本上去掉脚注，换行当空格 */
function textOf(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll('.ltx_pubnotes, .ltx_note').forEach((note) => note.remove());
  copy.querySelectorAll('br, .ltx_break').forEach((br) => br.replaceWith(el.ownerDocument.createTextNode(' ')));
  return squeeze(copy.textContent);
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
  if (own && textOf(own)) return textOf(own);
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

const PLACE = /\b(?:Universit\w*|Institut\w*|Laborator\w+|Department|Dept|School|College|Academy|Cent(?:er|re)|Research|Technology|Inc|Corp|Ltd|GmbH|LLC|Team)\b|\b[A-Z]\w* AI\b/;
const ADDRESS = /\S*@\S+/g;
const ASIDE = /\([^)]*\)|\\[a-z]+\d*|https?:\/\/.*|\bORCID\b.*|\{\}[\^_]?/gi;
const LONGEST_NAME = 80;
const namesIn = (line) => line.split(/[,;&⋅·]|\s+and\s+|^\s*and\s+|[\u2002\u2003]+|\u00a0{2,}/).map((name) => squeeze(name.replace(/[*∗†‡§¶^\d]+/g, ' ')));

/** 没有外部资料时从页面取人名。几个人常写在一格里，后面几行是单位和邮箱 */
export function authorsOnPage(document) {
  const names = [];
  for (const person of document.querySelectorAll('.ltx_authors .ltx_personname')) {
    const copy = person.cloneNode(true);
    copy.querySelectorAll('.ltx_note, .ltx_contact, .ltx_author_notes').forEach((x) => x.remove());
    copy.querySelectorAll('sup').forEach((x) => x.replaceWith(document.createTextNode(' ')));
    copy.querySelectorAll('br, .ltx_break').forEach((x) => x.replaceWith(document.createTextNode('\n')));
    copy.querySelectorAll('.ltx_p').forEach((x) => x.append('\n'));
    const before = names.length;
    let reached = false; // 邮箱后面的行是单位、地址
    for (const line of copy.textContent.split('\n')) {
      if (!squeeze(line)) continue;
      const people = line.replace(ADDRESS, '').replace(ASIDE, ' ');
      if (reached || PLACE.test(line) || !squeeze(people)) { if (names.length > before) break; continue; }
      names.push(...namesIn(people));
      reached = ADDRESS.test(line);
      ADDRESS.lastIndex = 0;
    }
  }
  const people = [...new Set(names)].filter((name) => /\p{L}{2}/u.test(name) && name.length < LONGEST_NAME);
  // 署名就是机构，或者名字和单位写在一行：原样留着，好过没有
  return people.length ? people : Array.from(document.querySelectorAll('.ltx_authors .ltx_personname'), textOf).filter((name) => name && name.length < LONGEST_NAME);
}
