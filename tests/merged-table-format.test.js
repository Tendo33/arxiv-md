// 有合并单元格、保留成 HTML 的表格：加粗（最好的成绩）、斜体、代码、上下标和外部链接都要留下
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const convert = (inner, after = '') => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document"><table class="ltx_tabular"><tbody><tr><th>Model</th><th>Score</th></tr><tr><td rowspan="2">Base</td><td>${inner}</td></tr><tr><td>1</td></tr></tbody></table>${after}</article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1/' }).trim();
const firstCell = (inner) => convert(inner).match(/<td rowspan="2">Base<\/td><td>(.*?)<\/td>/)[1];

test.each([
  ['加粗', '<span class="ltx_text ltx_font_bold" style="font-size:80%">68.2</span>', '<strong>68.2</strong>'],
  ['斜体', '<span class="ltx_text ltx_font_italic">ours</span>', '<em>ours</em>'],
  ['代码', '<code class="ltx_font_typewriter">a_b</code>', '<code>a_b</code>'],
  ['上标', '12<sup class="ltx_sup">a</sup>', '12<sup>a</sup>'],
  ['外部链接', '<a class="ltx_ref" href="https://example.org/a_b">data</a>', '<a href="https://example.org/a_b">data</a>'],
  ['加粗的链接', '<strong><a href="https://example.org/">data</a></strong>', '<strong><a href="https://example.org/">data</a></strong>'],
])('留下：%s', (_, inner, want) => expect(firstCell(inner)).toBe(want));

test.each([
  ['空的加粗', '<strong> </strong>3', '3'],
  ['页内跳转', '<a href="#S2">Sec. 2</a>', 'Sec. 2'],
  ['不能点的地址', '<a href="javascript:alert(1)">x</a>', 'x'],
  ['排版用的 span', '<span class="ltx_text" style="font-size:80%">3</span>', '3'],
])('不留标签：%s', (_, inner, want) => expect(firstCell(inner)).toBe(want));

test('表格外的正文照旧用 Markdown', () => {
  const md = convert('<strong>1</strong>', '<p><strong>Note.</strong> Best in bold.</p>');
  expect(md).toContain('**Note.** Best in bold.');
  expect(md).not.toContain('keep-');
});
