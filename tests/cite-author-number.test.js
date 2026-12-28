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
