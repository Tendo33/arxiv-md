// 定理、引理、备注的标题来自 LaTeXML 的 h6.ltx_title_theorem，正文里只该是一行粗体，不是标题，也不重复「Theorem」
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const conv = (body) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article>${body}</article></body></html>`).document).trim();
const bold = (text) => `<span class="ltx_text ltx_font_bold">${text}</span>`;
const env = (kind, title, body = 'Body text.') => `<div class="ltx_theorem ltx_theorem_${kind}">
<h6 class="ltx_title ltx_runin ltx_title_theorem">${title}</h6>
<div class="ltx_para"><p class="ltx_p">${body}</p></div></div>`;

describe('定理类环境的标题', () => {
  test.each([
    ['定理', 'theorem', `<span class="ltx_tag ltx_tag_theorem">${bold('Theorem 1')}</span>${bold('.')}`, '**Theorem 1.**'],
    ['备注不再标成 Theorem', 'remark', `<span class="ltx_tag ltx_tag_theorem">${bold('Remark 3.1')}</span>${bold('.')}`, '**Remark 3.1.**'],
    ['只有编号', 'parag', `<span class="ltx_tag ltx_tag_theorem">${bold('1.1')}</span>${bold('.')}`, '**1.1.**'],
    ['带名字', 'thm', `<span class="ltx_tag ltx_tag_theorem">${bold('Lemma 2')}</span>${bold(' ')}(Main bound)${bold('.')}`, '**Lemma 2 (Main bound).**'],
  ])('%s', (_name, kind, title, expected) => {
    expect(conv(env(kind, title))).toBe(`${expected}\n\nBody text.`);
  });

  test('标题里的公式保留', () => {
    const md = conv(env('thm', `<span class="ltx_tag ltx_tag_theorem">${bold('Lemma 2')}</span> (<math alttext="L^{2}"><mi>L</mi></math> bound).`));
    expect(md).toBe('**Lemma 2 ($L^{2}$ bound).**\n\nBody text.');
  });

  test('证明', () => {
    const md = conv(`<div class="ltx_proof"><h6 class="ltx_title ltx_runin ltx_font_italic ltx_title_proof">Proof of <a href="#T1" class="ltx_ref">Theorem 1</a>.</h6>
<div class="ltx_para"><p class="ltx_p">Trivial.</p></div></div>`);
    expect(md).toBe('**Proof of Theorem 1.**\n\nTrivial.');
  });

  test('没有标题的环境仍标出类型', () => {
    expect(conv('<div class="ltx_proof"><div class="ltx_para"><p class="ltx_p">Trivial.</p></div></div>')).toBe('**Proof**: Trivial.');
  });
});

describe('粗体、斜体紧挨文字', () => {
  test.each([
    [`${bold('Setup.')}We train`, '**Setup.** We train'],
    [`see${bold('(a)')} here`, 'see **(a)** here'],
    ['<span class="ltx_text ltx_font_italic">Note:</span>this', '*Note:* this'],
    [`un${bold('believ')}able`, 'un**believ**able'],
    [`${bold('Setup.')} We train`, '**Setup.** We train'],
    [`${bold('Let:')}<math alttext="x"><mi>x</mi></math> be`, '**Let:**$x$ be'],
    ['<strong>Note:</strong><abbr>We</abbr> train', '**Note:** We train'],
    ['<strong>Note:</strong><em>we</em> train', '**Note:** *we* train'],
    ['un<strong><em>believ</em></strong>able', 'un***believ***able'],
    ['<strong>See:</strong><span><a href="https://a.com/">link</a></span>', '**See:**[link](https://a.com/)'],
  ])('%s', (html, expected) => {
    expect(conv(`<p class="ltx_p">${html}</p>`)).toBe(expected);
  });
});
