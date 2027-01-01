// 作者写的外部链接（代码、数据、文献的 DOI）要留在笔记里，文内跳转只留文字
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const convert = (html) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document">${html}</article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1/' });
const a = (href, text, cls = 'ltx_href') => `<a href="${href}" title="" class="ltx_ref ${cls}">${text}</a>`;
const para = (html) => `<div class="ltx_para"><p class="ltx_p">${html}</p></div>`;

describe('links the authors wrote', () => {
  test('a link with a text of its own keeps both', () => {
    expect(convert(para(`Get ${a('https://huggingface.co/x/y_z', '<span class="ltx_text ltx_font_bold">the model</span>')} here.`))).toContain('Get [**the model**](https://huggingface.co/x/y_z) here.');
  });

  test('a link that shows its address is written once, without backslashes', () => {
    expect(convert(para(`See ${a('https://a.org/b_c_d', 'https://a.org/b_c_d', 'ltx_url ltx_font_typewriter')}.`))).toContain('See <https://a.org/b_c_d>.');
  });

  test('parentheses in an address do not end the link', () => {
    expect(convert(para(a('https://en.wikipedia.org/wiki/Set_(mathematics)', 'sets')))).toContain('[sets](https://en.wikipedia.org/wiki/Set_%28mathematics%29)');
  });

  test('references keep their DOI and links', () => {
    const md = convert(`<section class="ltx_bibliography"><h2 class="ltx_title">References</h2><ul class="ltx_biblist"><li class="ltx_bibitem" id="bib.bib1"><span class="ltx_tag ltx_tag_bibitem">[1]</span><span class="ltx_bibblock">A. Author. Title. External Links: ${a('https://doi.org/10.1/x', 'Document', 'ltx_bib_external')}, ${a('http://b.org/p', 'Link', 'ltx_bib_external')}</span></li></ul></section>`);
    expect(md).toContain('External Links: [Document](https://doi.org/10.1/x), [Link](http://b.org/p)');
  });

  test('footnotes keep links, an address on its own stays as it is', () => {
    const note = (html) => `<span class="ltx_note ltx_role_footnote"><sup class="ltx_note_mark">1</sup><span class="ltx_note_outer"><span class="ltx_note_content"><sup class="ltx_note_mark">1</sup>${html}</span></span></span>`;
    const md = convert(para(`Text${note(`Our ${a('https://c.org/code', 'code')}.`)} more${note(a('https://d.org/e_f', 'https://d.org/e_f'))}.`));
    expect(md).toContain('Our [code](https://c.org/code).');
    expect(md).toMatch(/^\[\^note-\d\]: https:\/\/d\.org\/e_f$/m);
  });

  test('links inside the paper, file names turned into links, headings and code stay plain text', () => {
    const md = convert(`<section class="ltx_section"><h2 class="ltx_title ltx_title_section">About ${a('https://e.org/', 'E')}</h2>${para(`${a('#S3', 'Section 3')}, ${a('https://arxiv.org/html/2501.00001v1#S4', 'Section 4')}, ${a('https://0_main.pdf', 'main.pdf')}, ${a('https://main.pdf', 'this file')}`)}</section>`);
    expect(md).toContain('## About E');
    expect(md).not.toMatch(/\]\(|<http/);
    expect(md).toContain('Section 3, Section 4, main.pdf, this file');
  });

  test('a link in a table cell', () => {
    expect(convert(`<table class="ltx_tabular"><tbody><tr class="ltx_tr"><td class="ltx_td">Model</td><td class="ltx_td">Size</td></tr><tr class="ltx_tr"><td class="ltx_td">${a('https://huggingface.co/m', 'M')}</td><td class="ltx_td">7B</td></tr></tbody></table>`)).toContain('| [M](https://huggingface.co/m) | 7B |');
  });
});
