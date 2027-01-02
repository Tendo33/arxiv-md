// arXiv 网页的参考文献：年份只写在标签里时要留下，地址要看得见、点得开，网页自己的回跳不要
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const block = (inner) => `<span class="ltx_bibblock">${inner}\n</span>\n`;
const text = (kind, inner) => `<span class="ltx_text ltx_bib_${kind}">${inner}</span>`;
const entry = (tag, blocks) => {
  const html = `<!doctype html><html><body><article><p>Text.</p><section class="ltx_bibliography"><ul class="ltx_biblist"><li id="bib.bib1" class="ltx_bibitem"><span class="ltx_tag ltx_role_refnum ltx_tag_bibitem">${tag}</span>\n${blocks.join('')}</li></ul></section></article></body></html>`;
  return convertAr5ivDocument(parseHTML(html).document).split('\n').find((line) => /^\\?\[1/.test(line)).replace(/^\\?\[1\\?\] /, '');
};
const author = block(text('author', 'S. Deser'));
const title = block(`${text('title', 'Scale invariance')}.`);
const links = (...each) => block(`External Links: ${text('links', each.join(', '))}`);
const id = (value) => text('external', value);
const a = (href, label) => `<a href="${href}" class="ltx_ref ltx_bib_external">${label}</a>`;

test.each([
  ['年份只在标签里：补在作者后面', 'Deser (1970)', [author, title], 'S. Deser (1970) Scale invariance.'],
  ['同年几篇的字母也留', 'Deser (1970b)', [author, title], 'S. Deser (1970b) Scale invariance.'],
  ['题目和页码里的数字不算年份', 'Deser (1970)', [author, block(`${text('title', 'Physics in 2020')}.`), block(text('pages', 'pp. 1999–2010'))], 'S. Deser (1970) Physics in 2020. pp. 1999–2010'],
  ['已经有年份：不重复', 'Deser (1970)', [block(`${text('author', 'S. Deser')}${text('year', ' (1970)')}`), title], 'S. Deser (1970) Scale invariance.'],
  ['没分作者、题目的：补在末尾', 'Deser (1970)', [block('S. Deser. Scale invariance. Annals Phys.')], 'S. Deser. Scale invariance. Annals Phys. (1970)'],
  ['标签只有编号', '[7]', [author, title], 'S. Deser Scale invariance.'],
])('%s', (_name, tag, blocks, expected) => expect(entry(tag, blocks)).toBe(expected));

test('「Document」「Link」换成看得见的地址，arXiv 编号能点，重复的只留一个', () => {
  expect(entry('[1]', [title, links(id('2409.17866'), a('https://dx.doi.org/10.1016/j.x.2026', 'Document'))])).toBe('Scale invariance. [arXiv:2409.17866](https://arxiv.org/abs/2409.17866) <https://doi.org/10.1016/j.x.2026>');
  expect(entry('[1]', [title, links(a('https://dx.doi.org/10.1038/ABC', 'Document'), a('https://doi.org/10.1038/abc', 'Link'))])).toBe('Scale invariance. <https://doi.org/10.1038/ABC>');
  expect(entry('[1]', [title, links(id('2409.17866'), a('https://dx.doi.org/10.48550/arXiv.2409.17866', 'Document'))])).toBe('Scale invariance. [arXiv:2409.17866](https://arxiv.org/abs/2409.17866)');
  expect(entry('[1]', [title, block(`Note: arXiv:2409.17866 External Links: ${text('links', id('2409.17866'))}`)])).toBe('Scale invariance. Note: arXiv:2409.17866 <https://arxiv.org/abs/2409.17866>');
});

test('ISBN 和有名字的链接照原样留着', () => {
  expect(entry('[1]', [title, links(id('ISBN 0-691-08517-X'), a('https://www.ams.org/mathscinet-getitem?mr=1', 'MathReview'))])).toBe('Scale invariance. ISBN 0-691-08517-X [MathReview](https://www.ams.org/mathscinet-getitem?mr=1)');
});

test('「Cited by」是网页加的回跳，不要', () => {
  expect(entry('[1]', [title, '<span class="ltx_bibblock ltx_bib_cited">Cited by: <a href="#S1.p1" class="ltx_ref">§1</a>. </span>'])).toBe('Scale invariance.');
});
