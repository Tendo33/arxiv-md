/** 正文里的上下标：拿掉就读错数 */
import { parseHTML } from 'linkedom';
import katex from 'katex';
import { convertAr5ivDocument } from '@core/markdown/markdown-convert';
import { withoutIdleStyle, withoutPadding } from '@core/markdown/ar5iv-math';
import { withCommonCommands } from '@core/markdown/tex-commands';

const convert = (body) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document">${body}</article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2401.00001v2' });
const italic = (text) => `<span class="ltx_text ltx_font_italic">${text}</span>`;

test('数字、字母的上下标留住，斜体包着的不变成星号', () => {
  const md = convert(`<p class="ltx_p">About 10<sup class="ltx_sup">-5</sup> per cm<sup class="ltx_sup">${italic('-2')}</sup>, <sup class="ltx_sup">${italic('13')}</sup>C, CO<sub class="ltx_sub">2</sub> and BERT<sub class="ltx_sub">a_b</sub>.</p>`);
  expect(md).toContain('About 10<sup>-5</sup> per cm<sup>-2</sup>, <sup>13</sup>C, CO<sub>2</sub> and BERT<sub>a\\_b</sub>.');
});

test('序数词、角标、标题里的照旧是普通文字', () => {
  const md = convert('<h2 class="ltx_title ltx_title_section">CO<sub class="ltx_sub">2</sub> levels</h2><p class="ltx_p">The 4<sup class="ltx_sup">th</sup> run at 45<sup class="ltx_sup">∘</sup> by LEGO<sup class="ltx_sup">®</sup> was best<sup class="ltx_sup">†</sup>.</p>');
  expect(md).toContain('## CO2 levels');
  expect(md).toContain('The 4th run at 45° by LEGO® was best†.');
});

test('同位素的质量数是上标', () => {
  const box = (n) => withCommonCommands(`\\mathrm{\\makebox[6.45831pt][r]{\\textsuperscript{${n}}}NH_{3}}`);
  expect(box('15')).toBe('\\mathrm{{}^{15}NH_{3}}');
  expect(box('')).toBe('\\mathrm{NH_{3}}');
  expect(withCommonCommands('\\makebox[1cm]{a}')).toBe('\\makebox[1cm]{a}');
});

test('化学式里看不见的垫片去掉，挨在一起的两个上标不动', () => {
  const pad = '{\\vphantom{\\text{X}}}';
  const script = (sign, text) => `${pad}${sign}{\\smash[t]{\\text{${text}}}}`;
  expect(withoutPadding(`\\text{CH}${script('_', 3)}\\text{OH}`)).toBe('\\text{CH}_{3}\\text{OH}');
  const both = withoutPadding(`\\text{SO}${script('_', 4)}${pad}^{\\text{2-}}`);
  expect(both).toBe('\\text{SO}_{4}^{\\text{2-}}');
  expect(() => katex.renderToString(both)).not.toThrow();
  const twice = `\\text{A}^{+}${pad}^{\\text{2}}`;
  expect(withoutPadding(twice)).toBe(twice);
});

test('\\displaystyle 只在管着分式、求和时留下', () => {
  expect(withoutIdleStyle('\\displaystyle\\alpha\\in A', false)).toBe('\\alpha\\in A');
  expect(withoutIdleStyle('\\displaystyle\\sum_{i}a_i', false)).toBe('\\displaystyle\\sum_{i}a_i');
  expect(withoutIdleStyle('a= \\displaystyle\\frac{1}{2}', true)).toBe('a= \\frac{1}{2}');
  expect(withoutIdleStyle('\\sum_{\\displaystyle i}a', true)).toBe('\\sum_{\\displaystyle i}a');
  expect(withoutIdleStyle('\\begin{cases}\\displaystyle\\frac12\\end{cases}', true)).toContain('\\displaystyle');
});
