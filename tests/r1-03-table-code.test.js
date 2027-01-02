import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';
import { guessCodeLanguage } from '../src/core/markdown/ar5iv-turndown-rules';

beforeAll(() => { global.Node = Node; });
const conv = (body) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article>${body}</article></body></html>`).document);

describe('R1-03 表格', () => {
  test('单元格公式含 | 的简单表格输出 GFM，| 被转义', () => {
    const md = conv(`<table class="ltx_tabular">
      <tr><td>Batch Size</td><td><math alttext="|\\Theta|"><mi>Θ</mi></math></td></tr>
      <tr><td>16</td><td>4.7M</td></tr></table>`);
    expect(md).not.toContain('<table');
    expect(md).toContain('| Batch Size | $\\|\\Theta\\|$ |');
    expect(md).toContain('| --- | --- |');
  });
  test('已有 \\| 的范数公式也能正确转义', () => {
    const md = conv(`<table class="ltx_tabular"><tr><td>a</td><td><math alttext="\\|x\\|"><mi>x</mi></math></td></tr></table>`);
    expect(md).toContain('$\\\\|x\\\\|$');
  });
  test('有 rowspan 的表格仍回退 HTML', () => {
    expect(conv(`<table class="ltx_tabular"><tr><td rowspan="2">x</td><td>a</td></tr><tr><td>b</td></tr></table>`)).toContain('<table');
  });
  test('只有 colspan 的表格走 GFM，跨列用空格子补齐', () => {
    const md = conv(`<table class="ltx_tabular"><tr><td colspan="2">x</td></tr><tr><td>a</td><td>b</td></tr></table>`);
    expect(md).not.toContain('<table');
    expect(md).toContain('| x |   |');
    expect(md).toContain('| a | b |');
  });
  // 结构取自 2401.04088 表 2：\\makecell 里的换行是一张嵌套的单列小表
  const cell = (...lines) => `<table class="ltx_tabular ltx_align_middle">${lines.map((x) => `<tr class="ltx_tr"><td class="ltx_td"><span class="ltx_text">${x}</span></td></tr>`).join('\n')}</table>`;
  test('单元格里用来换行的小表不影响整张表转成 GFM', () => {
    const md = conv(`<table class="ltx_tabular"><tr><td>Model</td><td>${cell('Active', 'Params')}</td></tr>
      <tr><td>Mixtral 8x7B</td><td>${cell('<math alttext="\\pm 13"><mi>x</mi></math>', 'B')}</td></tr></table>`);
    expect(md).not.toContain('<table');
    expect(md).toContain('| Model | Active Params |');
    expect(md).toContain('| Mixtral 8x7B | $\\pm 13$ B |');
  });
  test('只能用 HTML 表示的表格里，换行和单词间的空格都还在', () => {
    const md = conv(`<table class="ltx_tabular"><tr><td rowspan="2">${cell('Active', 'Params')}</td><td><b>Top</b> <b>one</b></td></tr><tr><td>b</td></tr></table>`);
    expect(md).toContain('>Active Params<');
    expect(md).toContain('><strong>Top</strong> <strong>one</strong><');
    expect(md.match(/<table/g)).toHaveLength(1);
  });
  test('行尾的连字符后面不加空格', () => {
    expect(conv(`<table class="ltx_tabular"><tr><td>x</td><td>${cell('Few-', 'shot')}</td></tr></table>`)).toContain('| x | Few-shot |');
  });
  test('嵌套的多列表格不摊开', () => {
    const md = conv(`<table class="ltx_tabular"><tr><td>x</td><td><table><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table></td></tr></table>`);
    expect(md.match(/<table/g)).toHaveLength(2);
  });
});

describe('R1-03 代码块语言', () => {
  test('DPO 的 PyTorch 代码带 python 标记', () => {
    const md = conv(`<p>code:</p><pre class="ltx_verbatim ltx_font_typewriter">
import torch.nn.functional as F

def dpo_loss(pi_logps, ref_logps, beta):
    return -F.logsigmoid(beta)
</pre>`);
    expect(md).toMatch(/```python\nimport torch\.nn\.functional as F\n\ndef dpo_loss/);
  });
  test('猜不出语言时不写标记', () => {
    expect(guessCodeLanguage('x := y + 1')).toBe('');
    expect(guessCodeLanguage('pip install torch')).toBe('bash');
    expect(guessCodeLanguage('{"a": 1}')).toBe('json');
    expect(guessCodeLanguage('#include <stdio.h>\nint main(){}')).toBe('cpp');
  });
});

// 结构取自 2107.03374（可见空格 ␣）、2302.13971（行号、弯引号）、2011.10566（算法框里的 PyTorch）
describe('lstlisting 代码清单', () => {
  const span = (text) => `<span class="ltx_text ltx_font_typewriter">${text}</span>`;
  const line = (text, number = '') => `<div class="ltx_listingline">${number && `
      <span class="ltx_tag ltx_tag_listingline">${number}</span>
      `}${span(text)}
</div>`;
  const listing = (lines) => `<div class="ltx_listing ltx_lst_language_Python ltx_lstlisting"><div class="ltx_listing_data"><a href="data:text/plain;base64,eA==" download="">⬇</a></div>
${lines.join('')}</div>`;

  test('一行一行输出，保留缩进和空行，去掉下载箭头和可见空格', () => {
    const md = conv(`<div class="ltx_para">${listing([line('def f(x):'), line('    """␣Add␣1.'), line('␣␣␣␣"""'), line(''), line('    return x + 1')])}</div>`);
    expect(md).toContain('```python\ndef f(x):\n    """ Add 1.\n    """\n\n    return x + 1\n```');
    expect(md).not.toMatch(/[⬇␣]/);
  });
  test('不带行号，引号还原成直引号，尖括号照原样', () => {
    const md = conv(`<div class="ltx_para">${listing([line('import re', '1'), line('def f(t):', '2'), line("    return re.sub(’&lt;[^&gt;]*&gt;’, ’’, t)", '3')])}</div>`);
    expect(md).toContain("```python\nimport re\ndef f(t):\n    return re.sub('<[^>]*>', '', t)\n```");
  });
  test('算法框里的代码保留缩进', () => {
    const md = conv(`<figure class="ltx_float ltx_float_algorithm"><figcaption>Algorithm 1 SimSiam</figcaption>${listing([line('for x in loader:'), line('    z = f(x)'), line(''), line('def D(p, z):'), line('    return p')])}</figure>`);
    expect(md).toMatch(/```\nAlgorithm 1 SimSiam\n─+\nfor x in loader:\n    z = f\(x\)\n\ndef D\(p, z\):\n    return p\n```/);
  });
  test('表格里仍是行内代码，尖括号不会变成 HTML 标签', () => {
    const md = conv(`<table class="ltx_tabular"><tr><td>Format</td><td>Example</td></tr><tr><td>Jupyter</td><td>${listing([line('&lt;jupyter_code&gt;a␣=␣1'), line('print(a)')])}</td></tr></table>`);
    expect(md).toContain('| Jupyter | `<jupyter_code>a = 1 print(a)` |');
  });
});
