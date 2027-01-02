/**
 * 没有外部资料时，从网页里读出作者。多数网页有专门的作者栏；有的论文自己排版首页，作者只写在标题下面的普通段落或小表格里。
 * 认不准的宁可空着：写错的作者会跟着进引用格式。
 */
import { letters, squeeze, textOf } from './paper-title.js';

export const PLACE = /\b(?:Universit\w*|Institut\w*|Laborator\w+|Labs?|Department|Dept|School|College|Academy|Cent(?:er|re)|Bank|Research|Technology|Inc|Corp|Ltd|GmbH|LLC|Team)\b|\b[A-Z]\w* AI\b|\b[A-Z]{2} \d{5}\b|\b(?:NYU|MIT|UCLA|UCL|ETH|EPFL|KAIST|CMU)\b/;
const ADDRESS = /\S*@\S+/g;
const ASIDE = /\([^)]*\)|\\[a-z]+\d*|https?:\/\/.*|\bORCID\b.*|\{\}[\^_]?/gi;
const LONGEST_NAME = 80;
const MARK = '\ue001'; // 上标（单位编号）所在的位置，也是两个人之间的分界
const BOLD = '\ue002';
const SPLIT = /[,;&⋅·\ue001]|\s+and\s+|^\s*and\s+|[\u2002\u2003]+|\u00a0{2,}/i;
const namesIn = (line) => line.replaceAll(BOLD, ' ').split(SPLIT).map((name) => squeeze(name.replace(/[*∗†‡§¶^\d]+/g, ' ')));

