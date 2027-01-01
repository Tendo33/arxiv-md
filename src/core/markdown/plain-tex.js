/**
 * 90 年代的论文多用 plain TeX 写，网页里没有章节标题，只有单独成行的粗体「1. Introduction」、斜体「2.1. Duality」。
 * 认出来换成真正的标题，预览页和按问题挑章节才用得上。页面自己有章节标题时一概不动。
 */
const MOST = 160; // 比这长的不是标题
const NUMBER = /^(\d{1,2}(?:\.\d{1,2}){0,2})\.?\s+(?=\S)/;
const WHOLE = /^(?:abstract|acknowledge?ments?|references(?: and notes)?|bibliography|notes? added(?: in proof)?|appendix\b.*|appendices)\W*$/i;
const ABSTRACT = /^abstract\W*$/i;
const ELSEWHERE = 'table, figure, li, blockquote, .ltx_note, .ltx_bibliography, .ltx_theorem, .ltx_authors, .ltx_titlepage';

/** 整段只有一处粗体或斜体时，返回那一处 */
function styledWhole(p) {
  const inside = Array.from(p.childNodes).filter((node) => node.textContent.trim());
  const [only] = inside;
  return inside.length === 1 && only.nodeType === 1 && /\bltx_font_(?:bold|italic|slanted)\b/.test(only.getAttribute('class') || '') ? only : null;
}

/** 没有编号的小标题每个实词首字母大写；斜体的整句话不是 */
function inTitleCase(text) {
  if (!/^[A-Z(“"]/.test(text) || /[.,;:]$/.test(text)) return false;
  const words = text.match(/[A-Za-z][a-z]{3,}/g) || [];
  return words.length > 0 && words.length <= 10 && words.filter((word) => /^[A-Z]/.test(word)).length >= words.length * 0.8;
}

/** 章的编号要从头一个一个往下排：正文里的粗体列表、别处引来的编号对不上。节的编号可以跳过没认出来的几个 */
function follows(number, last) {
  const depth = number.length;
  if (depth === 1) return number[0] === (last[0] ?? 0) + 1;
  if (number.slice(0, -1).some((n, i) => n !== last[i])) return false;
  const step = number[depth - 1] - (last[depth - 1] ?? 0);
  return step > 0 && step <= 3;
}

export function markStyledHeadings(doc) {
  if (doc.querySelector('.ltx_title_section, .ltx_title_chapter, .ltx_title_appendix')) return 0;
  const found = [];
  let last = [];
  let first = true;
  for (const p of Array.from(doc.querySelectorAll('p.ltx_p'))) {
    const styled = styledWhole(p);
    if (!styled) continue;
    const text = styled.textContent.replace(/\s+/g, ' ').trim();
    if (!text || text.length > MOST || p.closest(ELSEWHERE)) continue;
    const bold = /\bltx_font_bold\b/.test(styled.getAttribute('class'));
    const centered = /\bltx_align_center\b/.test(p.getAttribute('class') || '');
    const numbered = NUMBER.exec(text);
    if (numbered) {
      const number = numbered[1].split('.').map(Number);
      if (first && number.length === 1 && number[0] === 0) last = [-1];
      if (!follows(number, last) || (number.length === 1 && !bold)) continue;
      first = false;
      last = number;
      found.push({ p, styled, level: number.length + 1, number: true });
    } else if (bold && WHOLE.test(text)) {
      found.push({ p, styled, level: 2 });
      if (!ABSTRACT.test(text)) last = last.slice(0, 1);
    } else if (!first && !centered && !bold && inTitleCase(text)) {
      found.push({ p, styled, level: Math.min(last.length, 2) + 2 });
    }
  }
  // 只有一个编号的，多半不是章节
  const sections = found.filter((x) => x.number && x.level === 2).length;
  const kept = found.filter((x) => sections > 1 || (!x.number && x.level === 2));
  for (const { p, styled, level, number } of kept) {
    const title = doc.createElement(`h${level}`);
    title.setAttribute('class', `ltx_title ltx_title_${['section', 'subsection', 'subsubsection'][Math.min(level, 4) - 2]}`);
    while (styled.firstChild) title.appendChild(styled.firstChild);
    // 「1. Introduction」写成「1 Introduction」，和有章节标题的论文一样；带着点会被当成列表
    if (number && title.firstChild?.nodeType === 3) title.firstChild.textContent = title.firstChild.textContent.replace(/^(\s*\d{1,2}(?:\.\d{1,2}){0,2})\.(?=\s)/, '$1');
    p.replaceWith(title);
  }
  return kept.length;
}

/** 脚注夹在两个段落之间时，那两段其实是同一段话，中间被脚注切开了 */
export function joinAroundNotes(doc) {
  for (const note of Array.from(doc.querySelectorAll('.ltx_para > .ltx_note'))) {
    const before = note.previousElementSibling;
    if (!before || before.nodeName !== 'P') continue;
    const after = note.nextElementSibling;
    before.appendChild(note);
    if (!after || after.nodeName !== 'P' || after.getAttribute('class') !== before.getAttribute('class')) continue;
    if (/^[\p{L}\p{N}(]/u.test(after.textContent)) before.appendChild(doc.createTextNode(' '));
    while (after.firstChild) before.appendChild(after.firstChild);
    after.remove();
  }
}
