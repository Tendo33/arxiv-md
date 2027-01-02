/** 直接画在网页里的图（TikZ、xy-pic）：正文里留链接和标注，连图片一起存时存成 SVG */
import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '@core/markdown/markdown-convert';
import { dropXyCode } from '@core/markdown/paper-drawings';
import { drawingsOf } from '@core/paper-drawings-svg';
import { localizeImages } from '@core/paper-images';

const PAGE = 'https://arxiv.org/html/2401.00001v2';
const math = (tex) => `<math class="ltx_Math" alttext="${tex}" display="inline"><semantics><mi>${tex}</mi><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;
const label = (html) => `<g transform="matrix(1 0 0 1 5 5)"><foreignObject width="20" height="9" overflow="visible" transform="matrix(1 0 0 -1 0 9)"><span class="ltx_foreignobject_container"><span class="ltx_foreignobject_content">${html}</span></span></foreignObject></g>`;
const svg = (id, inside, size = 'width="150" height="90"') => `<span class="ltx_inline-block"><svg id="${id}" class="ltx_picture" ${size} viewBox="0 0 150 90"><g stroke="#000" stroke-width="0.4pt"><path style="fill:none" d="M 0 0 L 9 9"></path>${inside}</g></svg></span>`;
const GRAPH = svg('S1.F1.pic1', label(math('\\displaystyle H^{e}')) + label('a &amp; b'));
const convert = (html, assetPageUrl = PAGE) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body>${html}</body></html>`).document, { assetPageUrl });

test('图里的标注跟在链接后面，链接指到原图，图号照抄', () => {
  const md = convert(`<figure id="S1.F1" class="ltx_figure">${GRAPH}<figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_figure">Figure 1: </span>The model.</figcaption></figure>`);
  expect(md).toContain(`[Diagram, Figure 1](${PAGE}#S1.F1.pic1) (in it: $H^{e}$ · a & b)`);
  expect(md).toContain('**Figure 1:** The model.');
  expect(convert(GRAPH, '')).toContain('Diagram');
});

test('文字框、圈起来的数字、小图标照原样，不当成图', () => {
  const prose = 'Words in a coloured box. '.repeat(10).trim();
  expect(convert(`<div class="ltx_para">${svg('b', label(`<p class="ltx_p">${prose}</p>`))}</div>`).trim()).toBe(prose);
  expect(convert(`<p class="ltx_p">Step ${svg('c', label('1'), 'width="12" height="12"')} first${svg('i', '', 'width="9" height="9"')}.</p>`)).not.toContain('Diagram');
});

test('流程图里的整段文字分段保留', () => {
  const prose = 'A long node of a flow chart. '.repeat(6).trim();
  const md = convert(svg('f', label('Start') + label(prose) + label('Middle') + label('End')));
  expect(md).toContain(`${PAGE}#f)`);
  expect(md).toContain(`\n${prose}\n`);
});

const row = (cells, tag = '') => `<table id="S1.E1" class="ltx_equation ltx_eqn_table"><tbody><tr class="ltx_equation ltx_eqn_row"><td class="ltx_eqn_cell"></td>${cells}<td class="ltx_eqn_cell"></td>${tag && `<td class="ltx_eqn_cell ltx_eqn_eqno"><span class="ltx_tag ltx_tag_equation">(${tag})</span></td>`}</tr></tbody></table>`;

test('放在公式位置上的图：编号留着，标注不拆成一条条公式', () => {
  const md = convert(`<p class="ltx_p">The diagram</p>${row(`<td class="ltx_eqn_cell">${GRAPH}</td>`, '2.1')}<p class="ltx_p">commutes.</p>`);
  expect(md).toContain(`The diagram\n\n[Diagram](${PAGE}#S1.F1.pic1) (in it: $H^{e}$ · a & b) (2.1)\n\ncommutes.`);
  expect(md).not.toContain('$$');
});

const XY = '\\lx@xy@svg{\\hbox{\\raise 2pt\\hbox{\\kern 3pt$\\textstyle{A}$\\}}}}';

test('公式里夹着图：去掉几千字的内部写法，公式能显示，图另给链接', () => {
  expect(dropXyCode(`q=${XY}+1`)).toBe('q=\\boxed{\\text{diagram}}+1');
  const inner = svg('', label('<msub><mi>q</mi><mn>1</mn></msub>')).replace(' id=""', '');
  const drawn = `<math id="S1.m1" class="ltx_Math" alttext="q=${XY}" display="block"><mi>q</mi><mtext>${inner}</mtext></math>`;
  const md = convert(row(`<td class="ltx_eqn_cell">${drawn}</td>`));
  expect(md).toContain('$$\nq=\\boxed{\\text{diagram}}\n$$');
  expect(md).toContain(`[Diagram](${PAGE}#S1.m1) (in it: q1)`);
  expect(md).not.toContain('lx@');
  const [{ svg: file }] = drawingsOf(`<p>${drawn}</p>`, 'S1.m1');
  expect(file).toContain('<math xmlns="http://www.w3.org/1998/Math/MathML"><msub><mi>q</mi><mn>1</mn></msub></math>');
});

