// 一张图里的几幅小图：网页上一行几幅，笔记里也一行几幅
import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert.js';

const img = (name) => `<img src="2501.00001v1/${name}.png" class="ltx_graphics" alt="Refer to caption">`;
const caption = (tag, text) => `<figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_figure">${tag}</span>${text}</figcaption>`;
const cell = (inner) => `<div class="ltx_flex_cell">${inner}</div>`;
const panel = (name, note = '') => cell(`<figure class="ltx_figure ltx_figure_panel">${img(name)}${note}</figure>`);
const BREAK = '<div class="ltx_flex_break"></div>';
const figure = (...cells) => `<figure class="ltx_figure"><div class="ltx_flex_figure">${cells.join('')}</div>${caption('Figure 1: ', 'Loss.')}</figure>`;
const convert = (body) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document">${body}</article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1' })
  .replace(/\(https:[^)]*\/(\w+)\.png\)/g, '($1)').trim();

test('puts panels of one row side by side, above the caption', () => {
  expect(convert(figure(panel('a'), panel('b')))).toBe('| ![Figure 1](a) | ![Figure 1](b) |\n| --- | --- |\n\n**Figure 1:** Loss.');
});

test('writes each description under its panel and fills a short last row', () => {
  const md = convert(figure(panel('a', caption('(a) ', 'Train.')), panel('b', caption('(b) ', 'Test.')), BREAK, panel('c', caption('(c) ', 'Both.'))));
  expect(md.split('\n').slice(0, 5)).toEqual([
    '| ![Figure 1 (a)](a) | ![Figure 1 (b)](b) |',
    '| --- | --- |',
    '| (a) Train. | (b) Test. |',
    '| ![Figure 1 (c)](c) |   |',
    '| (c) Both. |   |',
  ]);
});

test.each([
  ['one panel per row', figure(panel('a'), BREAK, panel('b'))],
  ['two figures with a number of their own', figure(panel('a', caption('Figure 2: ', 'Left.')), panel('b', caption('Figure 3: ', 'Right.')))],
  ['a panel with text beside it', figure(panel('a'), cell('<p class="ltx_p">A paragraph.</p>'))],
])('leaves %s as it is', (_, body) => {
  const md = convert(body);
  expect(md).not.toContain('|');
  expect(md).toContain('(a)');
});
