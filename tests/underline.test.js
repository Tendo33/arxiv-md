// 下划线多半标第二好的成绩（图注：best in bold, second best underlined），笔记里要看得出来
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const convert = (body) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document">${body}</article></body></html>`).document, {}).trim();
const row = (cell, span = '') => convert(`<table class="ltx_tabular"><tbody><tr><th>Model</th><th>Score</th></tr><tr><td${span}>A</td><td>${cell}</td></tr>${span ? '<tr><td>1</td></tr>' : ''}</tbody></table>`);
const u = (text, extra = '') => `<span class="ltx_text ltx_underline${extra}">${text}</span>`;

test('表格里的下划线留下', () => expect(row(u('68.2'))).toContain('| A | <u>68.2</u> |'));
test('保留成 HTML 的表格也留下', () => expect(row(u('68.2'), ' rowspan="2"')).toContain('<td><u>68.2</u></td>'));
test('同时加粗', () => expect(row(u('68.2', ' ltx_font_bold'))).toContain('| **<u>68.2</u>** |'));
test('虚线、波浪线也算下划线', () => {
  for (const kind of ['dashuline', 'uwave', 'uline']) expect(row(`<span class="ltx_text ltx_ulem_${kind}">3</span>`)).toContain('<u>3</u>');
});
test('正文里的下划线和删除线', () => {
  expect(convert(`<p class="ltx_p">Read the ${u('soft control')} first, <span class="ltx_text ltx_ulem_sout">never</span> skip.</p>`)).toBe('Read the <u>soft control</u> first, <s>never</s> skip.');
});
test('拼缩写时只划几个字母的不留，词保持完整', () => {
  expect(convert(`<p class="ltx_p">We introduce ${u('G')}rassmannian re${u('Trieval')} here.</p>`)).toBe('We introduce Grassmannian reTrieval here.');
});
test('空的不留标签，标题里不加', () => {
  expect(row(`3${u(' ')}`)).not.toContain('<u>');
  expect(convert(`<section class="ltx_section"><h2 class="ltx_title ltx_title_section">${u('Setup')}</h2><p class="ltx_p">Text.</p></section>`)).not.toContain('<u>');
});
