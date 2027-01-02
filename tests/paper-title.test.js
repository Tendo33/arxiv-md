/** 首页自己排版的论文：标题不能是第一个章节名；粗体的标题还是标题；作者写在一格里也分得开 */
import { parseHTML } from 'linkedom';
import { convertPaperHtml } from '../src/core/converter/paper-markdown';
import { authorsOnPage } from '../src/core/converter/paper-authors';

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

const page = (inside) => parseHTML(`<!doctype html><html><body><article class="ltx_document">${inside}${section}</article></body></html>`).document;
const p = (inside) => `<p class="ltx_p">${inside}</p>`;
const bold = (inside) => `<span class="ltx_text ltx_font_bold">${inside}</span>`;
const heading = '<h1 class="ltx_title ltx_title_document">How Models Read</h1>';
const box = (...inside) => `<div class="ltx_authors">${inside.map((x) => `<span class="ltx_creator"><span class="ltx_personname">${x}</span></span>`).join('')}</div>`;

test.each([
  ['a line under the title', p(bold('How Models Read')) + p('Ada Lovelace<sup>1</sup>, Alan de la Turing<sup>2</sup>, and Xing Yan<sup>3,*</sup>') + p('<sup>1</sup>School of Logic, Dongguan 523808, China'), ['Ada Lovelace', 'Alan de la Turing', 'Xing Yan']],
  ['bold names over two lines', p(`${bold('Ada Lovelace')}<sup>1</sup> ${bold('Alan Turing')}<sup>2</sup>`) + p(`${bold('Xing Yan')}<sup>1</sup>`), ['Ada Lovelace', 'Alan Turing', 'Xing Yan']],
  ['a small table', `<table><tr><td>Ada Lovelace</td><td>Alan Turing</td></tr><tr><td>Independent Researcher</td><td>University of Nowhere</td></tr></table>${p('29 December 2026')}`, ['Ada Lovelace', 'Alan Turing']],
  ['a line after the abstract', `<div class="ltx_abstract">${p('Short Words')}</div>${p('ADA V. LOVELACE')}`, ['ADA V. LOVELACE']],
  ['nothing but labels and sentences', p('Working Paper') + p('Research Article') + p('We study how models read.') + p('Santa Barbara, CA 93106'), []],
])('authors without a box of their own: %s', (_, inside, names) => {
  expect(authorsOnPage(page(inside), 'How Models Read')).toEqual(names);
});

test('commands the page converter does not know: names lose the codes stuck to them, the title comes first', () => {
  const top = `<div class="ltx_para"><span class="ltx_ERROR undefined">\\addauthor</span>\n<p class="ltx_p">Ada Lovelace1,2,eq <span class="ltx_ERROR undefined">\\addauthor</span>Xinhai Yanwhu <span class="ltx_ERROR undefined">\\addauthorbreak</span>Libing Wucorresponding <span class="ltx_ERROR undefined">\\addaffiliation</span>whuWuhan University</p></div>`;
  expect(authorsOnPage(page(top + heading))).toEqual(['Ada Lovelace', 'Xinhai Yan', 'Libing Wu']);
  expect(convert(top + heading).markdown.split('\n---\n')[1].trim()).toMatch(/^# How Models Read\n\nAda Lovelace/);
});

test('what a command left above the title goes, words and links stay', () => {
  const left = (text) => `<div class="ltx_para"><span class="ltx_ERROR undefined">\\reportnumber</span><p class="ltx_p">${text}</p></div>`;
  const { markdown } = convert(left('001') + left('namesep= ,pairsep= and ,type=book') + left('Written in honour of Ada') + left('[https://example.org/a]') + heading);
  expect(markdown).not.toMatch(/001$|pairsep/m);
  expect(markdown.split('\n---\n')[1].trim()).toMatch(/^# How Models Read\n\nWritten in honour of Ada\n\n.*example\.org/);
});

test.each([
  ['places are not people', box('Chetan Ghate<br class="ltx_break">ISI–Delhi', 'ISGH', '& CAMA', 'Code', 'data', 'Subhadeep Halder<br class="ltx_break">NYU Abu Dhabi'), ['Chetan Ghate', 'Subhadeep Halder']],
  ['the university stuck to the name', box('Xun TangRice University'), ['Xun Tang']],
  ['several people side by side in one box', box(['Pranshu Jena', 'Umesh C. Pati'].map((n) => `<span class="ltx_p">${bold(n)}</span><span class="ltx_p">Department of ECE</span><span class="ltx_p">India</span>`).join('')), ['Pranshu Jena', 'Umesh C. Pati']],
  ['numbers between names', box('Hadi Al Khansa <sup>1</sup> Chaymaa Abbas <sup>1</sup> AND Mariette Awad <sup>1</sup>'), ['Hadi Al Khansa', 'Chaymaa Abbas', 'Mariette Awad']],
  ['the template was not filled in', box('Author Name'), []],
  ['one word is a name when there is nothing else', box('DeepSeek-AI'), ['DeepSeek-AI']],
])('author box: %s', (_, inside, names) => {
  expect(authorsOnPage(page(heading + inside), 'How Models Read')).toEqual(names);
});

const headed = (title, more = '') => convertPaperHtml({
  html: `<!doctype html><html><body><article class="ltx_document"><h1 class="ltx_title ltx_title_document">${title}</h1>${more}${section}</article></body></html>`,
  arxivId: '2612.00001', source: 'arxiv-html', pageUrl: 'https://arxiv.org/html/2612.00001',
});
const math = (shown, tex) => `<math class="ltx_Math" alttext="${tex}" display="inline"><semantics>${shown}<annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;

test('a formula in the title is written once in the properties and the file name', () => {
  const { title, markdown } = headed(`Lifting from ${math('<msub><mi>GL</mi><mn>3</mn></msub>', '\\mathrm{GL}_{3}')} to ${math('<msup><mn>10</mn><mrow><mi>n</mi><mo>+</mo><mn>1</mn></mrow></msup>', '10^{n+1}')}`);
  expect(title).toBe('Lifting from GL_3 to 10^(n+1)');
  expect(firstHeading(markdown)).toBe('# Lifting from $\\mathrm{GL}_{3}$ to $10^{n+1}$');
});

test('the space given to a line break is not part of the title', () => {
  const { title, markdown } = headed('Direct Your Avatar [.12em]in Real Time');
  expect(title).toBe('Direct Your Avatar in Real Time');
  expect(firstHeading(markdown)).toBe('# Direct Your Avatar in Real Time');
});

test('headings end without the full stop or colon they had at the start of a line', () => {
  const head = (text) => `<section class="ltx_paragraph"><h5 class="ltx_title ltx_title_paragraph">${text}</h5><div class="ltx_para"><p class="ltx_p">Some words.</p></div></section>`;
  const { markdown } = headed('How Models Read', ['Training.', '<span class="ltx_text ltx_font_bold">Keywords:</span>', 'Revisiting Wang et al.', 'Proof of Theorem B.1.', 'Why does it work?'].map(head).join(''));
  const heads = markdown.match(/^##### .*$/gm).map((line) => line.slice(6).replace(/\*/g, ''));
  expect(heads).toEqual(['Training', 'Keywords', 'Revisiting Wang et al.', 'Proof of Theorem B.1', 'Why does it work?']);
});
