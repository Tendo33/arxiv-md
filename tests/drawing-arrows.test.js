/** 示意图里的箭头：认准了两头才写「A —f→ B」，有一支认不准就只列出图里的字 */
import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '@core/markdown/markdown-convert';

const PAGE = 'https://arxiv.org/html/2401.00001v2';
const math = (tex) => `<math class="ltx_Math" alttext="${tex}" display="inline"><semantics><mi>x</mi></semantics></math>`;
/** 以 (x, y) 为中心的一处字 */
const text = (x, y, html, w = 20) => `<g transform="matrix(1 0 0 1 ${x - w / 2} ${y - 5})"><foreignObject width="${w}" height="10" transform="matrix(1 0 0 -1 0 10)">${html}</foreignObject></g>`;
const line = (from, to, more = '') => `<path fill="none" d="M ${from.join(' ')} L ${to.join(' ')}" ${more}></path>`;
const tip = (at, [x, y]) => `<g transform="matrix(${x} ${y} ${-y} ${x} ${at.join(' ')})" stroke-dasharray="none"><path d="M 3 0 L -1 2 L 0 0 L -1 -2 Z"></path></g>`;
const arrow = (from, to, more = '') => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const n = Math.hypot(dx, dy);
  return line(from, to, more) + tip(to, [dx / n, dy / n]);
};
const draw = (...parts) => {
  const html = `<svg id="d" class="ltx_picture" width="300" height="200"><g transform="translate(0,200) matrix(1 0 0 -1 0 0)">${parts.join('')}</g></svg>`;
  const md = convertAr5ivDocument(parseHTML(`<!doctype html><html><body>${html}</body></html>`).document, { assetPageUrl: PAGE });
  return /\(in it: (.*)\)/.exec(md)?.[1];
};
const [A, B, C, D] = [text(20, 150, 'A'), text(120, 150, 'B'), text(220, 150, 'C'), text(20, 50, 'D')];
const right = [[35, 150], [102, 150]];

test('方向一致的连成一串，标注写在箭头上，虚线注明', () => {
  expect(draw(A, B, C, D, arrow(...right), text(68, 160, math('f')), arrow([135, 150], [202, 150]), arrow([20, 140], [20, 62], 'stroke-dasharray="3,3"')))
    .toBe('A —$f$→ B —→ C · A —(dashed)→ D');
});

test('箭头反着画、两头都有尖、双线等号', () => {
  expect(draw(A, B, arrow([102, 150], [35, 150]))).toBe('B —→ A');
  expect(draw(A, B, arrow(...right), tip([35, 150], [-1, 0]))).toBe('A ←→ B');
  expect(draw(A, B, D, arrow(...right), line([18, 140], [18, 60]), line([22, 140], [22, 60]))).toMatch(/^A —→ B · (A = D|D = A)$/);
});

test('来回两支并排的箭头，各带各的标注', () => {
  const words = draw(A, B, arrow([35, 156], [102, 156]), arrow([105, 144], [38, 144]), text(68, 166, 'go'), text(68, 134, 'back'));
  expect(words).toBe('A —go→ B · B —back→ A');
});

test('几处一样的字编上号，0 不编；不在箭头上的字跟在后面', () => {
  expect(draw(text(20, 150, '0'), text(120, 150, 'P'), text(220, 150, 'P'), text(280, 30, 'note'), arrow(...right), arrow([135, 150], [202, 150])))
    .toBe('0 —→ P (#1) —→ P (#2) · note');
});

test('方块中间的记号不是箭头的名字', () => {
  expect(draw(A, B, arrow(...right), text(68, 140, math('\\circlearrowleft')))).toBe('A —→ B · $\\circlearrowleft$');
});

test('有一支箭头指着空处：不写一半，照旧列出图里的字', () => {
  expect(draw(A, B, arrow(...right), arrow([135, 150], [180, 100]))).toBe('A · B');
});

test('分行写的字是一处，不把整行拆开', () => {
  expect(draw(text(20, 150, '<span class="ltx_p">Read</span><span class="ltx_p">files</span>'), B, arrow(...right))).toMatch(/^Read\s+files\s* —→ B$/);
});
