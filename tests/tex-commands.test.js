/** 公式里有别处不认识的命令时，也要画得出来 */
import { parseHTML } from 'linkedom';
import katex from 'katex';
import { convertAr5ivDocument } from '@core/markdown/markdown-convert';
import { KNOWN, unknownCommands, withCommonCommands } from '@core/markdown/tex-commands';

const draws = (tex, displayMode = true) => { katex.renderToString(tex, { strict: false, displayMode }); return tex; };
const common = (tex) => draws(withCommonCommands(tex));
const convert = (tex, mathml = '<mi>x</mi>') => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><p>See <math display="inline"><semantics><mrow>${mathml}</mrow></semantics></math> here.</p></body></html>`.replace('display="inline"', () => `display="inline" alttext="${tex.replace(/&/g, '&amp;')}"`)).document, { assetPageUrl: 'https://arxiv.org/html/2401.00001v2' })
  .match(/\$([^$]*)\$ here/)[1];

test('名单里的命令 KaTeX 都认识', () => {
  const missing = [...KNOWN].filter((name) => {
    try { katex.renderToString(`\\${name}`, { strict: false }); return false; } catch (error) { return error.message.includes(`Undefined control sequence: \\${name}`); }
  });
  // 只在文字里、表格里能单独用的
  const placed = missing.filter((name) => ![`\\text{\\${name}}`, `\\text{\\${name}{a}}`, `\\begin{matrix}a\\${name} b\\end{matrix}`].some((tex) => { try { katex.renderToString(tex, { strict: false }); return true; } catch { return false; } }));
  expect(placed).toEqual([]);
  expect(KNOWN.has('cr')).toBe(true);
});

test('宏包的命令换成通用写法', () => {
  expect(common('0.2\\,\\mathrm{\\SIUnitSymbolAngstrom}')).toBe('0.2\\,\\mathrm{\\text{Å}}');
  expect(common('M_{\\sun}+\\upalpha x')).toBe('M_{\\odot}+\\alpha x');
  expect(common('\\outerproduct{a}{\\outerproduct{b}{c}}')).toBe('\\left|a\\right\\rangle\\left\\langle \\left|b\\right\\rangle\\left\\langle c\\right|\\right|');
  expect(common('\\int\\differential x\\,\\quantity(a+b)')).toBe('\\int\\mathrm{d} x\\,(a+b)');
  expect(common('\\left\\llbracket T\\right\\rrbracket')).toBe('\\left[\\!\\left[ T\\right]\\!\\right]');
  expect(common('\\text{\\boldmath{}$z$}+\\mbox{\\boldmath{$y$}}')).toBe('\\boldsymbol{z}+\\boldsymbol{y}');
  expect(common('\\ce{H2O}/\\ce{{}^{12}C}')).toBe('\\mathrm{H_{2}O}/\\mathrm{{}^{12}C}');
  expect(common('\\begin{array}{@{}l@{\\qquad}c@{}}a&b\\end{array}')).toBe('\\begin{array}{lc}a&b\\end{array}');
  expect(common('\\aligned a&=b\\\\ c&=d')).toBe('\\begin{aligned} a&=b\\\\ c&=d\\end{aligned}');
});

test('斜箭头表示升降，方向要留住', () => {
  const arrow = (angle) => `\\mathrel{\\rotatebox[origin={c}]{${angle}}{$\\scalebox{0.75}[1]{$\\longrightarrow$}$}}`;
  expect(common(arrow('20.0'))).toBe('\\mathrel{\\nearrow }');
  expect(common(arrow('-20.0'))).toBe('\\mathrel{\\searrow }');
});

test('认识的命令一个字不动', () => {
  const tex = '\\frac{a}{b}\\cr\\sun'.replace('\\sun', '') + '\\operatorname{rank}\\mathbb{R}\\\\[2pt]\\hline';
  expect(withCommonCommands(tex)).toBe(tex);
  expect(unknownCommands('\\\\foo\\mathds{1}\\bm x\\hline\\cr')).toEqual([]);
});

test('作者自定义的名字照网页上的字写', () => {
  expect(convert('\\rng P_{a}', '<mi>range</mi><msub><mi>P</mi><mi>a</mi></msub>')).toBe('\\operatorname{range} P_{a}');
  expect(convert('\\varrho\\Var(x)', '<mi>ϱ</mi><mi>var</mi><mi>x</mi>')).toBe('\\varrho\\operatorname{var}(x)');
  expect(convert('\\amax_{x}f', '<msub><mrow><mi>arg</mi><mi>max</mi></mrow><mi>x</mi></msub><mi>f</mi>')).toBe('\\operatorname*{arg\\,max}_{x}f');
});

test('自定义的式子按网页画出来的样子重写：括号大小、空当、花体都在', () => {
  const big = (mark) => `<mo maxsize="1.200em" minsize="1.200em">${mark}</mo>`;
  const out = convert('\\bigl(\\stl\\bigr),\\quad\\mathcal{L}', `<mrow>${big('(')}<msqrt><mover accent="true"><mi>s</mi><mo>~</mo></mover></msqrt>${big(')')}</mrow><mo rspace="1.167em">,</mo><mi>ℒ</mi><mo>\u2062</mo><mi>𝐲</mi>`);
  expect(draws(out)).toBe('\\big(\\sqrt{\\tilde{s}}\\big),\\quad \\mathcal{L}\\mathbf{y}');
});

test('网页自己也没认出来的，留下命令的名字', () => {
  expect(draws(convert('T=\\Tree[ab]', '<mi>T</mi><mo>=</mo><merror><mtext>\\Tree</mtext></merror>'))).toBe('T=\\operatorname{Tree}[ab]');
});

test('公式里夹的 $、行末的 % 和换行不会把公式切断', () => {
  expect(convert('80\\,\\mathrm{$\\times$}')).toBe('80\\,\\mathrm{\\times}');
  expect(convert('\\frac{1}%\n{N}+\na')).toBe('\\frac{1} {N}+ a');
  expect(draws(convert('a=b\\tag{$\\star$ two}'))).toBe('a=b\\qquad(\\star\\text{ two})');
});
