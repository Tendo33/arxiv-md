/** 句子里的公式留在句子里；落单的标点、证明结束记号、分了段的图内标注不再自成一段 */
import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert.js';

const math = (tex, display = 'inline') => `<math class="ltx_Math" alttext="${tex}" display="${display}"><semantics><mi>x</mi><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;
const para = (html) => `<div class="ltx_para"><p class="ltx_p">${html}</p></div>`;
const convert = (body) => convertAr5ivDocument(parseHTML(`<html><body><article class="ltx_document">${body}</article></body></html>`).document, {}).trim();
const MATRIX = '\\left[\\begin{smallmatrix}a\\\\ b\\end{smallmatrix}\\right]';

test('a small matrix stays in its sentence', () => {
  expect(convert(para(`Take the map ${math(MATRIX)}. Hence it splits.`))).toBe(`Take the map $${MATRIX}$. Hence it splits.`);
});

test('so does one in italics or marked \\displaystyle', () => {
  expect(convert(para(`<span class="ltx_text ltx_font_italic">Let ${math('\\displaystyle\\sum_{i}a_{i}')} be finite.</span>`))).toMatch(/Let \$\\displaystyle\\sum_\{i\}a_\{i\}\$ be finite\./);
});

test('formulas of their own keep their lines', () => {
  expect(convert(para(`We get ${math('a=b', 'block')} at last.`))).toMatch(/We get\s+\$\$\na=b\n\$\$\s+at last\./);
  expect(convert(para(math(MATRIX)))).toMatch(/^\$\$/);
  expect(convert(para(`We get ${math('\\begin{aligned}a=b\\\\ =c\\end{aligned}')} at last.`))).toContain('$$\n\\begin{aligned}');
});

test('a paragraph swallowed by an equation that never closed reads as sentences', () => {
  const md = convert(`<span class="ltx_para"><span class="ltx_equation ltx_eqn_table"><span><span class="ltx_p">No mapping ${math('F')} satisfies it for layer ${math('l')}, ever.</span></span></span></span>`);
  expect(md).toContain('No mapping $F$ satisfies it for layer $l$, ever.');
});

test('a full stop alone is not a paragraph', () => {
  expect(convert(para('First.') + para('.') + para('Second.'))).toBe('First.\n\nSecond.');
});

test('the end of a proof goes with its last sentence, but not with a formula or a heading', () => {
  expect(convert(para('The claim holds.') + para('∎'))).toBe('The claim holds. ∎');
  expect(convert(para(`So ${math('a=b', 'block')}`) + para('∎'))).toMatch(/\$\$\n\n∎$/);
  expect(convert(`<h2 class="ltx_title ltx_title_section">Proof</h2>${para('∎')}`)).toBe('## Proof\n\n∎');
});
