import katex from 'katex';
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';
import { cleanLatexFormula } from '../src/core/markdown/ar5iv-math';

beforeAll(() => {
  global.Node = Node;
});

const conv = (body) => convertAr5ivDocument(
  parseHTML(`<!doctype html><html><body><article>${body}</article></body></html>`).document,
);

const renders = (tex, displayMode = false) => {
  expect(() => katex.renderToString(tex, {
    throwOnError: true, displayMode, strict: 'ignore',
  })).not.toThrow();
};

describe('LaTeX 兼容性（MathJax / KaTeX 都能渲染）', () => {
  test('\\bm 换成 \\boldsymbol（MathJax 默认没有 bm 宏）', () => {
    expect(cleanLatexFormula('\\bm{M}_{s+1}')).toBe('\\boldsymbol{M}_{s+1}');
    expect(cleanLatexFormula('\\bm{M}')).not.toContain('\\bm');
    renders(cleanLatexFormula('\\bm{M}_{s+1}=\\bm{A}\\bm{B}'));
  });

  test('\\textnormal 换成 \\text，\\textsc 换成 \\text', () => {
    expect(cleanLatexFormula('\\textnormal{softmax}')).toBe('\\text{softmax}');
    expect(cleanLatexFormula('\\textsc{Name}')).toBe('\\text{Name}');
    renders(cleanLatexFormula('\\textnormal{softmax}(x)'));
  });

  test('\\bmod 不会被误当成 \\bm', () => {
    const out = cleanLatexFormula('k=s\\bmod K');
    expect(out).toContain('\\bmod');
    expect(out).not.toContain('\\boldsymbolod');
    renders(out);
  });

  test('正文公式转换后全部可渲染（\\bm + 下标 + 分式）', () => {
    const md = conv(`<p>Value <math alttext="\\bm{h}_{s+1}\\in\\mathbb{R}^{d}"><mi>h</mi></math> stays.</p>`);
    expect(md).not.toContain('\\bm');
    const tex = md.match(/\$([^$]+)\$/)[1];
    renders(tex);
  });

  test('\\text{…} 里的数学命令不破坏渲染，也不丢内容', () => {
    // \bm 在 text 模式下非法，KaTeX 会整条报错
    expect(cleanLatexFormula('\\text{\\bm{x}}')).toBe('\\text{x}');
    renders(cleanLatexFormula('\\text{\\bm{x}}'));
    // 文本里的 \times 要变成可见的 ×，不能连同内容一起删掉
    const times = cleanLatexFormula('\\text{3\\times 3}');
    expect(times).toContain('×');
    renders(times);
    // 文本字体命令本身在 text 模式下合法，必须保留
    expect(cleanLatexFormula('\\text{\\textbf{bold}}')).toBe('\\text{\\textbf{bold}}');
    // 含 $…$ 的文本组交给 splitDollarsInTextGroups，公式体内容不丢
    const dollars = cleanLatexFormula('\\text{3$\\times$3}');
    expect(dollars).toContain('\\times');
    renders(dollars);
  });

  test('\\diag 等自定义算子仍按原规则处理', () => {
    expect(cleanLatexFormula('\\text{\\diag} A')).toBe('\\text{diag} A');
    const out = cleanLatexFormula('\\bm{\\sigma}^{2}=\\diag(\\bm{\\Sigma})');
    expect(out).toContain('\\operatorname{diag}');
    renders(out);
  });
});

