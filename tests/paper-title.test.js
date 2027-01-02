/** 首页自己排版的论文：标题不能是第一个章节名；粗体的标题还是标题；作者写在一格里也分得开 */
import { parseHTML } from 'linkedom';
import { convertPaperHtml } from '../src/core/converter/paper-markdown';
import { authorsOnPage } from '../src/core/converter/paper-title';

const section = '<section class="ltx_section"><h2 class="ltx_title ltx_title_section"><span class="ltx_tag ltx_tag_section">1 </span>Introduction</h2><div class="ltx_para"><p class="ltx_p">We study how models read and why it matters for everyone who uses them.</p></div></section>';
const line = (text, style = '') => `<div class="ltx_para"><p class="ltx_p ltx_align_center"><span class="ltx_text" style="${style}">${text}</span></p></div>`;
const convert = (top, title = '') => convertPaperHtml({
  html: `<!doctype html><html><body><article class="ltx_document">${top}${section}</article></body></html>`,
  arxivId: '2612.00001', source: 'arxiv-html', pageUrl: 'https://arxiv.org/html/2612.00001', paperInfo: { title },
});
const firstHeading = (md) => md.match(/^#+ .*$/m)[0];

test('the title from the abstract page wins over the first section', () => {
  const { title, markdown } = convert(line('How Models Read') + line('Ada Lovelace'), 'How Models Read');
  expect(title).toBe('How Models Read');
  expect(firstHeading(markdown)).toBe('# How Models Read');
  expect(markdown.match(/How Models Read/g)).toHaveLength(2); // front matter 一次，标题一次
  expect(markdown).toMatch(/^## 1 Introduction$/m);
});

test('a title set in two lines is one heading', () => {
  const { markdown } = convert(line('How Models Read:') + line('A Study'), 'How Models Read: A Study');
  expect(firstHeading(markdown)).toBe('# How Models Read: A Study');
  expect(markdown).not.toMatch(/^A Study$/m);
});

test('a note on the title moves with it', () => {
  const note = '<span class="ltx_note ltx_role_footnote"><sup class="ltx_note_mark">1</sup><span class="ltx_note_outer"><span class="ltx_note_content"><sup class="ltx_note_mark">1</sup>Written while visiting.</span></span></span>';
  const { title, markdown } = convert(line(`How Models Read${note}`), 'How Models Read');
  expect(title).toBe('How Models Read');
  expect(firstHeading(markdown)).toBe('# How Models Read[^note-1]');
  expect(markdown).toMatch(/^\[\^note-1\]: Written while visiting\.$/m);
});

test.each(['', 'arXiv Paper 2612.00001', '2612.00001'])('without a known title (%s) the large line at the top is read', (known) => {
  const { title, markdown } = convert(line('Research Article', 'font-size:120%;') + line('How Models Read', 'font-size:173%;') + line('Ada Lovelace', 'font-size:120%;'), known);
  expect(title).toBe('How Models Read');
  expect(markdown).toMatch(/^Ada Lovelace$/m);
});

test('nothing at the top looks like a title: no section name in its place', () => {
  const { title, markdown } = convert(line('Ada Lovelace'));
  expect(title).toBe('arXiv 2612.00001');
  expect(markdown).not.toMatch(/^title: .*Introduction/m);
});

test('headings set in bold or italic stay headings', () => {
  const { markdown } = convert('<h1 class="ltx_title ltx_font_bold ltx_title_document">How Models Read</h1><section class="ltx_section"><h2 class="ltx_title ltx_font_bold ltx_title_section">Results</h2><h3 class="ltx_title ltx_font_italic ltx_title_subsection">Speed</h3><div class="ltx_para"><p class="ltx_p">It is fast.</p></div></section>');
  expect(markdown.match(/^#+ .*$/gm)).toEqual(['# How Models Read', '## Results', '### Speed', '## 1 Introduction']);
});

test.each([
  ['Alexander Uhl<sup>1</sup>, Jérôme Pfeiffer<sup>1</sup>, <br class="ltx_break">and Andreas Wortmann<sup>2</sup>', ['Alexander Uhl', 'Jérôme Pfeiffer', 'Andreas Wortmann']],
  ['Ada Lovelace<br class="ltx_break">ada@example.org<br class="ltx_break">Google<br class="ltx_break">Mountain View, CA', ['Ada Lovelace']],
  ['<span class="ltx_p">Ada Lovelace, Alan Turing</span><span class="ltx_p">School of Logic, University of Nowhere, China</span>', ['Ada Lovelace', 'Alan Turing']],
  ['Google Quantum AI and Collaborators', ['Google Quantum AI and Collaborators']],
])('names in one box: %s', (inside, names) => {
  const { document } = parseHTML(`<!doctype html><html><body><div class="ltx_authors"><span class="ltx_creator"><span class="ltx_personname">${inside}</span></span></div></body></html>`);
  expect(authorsOnPage(document)).toEqual(names);
});
