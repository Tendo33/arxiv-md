/** 用底层画线命令拼的符号和小图：公式里只留内容，不留几百个字符的画图代码 */
import { parseHTML } from 'linkedom';
import katex from 'katex';
import { convertAr5ivDocument } from '@core/markdown/markdown-convert';
import { withoutDrawingCode } from '@core/markdown/drawn-tex';

const PAGE = 'https://arxiv.org/html/2401.00001v2';
const convert = (html) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body>${html}</body></html>`).document, { assetPageUrl: PAGE }).trim();
const draws = (tex) => { expect(tex).not.toMatch(/\\(?:hbox|vbox|kern|vrule|hss|halign|pgf|lx)/); katex.renderToString(tex, { strict: false }); return tex; };

test('自制符号只留符号：四种字号取一种，挪位置和画线的都不要', () => {
  const one = (style) => `{\\hbox to0.0pt{\\kern 8.9pt\\vrule width=0.4pt,height=6.1pt,depth=-3.7pt\\hss}\\hbox{\\scalebox{1.12}{$\\${style}\\varepsilon$}}}`;
  const tex = `n\\mathrm{Herm}_{\\mathord{\\mathchoice${['displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle'].map(one).join('')}}}=1`;
  expect(draws(withoutDrawingCode(tex))).toBe('n\\mathrm{Herm}_{\\mathord{\\varepsilon}}=1');
  expect(draws(withoutDrawingCode('x^{\\text{\\kern 0.5pt\\rule{0.4pt}{6.2pt}\\raisebox{2.8pt}{\\resizebox{28}{21}{$\\blacktriangleright$}}}}'))).toBe('x^{\\blacktriangleright}');
  expect(draws(withoutDrawingCode('\\hbox to0.0pt{$\\sqcap$\\hss}\\sqcup'))).toBe('\\sqcap\\sqcup');
});

test('盒子里的文字还是文字，文字里夹的公式不带 $', () => {
  expect(draws(withoutDrawingCode('W_{\\hbox{2}}'))).toBe('W_{\\text{2}}');
  expect(draws(withoutDrawingCode('x\\hbox{ if $a>0$}'))).toBe('x\\text{ if } a>0');
});

test('杨表还原成表格', () => {
  const cell = (n) => `\\lower 0.4pt\\vbox{\\kern 0.2pt\\hbox{\\kern 0.4pt\\vbox to8.4pt{\\vss\\hbox to8.0pt{\\hss$\\scriptstyle ${n}$\\hss}\\vss}\\kern-8.4pt\\vrule height=8.4pt,width=0.4pt}\\hrule width=8.8pt,height=0.4pt}`;
  const tex = `\\hbox{$\\vbox{\\hbox{\\vtop{\\halign{&\\opttoksa@YT={\\font@YT}#\\endbox@YT\\cr${cell(1)}&${cell(3)}\\cr${cell(2)}\\cr}}}}$}`;
  expect(draws(withoutDrawingCode(tex))).toBe('\\begin{array}{|c|c|}\\hline 1&3\\\\ \\hline 2\\\\ \\hline\\end{array}');
});

test('没有画图代码的公式一个字不动', () => {
  for (const tex of ['\\text{for $x$ in }\\{1\\}', 'a\\hskip 2pt b', '\\hphantom{x}\\rule{2pt}{3pt}', '\\begin{array}[]{ll}a&b\\\\ c\\end{array}', '\\mkern-0.25mu x']) expect(withoutDrawingCode(tex)).toBe(tex);
});

const PGF = '\\hbox to23.7pt{\\vbox to27.5pt{\\pgfpicture\\makeatletter\\hbox{\\lxSVG@begingroup@{_scopebegin=1} {}{{}}\\pgfsys@hbox{58}\\lxSVG@closescope}\\endpgfpicture}}';
const svg = (id, ...labels) => `<svg id="${id}" class="ltx_picture" width="150" height="90"><g><path d="M 0 0 L 9 9"></path>${labels.map((x) => `<foreignObject><span>${x}</span></foreignObject>`).join('')}</g></svg>`;
const math = (tex, inside) => `<math class="ltx_Math" alttext="${tex}" display="inline"><semantics><mrow><mtext>${inside}</mtext></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;

test('公式里的小图：只有一个标注的写成方框，其余写 diagram 并给原图链接，句子不断开', () => {
  const label = '<mrow><msub><mi>u</mi><mi>j</mi></msub><mo>\u200b</mo><mover><mi>Y</mi><mo>~</mo></mover><mtext>in</mtext></mrow>';
  expect(convert(`<p class="ltx_p">Let ${math(`y=${PGF}`, svg('a', label))} be a box.</p>`)).toBe('Let $y=\\boxed{u_{j}\\tilde{Y}\\text{in}}$ be a box.');
  const two = convert(`<p class="ltx_p">Let ${math(`y=${PGF}+${PGF}`, svg('S1.p1', '<mi>i</mi>', '<mi>k</mi>') + svg('S1.p2'))} be a sum.</p>`);
  expect(two).toContain('$y=\\boxed{\\text{diagram}}+\\boxed{\\text{diagram}}$');
  expect(two).toContain(`[Diagram](${PAGE}#S1.p1) (in it: i · k)`);
  expect(two).toContain(`[Diagram](${PAGE}#S1.p2)`);
  expect(two).toMatch(/^Let .* be a sum\.$/);
});

test('没执行的内部命令留下的设置不进正文，旁边的话留着', () => {
  const error = (name) => `<span class="ltx_ERROR undefined">${name}</span>`;
  const settings = ['namesep=&#160;,pairsep= and&#160;,', ...['Section', 'Lemma', 'Table', 'Figure'].map((x) => `Name-sg=${x},name-sg=${x},`)].join('');
  expect(convert(`<p class="ltx_p">This is shown in ${error('\\seq_if_in:NeF')}${settings}${error('\\msg_info:nne')}english<span class="ltx_ref">Section 2</span>.</p>`)).toMatch(/^This is shown in\s+Section 2\.$/);
  expect(convert(`<p class="ltx_p">${error('\\foo_bar:n')}These words belong to the sentence.</p>`)).toBe('These words belong to the sentence.');
});