describe('多行方程表', () => {
  const equationGroup = `
    <table class="ltx_equationgroup ltx_eqn_table"><tbody>
      <tr class="ltx_equation ltx_eqn_row"><td class="ltx_eqn_cell"></td>
        <td class="ltx_td ltx_align_right ltx_eqn_cell"><math alttext="\\displaystyle\\bm{M}_{s+1}" display="inline"><mi>M</mi></math></td>
        <td class="ltx_td ltx_align_left ltx_eqn_cell"><math alttext="\\displaystyle=\\bm{M}_{s}\\bm{W}_{s}+\\bm{v}_{s}\\bm{b}_{s}^{\\top}," display="inline"><mi>x</mi></math></td>
        <td class="ltx_eqn_cell ltx_eqn_eqno" rowspan="2"><span class="ltx_tag ltx_tag_equationgroup">(6)</span></td>
      </tr>
      <tr class="ltx_equation ltx_eqn_row"><td class="ltx_eqn_cell"></td>
        <td class="ltx_td ltx_align_right ltx_eqn_cell"><math alttext="\\displaystyle\\bm{h}_{s+1}" display="inline"><mi>h</mi></math></td>
        <td class="ltx_td ltx_align_left ltx_eqn_cell"><math alttext="\\displaystyle=\\bm{M}_{s+1}\\bm{r}_{s}." display="inline"><mi>y</mi></math></td>
      </tr>
    </tbody></table>`;

  test('一条多行公式合并成一个 display 块，不再拆成 4 个 $$', () => {
    const md = conv(equationGroup);
    const blocks = md.match(/\$\$/g) || [];
    expect(blocks.length).toBe(2); // 一个 $$…$$ 的开闭
    expect(md).toContain('\\begin{aligned}');
    expect(md).toContain('\\end{aligned}');
    const tex = md.match(/\$\$([\s\S]+?)\$\$/)[1];
    renders(tex, true);
  });

  test('公式编号保留为 \\tag', () => {
    const md = conv(equationGroup);
    expect(md).toContain('\\tag{6}');
  });

  const row = (left, right, number = '') => `<tbody><tr class="ltx_equation ltx_eqn_row"><td class="ltx_eqn_cell ltx_eqn_center_padleft"></td>
    <td class="ltx_td ltx_eqn_cell">${left && `<math alttext="\\displaystyle ${left}" display="inline"><mi>l</mi></math>`}</td>
    <td class="ltx_td ltx_eqn_cell"><math alttext="\\displaystyle ${right}" display="inline"><mi>r</mi></math></td>
    <td class="ltx_eqn_cell ltx_eqn_center_padright"></td>${number && `<td rowspan="1" class="ltx_eqn_cell ltx_eqn_eqno"><span class="ltx_tag ltx_tag_equation">(${number})</span></td>`}</tr></tbody>`;
  const formulas = (rows) => [...conv(`<table class="ltx_equationgroup ltx_eqn_table">${rows.join('')}</table>`).matchAll(/\$\$([\s\S]+?)\$\$/g)].map((m) => m[1].trim());

  test('左边空着的续行接在上一行后面，对齐在等号处', () => {
    const got = formulas([row('a', '=b+c'), row('', '\\leq d'), row('', '=0.', '7')]);
    expect(got).toEqual(['\\begin{aligned}a &= b+c \\\\ & \\leq d \\\\ & =0.\\end{aligned}\\tag{7}']);
    renders(got[0], true);
  });

  test('整组都没有左列时，按剩下的两列对齐', () => {
    const cell = (tex) => `<td class="ltx_td ltx_eqn_cell">${tex && `<math alttext="\\displaystyle ${tex}" display="inline"><mi>l</mi></math>`}</td>`;
    const got = formulas([`<tbody><tr>${cell('')}${cell('\\min_{w}')}${cell('R(w)')}<td class="ltx_eqn_cell ltx_eqn_eqno" rowspan="2"><span class="ltx_tag ltx_tag_equationgroup">(IRM)</span></td></tr>
      <tr>${cell('')}${cell('\\text{subject to}')}${cell('w>0')}</tr></tbody>`]);
    expect(got).toEqual(['\\begin{aligned}\\min_{w} & R(w) \\\\ \\text{subject to} & w>0\\end{aligned}\\tag{IRM}']);
  });

  test('各有左边的几行仍是几条公式；续行再带编号就另起一条', () => {
    expect(formulas([row('a', '=b'), row('c', '=d')])).toEqual(['a =b', 'c =d']);
    expect(formulas([row('', 'a=b'), row('', 'c=d')])).toEqual(['a=b', 'c=d']);
    expect(formulas([row('a', '=b', '1'), row('', '=c', '2')])).toEqual(['a =b\\tag{1}', '=c\\tag{2}']);
  });

  test('单行方程不额外包 aligned', () => {
    const md = conv(`<table class="ltx_equation ltx_eqn_table"><tbody><tr class="ltx_equation ltx_eqn_row">
      <td class="ltx_eqn_cell"></td>
      <td class="ltx_eqn_cell"><math alttext="\\bm{\\delta}_{s}=f_{k}(\\bm{x}_{s})-\\bm{x}_{s}." display="block"><mi>d</mi></math></td>
      <td class="ltx_eqn_cell ltx_eqn_eqno"><span class="ltx_tag ltx_tag_equation">(1)</span></td>
    </tr></tbody></table>`);
    expect(md).not.toContain('\\begin{aligned}');
    expect(md).toContain('\\tag{1}');
    renders(md.match(/\$\$([\s\S]+?)\$\$/)[1], true);
  });
});

