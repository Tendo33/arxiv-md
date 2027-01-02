// 表格里名字前的小 logo 去掉，有意思的小图留着
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const img = (w = 15, h = w, src = 'x/openai.png') => `<img src="${src}" class="ltx_graphics" width="${w}" height="${h}" alt="[Uncaptioned image]">`;
const cell = (inner) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document"><table class="ltx_tabular"><tbody><tr><th>Model</th><th>Score</th></tr><tr><td>${inner}</td><td>1</td></tr></tbody></table></article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1/' }).trim().split('\n').pop();

test.each([
  ['logo 在名字前', `<span><span>${img()}</span> GPT-6.2</span>`],
  ['新版网页的 <object>', '<object type="image/svg+xml" data="a/openai.svg" width="13" height="13"></object>\n GPT-6.2'],
  ['两个图标', `${img()}${img(20)} GPT-6.2`],
])('去掉：%s', (_, inner) => expect(cell(inner)).toBe('| GPT-6.2 | 1 |'));

test.each([
  ['单独占一格', img()],
  ['数字前的箭头', `${img()} 3.2`],
  ['公式前', `${img()} <math alttext="x"><mi>x</mi></math>`],
  ['名字后面的标记', `GPT-6.2 ${img()}`],
  ['正常大小的图', `${img(120, 80)} GPT-6.2`],
  ['网页把真图标成 1×1', `${img(1)} Pancreas scan`],
  ['没写尺寸', '<img src="x/a.png"> GPT-6.2'],
])('保留：%s', (_, inner) => expect(cell(inner)).toMatch(/!\[[^\]]*\]\(https:/));

test('段落里的小图不动', () => {
  const md = convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document"><p>${img()} Released weights.</p></article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1/' });
  expect(md).toContain('![openai](');
});

test('表格标题开头的 logo 也去掉', () => {
  const md = convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document"><figure class="ltx_table"><figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_table">Table 6: </span>${img()} DeepSeek across six harnesses.</figcaption><table class="ltx_tabular"><tbody><tr><td>a</td><td>b</td></tr></tbody></table></figure></article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1/' });
  expect(md).toContain('DeepSeek across six harnesses.');
  expect(md).not.toContain('![');
});
