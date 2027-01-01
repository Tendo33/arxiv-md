// 真实论文里的公式：清理命令时不能把前后粘在一起，也不能改变含义
import katex from 'katex';
import { parseHTML, Node } from 'linkedom';
import { cleanLatexFormula } from '../src/core/markdown/ar5iv-math';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });

test.each([
  ['空括号隔开命令和变量（1909.03550）', '^{\\top}\\nabla{}f(\\mathbf{x})', '^{\\top}\\nabla{}f(\\mathbf{x})'],
  ['张量指标的先后次序（gr-qc/9712019）', '\\Lambda^{\\mu^{\\prime}}{}_{\\nu}', '\\Lambda^{\\mu^{\\prime}}{}_{\\nu}'],
  ['三个指标不再报 Double subscript（gr-qc/9712019）', 'T_{\\mu}{}^{\\beta}{}_{\\gamma\\delta}', 'T_{\\mu}{}^{\\beta}{}_{\\gamma\\delta}'],
  ['\\mbox 里的词（math/0211159）', '2Y\\cdot\\mbox{Ric}(Y,X)', '2Y\\cdot\\text{Ric}(Y,X)'],
  ['\\mbox 里的空格', 'x\\mbox{ if }y', 'x\\text{ if }y'],
  ['\\mbox 里的公式（1909.03550）', '\\mbox{person $i$ likes}', '\\text{person }i\\text{ likes}'],
  ['\\mbox 里的旧式字体命令（1909.03550）', '\\mathop{\\mbox{\\bf E}}+\\mbox{\\rm error}', '\\mathop{\\textbf{E}}+\\textrm{error}'],
  ['去掉颜色后不粘连', '\\beta\\color{red}x+\\cdot\\textcolor{red}{y}', '\\beta x+\\cdot y'],
  ['去掉字号后不粘连', '\\beta\\small x', '\\beta x'],
  ['章节号（math/0211159）', '\\lx@sectionsign 26', '\\S 26'],
  ['证毕符号（1909.03550）', 'x\\leq y.\\qed', 'x\\leq y.\\square'],
  ['结尾的控制空格（1909.03550）', '\\|x\\|^{2}\\ ', '\\|x\\|^{2}'],
  ['结尾连着两个控制空格（1909.03550）', '\\min_{X}\\ \\ ', '\\min_{X}'],
  ['矩阵行尾的 \\hfill（gr-qc/9712019）', '\\matrix{a\\hfill\\cr b\\hfill\\cr}', '\\begin{matrix}a\\\\ b\\end{matrix}'],
  ['斜分数（2210.02747）', 't=\\nicefrac{{1}}{{3}}', 't=\\tfrac{{1}}{{3}}'],
  ['双线体的指示函数（1606.08415）', 'x\\mathds{1}_{x>0}+\\mathbbm{1}', 'x\\mathbb{1}_{x>0}+\\mathbb{1}'],
  ['结尾的换行保留', 'a\\\\', 'a\\\\'],
  ['plain TeX 矩阵（gr-qc/9712019）', '\\left(\\matrix{1&0\\cr 0&\\matrix{a\\cr b}\\cr}\\right)', '\\left(\\begin{matrix}1&0\\\\ 0&\\begin{matrix}a\\\\ b\\end{matrix}\\end{matrix}\\right)'],
  ['plain TeX 分段（gr-qc/9712019）', 'u=\\cases{0\\ ,&{\\rm(in)}\\cr 2\\ .&{\\rm(out)}\\cr}', 'u=\\begin{cases}0\\ ,&{\\rm(in)}\\\\ 2\\ .&{\\rm(out)}\\end{cases}'],
])('%s', (_, tex, expected) => {
  const out = cleanLatexFormula(tex);
  expect(out).toBe(expected);
  expect(() => katex.renderToString(out, { displayMode: true, strict: 'ignore' })).not.toThrow();
});

test('公式变多时，扫描次数按比例增加，不按平方增加', () => {
  const eq = (i) => `<table class="ltx_equation ltx_eqn_table"><tr class="ltx_eqn_row"><td><math display="block" alttext="x_{${i}}"></math></td><td class="ltx_eqn_eqno"><span class="ltx_tag ltx_tag_equation">(${i})</span></td></tr></table>`;
  const scans = (count) => {
    const html = Array.from({ length: count }, (_, i) => eq(i + 1)).join('');
    const { document } = parseHTML(`<!doctype html><html><body><article>${html}</article></body></html>`);
    const exec = jest.spyOn(RegExp.prototype, 'exec');
    const md = convertAr5ivDocument(document);
    const calls = exec.mock.calls.filter(([s]) => /^MATH(BLOCK|INLINE)START\d+MATH/.test(s)).length;
    exec.mockRestore();
    for (let i = 1; i <= count; i += 1) expect(md).toContain(`x_{${i}}\\tag{${i}}`);
    return calls;
  };
  expect(scans(80)).toBeLessThan(scans(20) * 6);
});

test('正文里的 subscript / superscript 不能删，(1) 开头的段落不是标题（2006.11239、1909.03550、2107.03374）', () => {
  const { document } = parseHTML(`<!doctype html><html><body><article class="ltx_document">
    <p>and the <math alttext="i"></math> superscript indicates extraction of one coordinate. We drop the subscript.</p>
    <p>Two facts:</p><p>(1) is unbiased, because it estimates the probability.</p><p>(2.1) follows from it.</p>
  </article></body></html>`);
  const md = convertAr5ivDocument(document);
  expect(md).toContain('and the $i$ superscript indicates extraction of one coordinate. We drop the subscript.');
  expect(md).toContain('\n(1) is unbiased, because it estimates the probability.\n');
  expect(md).toContain('(2.1) follows from it.');
  expect(md).not.toMatch(/^#/m);
});