describe('表格里的公式', () => {
  test('单元格里的 display 公式降级为行内，表格不被赶回 HTML', () => {
    const md = conv(`<table class="ltx_tabular"><tr><th>Method</th><th>Read</th></tr>
      <tr><td>Linear</td><td><span class="ltx_inline-block"><span class="ltx_p"><math alttext="\\displaystyle\\frac{\\bm{q}_{s}}{\\bm{z}_{s+1}^{\\top}\\bm{q}_{s}}" display="inline"><mi>q</mi></math></span></span></td></tr></table>`);
    expect(md).not.toContain('<table');
    expect(md).toContain('| Method | Read |');
    expect(md).toContain('$\\dfrac{');
    const tex = md.match(/\$([^$]+)\$/)[1];
    renders(tex);
  });

  test('单元格里的分式升级为 \\dfrac（行内不被压成小号）', () => {
    const md = conv(`<table class="ltx_tabular"><tr><th>A</th></tr>
      <tr><td><math alttext="\\displaystyle\\frac{\\bm{q}}{\\bm{z}}" display="inline"><mi>q</mi></math></td></tr></table>`);
    expect(md).toContain('$\\dfrac{');
    renders(md.match(/\$([^$]+)\$/)[1]);
  });

  test('colspan 表格转 GFM 且跨列补空格子', () => {
    const md = conv(`<table class="ltx_tabular"><tr><th colspan="2">Head</th></tr>
      <tr><td>a</td><td>b</td></tr></table>`);
    expect(md).not.toContain('<table');
    expect(md).toContain('| Head |   |');
  });
});

describe('作者行', () => {
  test('去掉单位、"Equal contribution" 和多余空格', () => {
    const md = conv(`<div class="ltx_authors">
      <span class="ltx_creator"><span class="ltx_personname">Xuan Ouyang
      </span></span>
      <span class="ltx_author_before">  </span><span class="ltx_creator"><span class="ltx_personname">Zefan Cai
      </span><span class="ltx_author_notes"><span class="ltx_contact ltx_role_affiliation"><span class="ltx_contact_name">Affiliation: </span>UW-Madison</span></span></span>
      <span class="ltx_author_before">  </span><span class="ltx_creator"><span class="ltx_personname"><sup class="ltx_sup">*</sup>Equal contribution
      </span></span></div>`);
    expect(md).toContain('Xuan Ouyang, Zefan Cai');
    expect(md).toContain('Affiliations: UW-Madison'); // 单位另起一行；不是每位都写了，就不说是谁的
    expect(md).not.toMatch(/Cai.*UW-Madison/);
    expect(md).not.toMatch(/Cai.*Equal contribution/);
    expect(md).not.toMatch(/Ouyang ,/);
  });

  test('纯单位条目不会粘成一个假作者', () => {
    const md = conv(`<div class="ltx_authors">
      <span class="ltx_creator"><span class="ltx_personname">Chelsea Finn
      </span></span>
      <span class="ltx_author_before">  </span><span class="ltx_creator"><span class="ltx_personname"><span class="ltx_note"><sup class="ltx_note_mark">2</sup></span> Stanford University CZ Biohub
      </span></span></div>`);
    expect(md).toContain('Chelsea Finn');
    expect(md).not.toMatch(/Finn.*Stanford University/);
  });

  test('用 <span> 包住的真实姓名不能被误删', () => {
    const md = conv(`<div class="ltx_authors">
      <span class="ltx_creator"><span class="ltx_personname"><span class="ltx_text ltx_font_bold">Ada Lovelace</span></span></span>
      <span class="ltx_author_before">  </span><span class="ltx_creator"><span class="ltx_personname"><span class="ltx_text">Alan Turing</span></span></span></div>`);
    expect(md).toContain('Ada Lovelace');
    expect(md).toContain('Alan Turing');
  });

  test('同一作者条目里用 & 并列的两个人保留分隔', () => {
    // ar5iv 会把 "Stefan Schoepf & Alexandra Brintrup" 放在同一个 personname 里
    const md = conv(`<div class="ltx_authors">
      <span class="ltx_creator"><span class="ltx_personname">Jack Foster
      </span></span>
      <span class="ltx_author_before">  </span><span class="ltx_creator"><span class="ltx_personname">Stefan Schoepf &amp; Alexandra Brintrup
      </span></span></div>`);
    expect(md).toMatch(/Jack Foster,\s*Stefan Schoepf,\s*Alexandra Brintrup/);
  });
});

describe('正文残留清理', () => {
  test('拆分公式后不留下只含空格的孤行', () => {
    const md = conv('<p><math alttext="a"><mi>a</mi></math><math alttext="b"><mi>b</mi></math></p>');
    expect(md).not.toMatch(/^[ \t]+$/m);
  });

  test('Turndown 转义的连字符还原', () => {
    // 真实结构：<math> 后紧跟 "-dimensional"，Turndown 会把行内文本开头的 - 转义成 \-
    const md = conv('<p><math alttext="d"><mi>d</mi></math>-dimensional vectors and a value of <span></span>-0.60.</p>');
    expect(md).toContain('$d$-dimensional');
    expect(md).toContain('-0.60');
    expect(md).not.toMatch(/(?<!\\)\\-/);
  });

  test('&#160; 等数字实体被解码', () => {
    const md = conv('<p>20&#160;TPP and 3&#215;3 patches.</p>');
    expect(md).not.toContain('&#');
    expect(md).toContain('20 TPP');
  });

  test('控制字符实体不会打断表格行', () => {
    const md = conv(`<table class="ltx_tabular"><tr><th>A</th><th>B</th></tr>
      <tr><td>x&#10;y</td><td>z</td></tr></table>`);
    expect(md).not.toContain('&#');
    // 解码出的换行若原样保留，GFM 表格会被切断
    const tableLine = md.split('\n').find((l) => l.includes('| x'));
    expect(tableLine).toBeTruthy();
    expect(tableLine).toContain('| z |');
  });
});

