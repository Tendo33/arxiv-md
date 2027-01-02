/** 列表项里的公式和它后面的话要留在这一项里：顶格就跳出了列表，后面的话会变成代码块 */
import { parseHTML } from 'linkedom';
import MarkdownIt from 'markdown-it';
import { convertAr5ivDocument } from '@core/markdown/markdown-convert';
import { postProcessMarkdown } from '@core/markdown/markdown-postprocess';

const tidy = (markdown) => markdown.replace(/ +$/gm, '').replace(/\n{3,}/g, '\n\n');
const convert = (html) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body>${html}</body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2401.00001v2' }).replace(/ +$/gm, '').trim();
const block = (tex) => `<table class="ltx_equation"><tbody><tr><td><math display="block" alttext="${tex}"></math></td></tr></tbody></table>`;
const inline = (tex) => `<math display="inline" alttext="${tex}"></math>`;
const kinds = (markdown) => new MarkdownIt().parse(markdown, {}).map((t) => t.type);

test('编号列表里，公式和后面的段落都留在这一项', () => {
  const out = convert(`<ol><li><div class="ltx_para"><p class="ltx_p">The composite</p></div>${block('a=b')}<div class="ltx_para"><p class="ltx_p">is connective.</p></div><div class="ltx_para"><p class="ltx_p">${inline('x')} starts a line.</p></div></li><li><div class="ltx_para"><p class="ltx_p">Second.</p></div></li></ol>`);
  expect(out).toMatch(/^1\. +The composite\n\n {4}\$\$\n {4}a=b\n {4}\$\$\n\n {4}is connective\.\n\n {4}\$x\$ starts a line\.\n\n2\. +Second\.$/);
  expect(kinds(out)).not.toContain('code_block');
});

test('两层列表按里面那层缩进；列表外的公式仍然顶格', () => {
  const out = convert(`<ul><li><div class="ltx_para"><p class="ltx_p">Outer</p></div><ul><li><div class="ltx_para"><p class="ltx_p">Inner</p></div>${block('c=d')}<div class="ltx_para"><p class="ltx_p">after.</p></div></li></ul></li></ul><div class="ltx_para"><p class="ltx_p">Text</p></div>${block('e=f')}<div class="ltx_para"><p class="ltx_p">End.</p></div>`);
  expect(out).toContain('\n        $$\n        c=d\n        $$\n\n        after.');
  expect(out).toContain('\n$$\ne=f\n$$\n\nEnd.');
});

test('好几行的公式每行都缩进，紧接着的下一条公式也一样', () => {
  expect(tidy(postProcessMarkdown('1.  Let $$a\\\\\nb$$ $$c$$ then\n\nOut $$d$$')))
    .toBe('1.  Let\n\n    $$\n    a\\\\\n    b\n    $$\n\n    $$\n    c\n    $$\n\n    then\n\nOut\n\n$$\nd\n$$\n\n');
});

test('脚注里的公式和后面的话按脚注的续行缩进', () => {
  expect(tidy(postProcessMarkdown('[^note-2]: Define $$a=b$$ where a is one.\n[^note-3]: Next.')))
    .toBe('[^note-2]: Define\n\n    $$\n    a=b\n    $$\n\n    where a is one.\n[^note-3]: Next.');
});