const WORD = /^(?:\p{Lu}[\p{L}'’.-]*|de|da|del|della|der|den|van|von|di|dos|la|le|el|al|bin|ibn|ten|ter)$/u;
const NOT_A_NAME = /\b(?:abstract|article|author|code|conference|corresponding|data|draft|independent|introduction|journal|keywords?|letter|paper|preprint|project|report|researchers?|review|submitted|technical|version|website|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
export const looksLikeName = (name) => {
  const words = name.split(' ');
  return words.length >= 2 && words.length <= 5 && words.every((word) => WORD.test(word))
    && words.filter((word) => /^\p{Lu}[\p{L}'’-]+/u.test(word)).length >= (words.length > 2 ? 2 : 1) && !PLACE.test(name) && !NOT_A_NAME.test(name);
};

/** 去掉脚注，把换行、上标、粗体留成记号，一行一行给出来 */
function linesOf(el) {
  const copy = el.cloneNode(true);
  const text = (value) => el.ownerDocument.createTextNode(value);
  copy.querySelectorAll('.ltx_note, .ltx_pubnotes, .ltx_contact, .ltx_author_notes').forEach((x) => x.remove());
  copy.querySelectorAll('sup, math').forEach((x) => x.replaceWith(text(MARK)));
  copy.querySelectorAll('br, .ltx_break').forEach((x) => x.replaceWith(text('\n')));
  copy.querySelectorAll('.ltx_p').forEach((x) => x.append('\n'));
  copy.querySelectorAll('.ltx_font_bold').forEach((x) => x.prepend(BOLD));
  return copy.textContent.split('\n').filter((line) => squeeze(line.replace(/[\ue001\ue002]/g, '')));
}

/** 作者栏里的一格。几个人常写在一起，后面几行是单位和邮箱 */
function namesInBox(person) {
  const names = [];
  let past = false; // 已经读到单位、地址
  for (const line of linesOf(person)) {
    const people = line.replace(ADDRESS, '').replace(ASIDE, ' ');
    if (past) { // 一格里并排几个人：后面的人名和第一个一样是粗体
      if (line.trim().startsWith(BOLD)) names.push(...namesIn(people).filter(looksLikeName));
      continue;
    }
    if (PLACE.test(line) || !squeeze(people)) {
      const first = squeeze(line.replaceAll(BOLD, '').split(/\d|(?<=[a-z]{2})(?=[A-Z][a-z]+ )/)[0]); // 名字和单位粘在一起：「Xun TangRice University」
      if (!names.length && first !== squeeze(line) && looksLikeName(first)) names.push(first);
      past = names.length > 0;
      continue;
    }
    names.push(...namesIn(people));
    past = ADDRESS.test(line);
    ADDRESS.lastIndex = 0;
  }
  return names;
}

/** 第一章之前、不在标题、摘要、图里的每一行 */
function openingLines(document, title) {
  const lines = [];
  for (const el of document.querySelectorAll('.ltx_p, td, .ltx_section, section')) {
    if (el.matches('section, .ltx_section') || lines.length > 40) break;
    if (el.querySelector('.ltx_p, td') || el.closest('.ltx_title, .ltx_abstract, .ltx_note, figure, .ltx_authors, .ltx_equation')) continue;
    for (const line of linesOf(el)) {
      const plain = squeeze(line.replace(/[\ue001\ue002]/g, ' '));
      if (/^abstract\b/i.test(plain)) return lines;
      if (!letters(title).includes(letters(plain))) lines.push({ line, cell: el.matches('td') || Boolean(el.closest('td')) });
    }
  }
  return lines;
}

/** 整行都是人名才算。隔着单位又出现的，只认表格里的和同样是粗体的 */
function namesInOpening(document, title) {
  const names = [];
  let bold = false;
  let next = false;
  for (const { line, cell } of openingLines(document, title)) {
    const thick = line.trim().startsWith(BOLD);
    if (names.length && !next && !cell && !(bold && thick)) continue;
    const found = namesIn(line).filter((name) => name && !/^(?:for|on behalf of) the /i.test(name));
    next = found.length > 0 && !/[\d@:]/.test(line) && found.every(looksLikeName);
    if (!next) continue;
    if (!names.length) bold = thick;
    names.push(...found);
  }
  return names;
}

/** IEEE 的新模板，网页转换器不认识它的命令：「\addauthor」后面是名字，末尾粘着单位的代号 */
function namesAfterCommand(document) {
  const names = [];
  const codes = ['corresponding', 'corr', 'eq'];
  for (const command of document.querySelectorAll('.ltx_ERROR')) {
    const kind = /^\\add(author|affiliation)(?:break)?$/.exec(textOf(command))?.[1];
    if (!kind) continue;
    let after = command.nextSibling;
    while (after?.nodeType === 3 && !after.textContent.trim()) after = after.nextSibling;
    const text = squeeze(after?.nodeType === 3 || after?.matches?.('.ltx_p') ? (after.firstChild || after).textContent : '');
    if (kind === 'author') names.push(text);
    else codes.push(...(/^[a-z]+(?=[A-Z])/.exec(text) || []));
  }
  const code = new RegExp(`(?<=\\p{L})(?:${codes.join('|')})$`, 'u');
  return names.map((name) => squeeze(name.replace(/[\d*∗†‡].*$/, '')).replace(code, '')).filter(looksLikeName);
}

const NOBODY = /^(?:author name|anonymous authors?|technical report)$/i; // 模板里没填的
const NOT_ALONE = /^(?:[A-Z]{2,}(?:[–-].*)?|\p{Ll}.*)$/u; // 有别的人名时，这些是单位缩写、网址的说明

/**
 * @param {Document} document 整个网页
 * @param {string} [title] 已经认出的标题
 * @returns {string[]}
 */
export function authorsOnPage(document, title = '') {
  const boxes = Array.from(document.querySelectorAll('.ltx_authors .ltx_personname'));
  const found = [...new Set(boxes.flatMap(namesInBox))].filter((name) => /\p{L}{2}/u.test(name) && name.length < LONGEST_NAME && !NOBODY.test(name));
  const people = found.some((name) => name.includes(' ')) ? found.filter((name) => !NOT_ALONE.test(name) && !PLACE.test(name) && !/^(?:code|data|google)$/i.test(name)) : found;
  if (people.length) return people;
  // 署名就是机构，或者名字和单位写在一行：原样留着，好过没有
  const whole = boxes.map(textOf).filter((name) => name && name.length < LONGEST_NAME && !NOBODY.test(name));
  if (whole.length) return whole;
  const listed = namesAfterCommand(document);
  return [...new Set(listed.length ? listed : namesInOpening(document, title))];
}
