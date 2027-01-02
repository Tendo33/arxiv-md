// arXiv 有时不用 <table>，用一层层 <span> 搭表格（缩放过的表、加粗段落里的表）
import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert.js';

const cell = (text, cls = '') => `<span class="ltx_td ltx_align_center ${cls}">${text}</span>`;
const row = (...cells) => `<span class="ltx_tr">${cells.join(' ')}</span>`;
const tabular = (inner) => `<span class="ltx_tabular ltx_align_middle">${inner}</span>`;
const body = (...rows) => `<span class="ltx_tbody">${rows.join(' ')}</span>`;
const data = body(row(cell('LoFTR'), cell('47.5')), row(cell('Ours'), cell('52.5')));
const convert = (html) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document">${html}</article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1' }).trim();
const TABLE = '| Method | DUC1 |\n| --- | --- |\n| LoFTR | 47.5 |\n| Ours | 52.5 |';
const head = row(cell('Method', 'ltx_th'), cell('DUC1', 'ltx_th'));

test.each([
  ['rows straight in the table', tabular(head + row(cell('LoFTR'), cell('47.5')) + row(cell('Ours'), cell('52.5')))],
  ['rows in a body', tabular(body(head, row(cell('LoFTR'), cell('47.5')), row(cell('Ours'), cell('52.5'))))],
  ['rows in a head and a body', tabular(`<span class="ltx_thead">${head}</span>${data}`)],
])('%s', (_, table) => {
  const scaled = `<figure class="ltx_table"><p class="ltx_p"><span class="ltx_text"><span class="ltx_inline-block ltx_transformed_outer"><span class="ltx_transformed_inner"><span class="ltx_p">${table}</span></span></span></span></p></figure>`;
  expect(convert(scaled)).toBe(TABLE);
});

test('keeps a small table with formulas', () => {
  const math = '<math class="ltx_Math" alttext="\\sqrt{y}" display="inline"><mi>y</mi></math>';
  const md = convert(`<div class="ltx_para"><p class="ltx_p">${tabular(body(head, row(cell('ARL'), cell(math))))}</p></div>`);
  expect(md).toBe('| Method | DUC1 |\n| --- | --- |\n| ARL | $\\sqrt{y}$ |');
});

test('bold around the table marks the words, not the table', () => {
  const md = convert(`<div class="ltx_para"><p class="ltx_p"><span class="ltx_text ltx_font_bold">Errors by model ${tabular(`<span class="ltx_thead">${head}</span>${data}`)}</span></p></div>`);
  expect(md).toBe(`**Errors by model**\n\n${TABLE}`);
});

test('a small table inside a cell stays in the cell', () => {
  const inner = tabular(body(row(cell('NEXP')), row(cell('(Thm. 5)'))));
  const md = convert(`<table class="ltx_tabular"><tbody><tr><th>Logic</th><th>Bound</th></tr><tr><td>MMP</td><td><span>${inner}</span></td></tr></tbody></table>`);
  expect(md.split('\n').pop()).toMatch(/^\| MMP \| NEXP\s*(?:<br>)?\s*\(Thm\. 5\) \|$/);
});

test('affiliations stacked one per row are lines, a stacked letter stays in its word', () => {
  const lines = convert(`<div class="ltx_para"><p class="ltx_p">${tabular(row(cell('Qatar University')) + row(cell('TU Delft')))}</p></div>`);
  expect(lines).toMatch(/^Qatar University\s*\n\s*TU Delft$/);
  expect(convert(`<div class="ltx_para"><p class="ltx_p">inten${tabular(row(cell('t')) + row(cell(',')))}ionează</p></div>`)).not.toContain('|');
});
