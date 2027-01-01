import { convertPaperHtml } from '../src/core/converter/paper-markdown.js';

const line = (style, text, more = '') => `<div class="ltx_para"><p class="ltx_p${more}"><span class="ltx_text ltx_font_${style}">${text}</span></p></div>`;
const text = (words) => `<div class="ltx_para"><p class="ltx_p">${words}</p></div>`;
const convert = (body) => convertPaperHtml({
  html: `<html><body><article class="ltx_document">${body}</article></body></html>`, arxivId: 'hep-th/9400001', source: 'ar5iv', pageUrl: 'https://ar5iv.labs.arxiv.org/html/hep-th/9400001', paperInfo: { title: 'T', authors: [] },
}).markdown;
const headings = (markdown) => markdown.match(/^#{2,6} .*$/gm) || [];

test('plain TeX 的论文：单独成行的粗体、斜体编号行是章节', () => {
  const markdown = convert([
    line('italic', 'Institute for Advanced Study', ' ltx_align_center'), line('bold', 'Abstract', ' ltx_align_center'), text('We show it.'),
    line('bold', '1. Introduction '), text('First.'), line('italic', 'Organization Of The Paper'), text('Second.'),
    line('bold', '2.  Open Strings'), line('italic', '2.1. Bosonic Strings'), text('Third.'), line('italic', 'Adding Gauge Fields'), text('Fourth.'), line('italic', '2.2. Instantons'),
    line('bold', 'Appendix A. Conventions'), line('bold', 'References', ' ltx_align_center'), text('[1] A. Author'),
  ].join(''));
  expect(headings(markdown)).toEqual(['## Abstract', '## 1 Introduction', '### Organization Of The Paper', '## 2 Open Strings', '### 2.1 Bosonic Strings', '#### Adding Gauge Fields', '### 2.2 Instantons', '## Appendix A. Conventions', '## References']);
  expect(markdown).toContain('*Institute for Advanced Study*');
});

test('不是章节的粗体和斜体照旧', () => {
  const markdown = convert([
    line('bold', '1. Introduction'), text('First.'), line('italic', 'whenever the limit exists'), line('italic', 'The total number of degrees of freedom is finite.'),
    line('bold', '4. Out of order'), line('bold', 'A bold claim'), line('bold', '2. Results'), text('<span class="ltx_text ltx_font_bold">3. Inline</span> and the sentence goes on.'),
  ].join(''));
  expect(headings(markdown)).toEqual(['## 1 Introduction', '## 2 Results']);
  // 只有一个编号，说明不了是章节
  expect(headings(convert(line('bold', '1. Alone') + text('Text.')))).toEqual([]);
});

test('页面自己有章节标题时一概不动', () => {
  const markdown = convert(`<section class="ltx_section"><h2 class="ltx_title ltx_title_section"><span class="ltx_tag ltx_tag_section">1 </span>Real</h2>${line('bold', '1. First')}${line('bold', '2. Second')}</section>`);
  expect(headings(markdown)).toEqual(['## 1 Real']);
  expect(markdown).toContain('**1\\. First**');
});

test('脚注不把一句话切成两段', () => {
  const note = '<span class="ltx_note ltx_role_footnote"><sup class="ltx_note_mark">†</sup><span class="ltx_note_outer"><span class="ltx_note_content"><sup class="ltx_note_mark">†</sup>An aside.</span></span></span>';
  const markdown = convert(`<div class="ltx_para"><p class="ltx_p">It has a symmetry</p>${note}<p class="ltx_p">. The group</p>${note}<p class="ltx_p">is large.</p></div>${text('Next.')}`);
  expect(markdown).toMatch(/It has a symmetry\[\^note-1\]\. The group\[\^note-2\] is large\.\n\nNext\./);
});
