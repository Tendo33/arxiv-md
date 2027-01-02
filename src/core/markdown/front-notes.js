/**
 * 论文首页的附带信息：会议、期刊、DOI、单位、代码地址、共同贡献说明……
 * 网页把它们藏在标题或摘要后面的一排注号里，导出来就是「[^note-1][^note-2]…」，不写明各是什么。这里合成一段写明白的话，放在作者下面。
 */
import { copyChildren } from '../../utils/dom.js';

const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** 排版用的：页眉、页码、书号、投稿编号、授权图标 */
const LAYOUT = /^(?:isbn|submissionid|price|copyright|copyrightyear|journalyear|heading|shortheadings|firstpage|pagerange|volume|runningauthor|runningtitle|cc-license|authors|biography)$/;
/** 模板里没填的 */
const UNFILLED = /X{4,}|20XX|Full Conference Name|APS\/123-QED|^arXiv\.?$/;
/** 网页没说是哪位作者，单写出来没有意思 */
const NOBODY = /^(?:equal contribution|corresponding author)s?\.?$/i;
/** 本身就是一句完整的话，不用再说它是什么 */
const SENTENCE = /^(?:|thanks|note|corresponding|equal-contributors|affiliationnotice|footnotetext)$/;
const NAMES = { booktitle: 'Conference', conference: 'Conference', journal: 'Journal', doi: 'DOI', ccs: 'CCS concepts', preprint: 'Preprint', institutetext: 'Affiliations', affiliation: 'Affiliations', credit: 'Contributions', email: 'Email', software: 'Software', facilities: 'Facilities' };
const ORDER = ['Conference', 'Journal', 'DOI', 'Preprint'];

const roleOf = (note) => /\bltx_role_([\w-]+)/.exec(note.getAttribute('class') || '')?.[1] || '';

function contentOf(doc, note) {
  const span = doc.createElement('span');
  copyChildren((note.querySelector('.ltx_note_content') || note).cloneNode(true), span);
  span.querySelectorAll('.ltx_note').forEach((inner) => { // 单位后面又套着一个邮箱
    const own = contentOf(doc, inner);
    inner.replaceWith(own.text ? `, ${own.text}` : '');
  });
  const mark = span.querySelector('.ltx_note_mark')?.textContent.trim() || '';
  const type = flat(span.querySelector('.ltx_note_type')?.textContent || '').replace(/:$/, '');
  span.querySelectorAll('.ltx_note_mark, .ltx_note_type, .ltx_note_name, .ltx_tag_note').forEach((el) => el.remove());
  span.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  const text = flat(span.textContent).replace(/ ,/g, ',');
  if (!span.querySelector('a[href], .ltx_Math, img')) span.textContent = text;
  return { span, mark, type, text };
}

/** 网址、DOI 写成能点的链接 */
function linked(doc, span, text, role) {
  const doi = role === 'doi' && /^10\.\d{4,}\/\S+$/.test(text) ? `https://doi.org/${text}` : '';
  const href = doi || (/^https?:\/\/\S+$/.test(text) && !span.querySelector('a[href]') ? text : '');
  if (!href) return span;
  const a = doc.createElement('a');
  a.setAttribute('href', href);
  a.textContent = text;
  return a;
}

/** 在把脚注编号之前调用 */
export function gatherFrontNotes(doc) {
  // arXiv 常用模板印在标题下面的一行
  Array.from(doc.querySelectorAll('.ltx_p')).slice(0, 8).forEach((p) => { if (/^a preprint$/i.test(flat(p.textContent))) p.remove(); });
  const page = doc.querySelector('.ltx_title_document')?.parentElement;
  const isTop = (note) => Boolean(page) && note.parentElement === page;
  const notes = Array.from(doc.querySelectorAll('.ltx_note, .ltx_pubnotes'))
    .filter((note) => isTop(note) && !/^footnote/.test(roleOf(note)))
    .flatMap((note) => (note.matches('.ltx_pubnotes') ? Array.from(note.querySelectorAll('.ltx_pubnote')) : [note]));
  if (!notes.length) return;

  const groups = new Map();
  const seen = new Set();
  for (const note of notes) {
    const role = roleOf(note);
    const { span, mark, type, text } = contentOf(doc, note);
    const levels = role === 'ccs' && note.textContent.replace(/^\s*CCS:\s*/, '').trim().split(/\u00a0\s*/).map(flat).filter(Boolean);
    if (LAYOUT.test(role) || UNFILLED.test(text) || NOBODY.test(text) || !/[\p{L}\d]{2}/u.test(text) || seen.has(text)) continue;
    seen.add(text);
    const name = NAMES[role] || (SENTENCE.test(role) ? '' : type && type[0].toUpperCase() + type.slice(1));
    if (levels?.length > 1) span.textContent = levels.join(' → '); // 分类的两级之间，网页只空了一格
    const node = linked(doc, span, text, role);
    if (role === 'institutetext' && /^\d+$/.test(mark)) {
      const sup = doc.createElement('sup');
      sup.textContent = mark;
      node.prepend(sup, ' ');
    }
    // ACM 的会议写两遍，论文集名（booktitle）带简称和日期，有它就够；作者改过几次的，以最后一次为准
    if (name === 'Conference' && groups.get(name)?.role === 'booktitle' && role !== 'booktitle') continue;
    if (name === 'Conference') groups.delete(name);
    const key = name || `\0${groups.size}`;
    if (!groups.has(key)) groups.set(key, { name, role, nodes: [] });
    groups.get(key).nodes.push(node);
  }
  doc.querySelectorAll('.ltx_pubnotes').forEach((box) => { if (isTop(box)) box.remove(); });
  notes.forEach((note) => note.remove());
  if (!groups.size) return;

  const rank = ({ name }) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);
  const p = doc.createElement('p');
  p.className = 'ltx_p';
  Array.from(groups.values()).sort((a, b) => rank(a) - rank(b)).forEach(({ name, nodes }, i) => {
    p.append(i ? ' · ' : '', name ? `${name}: ` : '');
    nodes.forEach((node, k) => p.append(k ? '; ' : '', node));
  });
  (Array.from(doc.querySelectorAll('.arxivmd-places')).at(-1) || doc.querySelector('.ltx_authors') || doc.querySelector('.ltx_title_document')).after(p);
}
