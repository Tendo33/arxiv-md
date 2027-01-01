// 「作者 [编号]」式引用：编号换成脚注，原文的编号和方括号不能再留一份
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const conv = (body, tags) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article>${body}
<section class="ltx_bibliography"><ul class="ltx_biblist">${tags.map((tag, i) => `<li id="bib.bib${i + 1}" class="ltx_bibitem"><span class="ltx_tag ltx_role_refnum ltx_tag_bibitem">${tag}</span><span class="ltx_bibblock">Entry ${i + 1}.</span></li>`).join('')}</ul></section></article></body></html>`).document).split('\n')[0];
const link = (n, text) => `<a href="#bib.bib${n}" title="" class="ltx_ref">${text}</a>`;
const cite = (inner) => `<cite class="ltx_cite ltx_citemacro_citet">${inner}</cite>`;

describe('作者加编号的引用', () => {
  test.each([
    ['arXiv 小标题：整段都是链接', `<h3 class="ltx_title ltx_title_subsection">Comparison with ${cite(link(2, 'Rabe and Staats [2]'))}</h3>`, ['[1]', '[2]'], '### Comparison with Rabe and Staats[^2]'],
    ['arXiv 正文', `<p>${cite(link(2, 'Rabe and Staats [2]'))} use blocks.</p>`, ['[1]', '[2]'], 'Rabe and Staats[^2] use blocks.'],
    ['圆括号编号', `<p>${cite(link(2, 'Rabe and Staats (2)'))} use blocks.</p>`, ['(1)', '(2)'], 'Rabe and Staats[^2] use blocks.'],
    ['ar5iv：只有编号是链接', `<p>${cite(`Rabe and Staats [${link(2, '2')}]`)} use blocks.</p>`, ['[1]', '[2]'], 'Rabe and Staats[^2] use blocks.'],
    ['ar5iv：一个作者多条', `<p>${cite(`Dao et al. [${link(1, '1')}, ${link(2, '2')}]`)} use blocks.</p>`, ['[1]', '[2]'], 'Dao et al.[^1][^2] use blocks.'],
    ['年份不是编号，保留', `<p>${cite(link(2, 'Rabe and Staats [2021]'))} use blocks.</p>`, ['Dao [2022]', 'Rabe and Staats [2021]'], 'Rabe and Staats [2021][^2] use blocks.'],
    ['编号范围的横线保留', `<p>${cite(`Dao et al. [${link(1, '1')}–${link(2, '2')}]`)} and ${cite(`[${link(1, '1')}–${link(2, '2')}]`)}.</p>`, ['[1]', '[2]'], 'Dao et al. \\[[^1]–[^2]\\] and \\[[^1]–[^2]\\].'],
    ['带章节说明的方括号保留', `<p>See ${cite(`[${link(2, '2')}, Section 4]`)}.</p>`, ['[1]', '[2]'], 'See \\[[^2], Section 4\\].'],
  ])('%s', (_name, body, tags, expected) => {
    expect(conv(body, tags)).toBe(expected);
  });
});

test('补充材料自己的参考文献：编号接着排，引用一样变成脚注', () => {
  const list = (prefix, text) => `<section class="ltx_bibliography"><h2 class="ltx_title">References</h2><ul class="ltx_biblist"><li id="${prefix}bib.bib1" class="ltx_bibitem"><span class="ltx_tag ltx_tag_bibitem">[1]</span><span class="ltx_bibblock">${text}</span></li></ul></section>`;
  const number = (prefix) => `<cite class="ltx_cite">[<a href="#${prefix}bib.bib1" class="ltx_ref">1</a>]</cite>`;
  const md = convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article><p>Main ${number('')}.</p>${list('', 'First.')}<p>Supplement ${number('as1_')}.</p>${list('as1_', 'Second.')}</article></body></html>`).document);
  expect(md).toContain('Main[^1].');
  expect(md).toContain('Supplement[^2].');
  expect(md).toMatch(/\[\^1\]: First\.[\s\S]*\[\^2\]: Second\./);
});

test('LaTeXML 在作者和年份之间多写的逗号去掉，正常的不动', () => {
  const out = (inner) => conv(`<p>${cite(inner)}</p>`, ['Manski']);
  expect(out(`(${link(1, 'Manski,, 2004')})`)).toBe('(Manski, 2004[^1])');
  expect(out(link(1, 'Yang et al., (2024)'))).toBe('Yang et al. (2024)[^1]');
  expect(out(`(${link(1, 'Yang et al., 2024a')}, e.g.,)`)).toBe('(Yang et al., 2024a[^1], e.g.,)');
});