test('用符号编号的公式不露出内部代号', () => {
  expect(convert(row(`<td class="ltx_eqn_cell">${math('x=1')}</td>`, math('\\star')))).toContain('x=1\\qquad(\\star)');
});

test('连图片一起存：图存成能单独打开的 SVG，里面的照片一起放进去，取不到时保留链接', async () => {
  const inside = label(math('H^{e}')) + label('a &amp; b<br><img src="2401.00001v2/cat.jpg">');
  const page = `<html><body>${svg('S1.F1.pic1', inside)}</body></html>`;
  const fetchPaper = jest.fn(async () => new Response(page, { status: 200 }));
  const fetchImpl = jest.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }));
  const note = `[Diagram, Figure 1](${PAGE}#S1.F1.pic1) (in it: a)\n\n[Diagram](${PAGE}#gone) and [text](${PAGE}#S1)`;
  const { markdown, images, failed } = await localizeImages(note, { fetchImpl, fetchPaper });
  expect(markdown).toBe(`![Diagram, Figure 1](images/01-S1.F1.pic1.svg) (in it: a)\n\n[Diagram](${PAGE}#gone) and [text](${PAGE}#S1)`);
  expect([images.map((i) => i.filename), failed]).toEqual([['01-S1.F1.pic1.svg'], 1]);
  expect(fetchPaper.mock.calls).toEqual([[PAGE]]);
  expect(fetchImpl.mock.calls[0][0]).toBe('https://arxiv.org/html/2401.00001v2/cat.jpg');
  const file = new TextDecoder().decode(images[0].data);
  expect(file).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="170" height="110" viewBox="-10 -10 170 110"/);
  expect(file).toContain('data:image/jpeg;base64,AQID');
  expect(file).toContain('a &amp; b<br></br>');
  expect(file).not.toContain('annotation');
});

test('存下来的图：标注该分行的分行，有文字的换成正文字体，粗细和颜色带上', () => {
  const lines = '<span class="ltx_inline-block ltx_minipage" style="width:9em;"><span class="ltx_p"><span class="ltx_text ltx_font_bold" style="--ltx-fg-color:#2563EB;">one point roams,</span></span><span class="ltx_p">the others are parked</span></span>';
  const [{ svg: file }] = drawingsOf(`<p>${svg('S1.F1.pic1', label(lines) + label('<math><mi>z</mi></math>'))}</p>`, 'S1.F1.pic1');
  const { document } = parseHTML(file);
  const [words, sign] = document.querySelectorAll('foreignObject');
  expect(words.getAttribute('class')).toBe('words');
  expect(sign.hasAttribute('class')).toBe(false);
  expect(words.querySelectorAll('.ltx_p')).toHaveLength(2);
  const css = file.match(/<style>(.*?)<\/style>/)[1];
  for (const rule of ['.ltx_p,.ltx_para{display:block}', '.ltx_font_bold{font-weight:700}', 'color:var(--ltx-fg-color)']) expect(css).toContain(rule);
  expect(file).toContain('--ltx-fg-color:#2563EB');
});

test('排成格子的标注按最后一行的基线摆，嵌套的也是；没有多出来的不动', () => {
  const grid = (height, baselines, inside = '') => `<g class="ltx_tikzmatrix" transform="matrix(1 0 0 -1 0 ${height})">${baselines.map((y) => `<g class="ltx_tikzmatrix_row" transform="matrix(1 0 0 1 0 ${y})"><g>${inside}</g></g>`).join('')}</g>`;
  const [drawing] = drawingsOf(`<svg id="a" width="90" height="90">${grid(79.3, [14.52, 72.16], grid(20, [8.65, 17.5]))}${grid(17.3, [17.3])}</svg>`, 'a');
  expect(Array.from(drawing.svg.matchAll(/ltx_tikzmatrix" transform="([^"]*)"/g), (m) => m[1])).toEqual(['72.16', '17.5', '17.5', '17.3'].map((y) => `matrix(1 0 0 -1 0 ${y})`));
});

test('一行的标注照网页给的基线放，分行的不动', () => {
  const at = (inside) => `<foreignObject style="--ltx-fo-height:0.43em;font-size:10pt"><span class="ltx_foreignobject_container"><span class="ltx_foreignobject_content">${inside}</span></span></foreignObject>`;
  const [drawing] = drawingsOf(`<svg id="a" width="90" height="90">${at('<math><mi>f</mi></math>')}${at('over')}${at('one<br>two')}<foreignObject><span><span>x</span></span></foreignObject></svg>`, 'a');
  expect(Array.from(drawing.svg.matchAll(/<foreignObject([^>]*)>/g), (m) => /class="([^"]*)"/.exec(m[1])?.[1])).toEqual(['level', 'words level', 'words', 'words']);
  expect(drawing.svg).toContain('--ltx-fo-height:0.43em');
});