describe('\\mbox 里装公式', () => {
  test.each([
    ['\\mbox{\\boldsymbol{\\theta}}', '{\\boldsymbol{\\theta}}'],
    ['x_{\\mbox{\\cal A}}', 'x_{{\\cal A}}'],
    ['\\mbox{\\bf{E}}', '{\\bf{E}}'],
    ['\\mbox{\\rm I\\hspace{-.17em}R}', '{\\rm I\\hspace{-.17em}R}'],
    ['\\mbox{\\em foo bar}', '\\textit{foo bar}'],
    ['\\mbox{\\sc Sat}', '\\text{Sat}'],
    ['\\mbox{\\quad if \\quad}x', '\\text{\\quad if \\quad }x'],
    ['\\mbox{ if }x', '\\text{ if }x'],
    ['\\mbox{\\rm 5\\% of data}', '\\textrm{5\\% of data}'],
    ['\\mbox{\\rm for all\\ }x', '\\textrm{for all\\ }x'],
  ])('%s', (tex, expected) => {
    expect(cleanLatexFormula(tex)).toBe(expected);
    renders(expected);
  });
});

describe('作者自定义的命令按页面显示的字补上', () => {
  const inline = (tex, mathml) => /\$([^$]+)\$/.exec(conv(`<p>see <math alttext="${tex}" display="inline">${mathml}</math> here</p>`))[1];

  test('同名、只差一个前缀、写在下标里', () => {
    expect(inline('\\codim(W)', '<mi>codim</mi><mi>W</mi>')).toBe('\\operatorname{codim}(W)');
    expect(inline('G_{\\ssc}(F)', '<msub><mi>G</mi><mi>sc</mi></msub><mi>F</mi>')).toBe('G_{\\operatorname{sc}}(F)');
    const script = inline('G_\\val x', '<msub><mi>G</mi><mi>val</mi></msub>');
    expect(script).toBe('G_{\\operatorname{val}} x');
    renders(script);
  });

  test('下标在正下方的用 \\operatorname*；放进 \\text 里的只留字', () => {
    expect(inline('\\esssup_{x}f', '<munder><mi>esssup</mi><mi>x</mi></munder><mi>f</mi>')).toBe('\\operatorname*{esssup}_{x}f');
    expect(inline('\\text{\\val}x', '<mtext><mi>val</mi></mtext>')).toBe('\\text{val}x');
  });

  test('标准命令、源码里写明的字、换行后的字母都不动', () => {
    for (const [tex, mathml] of [
      ['\\sin x', '<mi>sin</mi><mi>x</mi>'],
      ['\\min_{x}f_{\\mathrm{in}}', '<munder><mi>min</mi><mi>x</mi></munder><mi>in</mi>'],
      ['a\\bmod b', '<mi>a</mi><mo>mod</mo><mi>b</mi>'],
    ]) expect(inline(tex, mathml)).toBe(tex);
    expect(conv('<p>x <math alttext="a \\\\val b" display="inline"><mi>val</mi></math></p>')).toContain('\\\\val b');
  });
});

test('公式后面紧跟数字：数字并进公式，Obsidian 才认得出（32×32）', () => {
  const m = (tex) => `<math alttext="${tex}" display="inline"><mi>x</mi></math>`;
  expect(conv(`<p>on 32${m('\\times')}32 images, ${m('\\pm')}0.5 and ${m('x')} 2</p>`)).toContain('on 32$\\times32$ images, $\\pm0.5$ and $x$ 2');
  expect(conv(`<p>about ${m('\\sim')}52,000 questions, ${m('x')}1, 2</p>`)).toContain('about $\\sim52{,}000$ questions, $x1$, 2');
  renders('\\times32');
});

test('三个紧挨着的行内公式各自独立，中间那个不变成单独一段', () => {
  const m = (tex) => `<math alttext="${tex}" display="inline"><mi>x</mi></math>`;
  expect(conv(`<p>as ${m('H^{e}')}${m('Z_{1}')}${m('Y^{e}')} show</p>`)).toContain('as $H^{e}$ $Z_{1}$ $Y^{e}$ show');
  expect(conv(`<p>as ${m('a')} ${m('b')} ${m('c')} show <code>x</code> <code>y</code></p>`)).toContain('as $a$ $b$ $c$ show `x` `y`');
});
