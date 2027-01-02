// 画了线的表格：线从 pdf.js 的操作列表里读，再按线分行分列
import { layoutPdfText } from '@pdf-core/text/layout';
import { OPS_USED, longRules, rulesOf } from '@pdf-core/text/rules';
import { isCount } from '@pdf-core/text/cells';
import fs from 'fs';
import path from 'path';

const it_ = (str, x, y, size = 9) => ({ str, x, y, w: str.length * size * 0.45, size, bold: false, font: 'Body' });
const body = (from) => Array.from({ length: 8 }, (_, i) => ({ ...it_(`Body text line ${i} that is long enough to count as the usual size of this page.`, 50, from - i * 12, 10), w: 430 }));
const h = (y, ...xs) => xs.slice(1).map((x1, i) => ({ x0: xs[i], x1, y0: y, y1: y }));
const md = (items, rules) => layoutPdfText([{ width: 600, height: 800, items: [...body(780), ...items], rules }]).markdown;

test('用到的编号和装着的 pdf.js 一致', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../node_modules/pdfjs-dist/legacy/build/pdf.mjs'), 'utf8');
  const ops = src.slice(src.indexOf('const OPS = {'), src.indexOf('};', src.indexOf('const OPS = {')));
  for (const [name, n] of Object.entries(OPS_USED)) expect(ops).toMatch(new RegExp(`\\b${name}: ${n}\\b`));
});

describe('rulesOf', () => {
  const list = (...steps) => ({ fnArray: steps.map((s) => OPS_USED[s[0]]), argsArray: steps.map((s) => s[1]) });
  const path_ = (op, data) => ['constructPath', [OPS_USED[op], [Float32Array.from(data)], null]];
  test('移动过的坐标、存取状态、填色的长方形', () => {
    const rules = rulesOf(list(['save', null], ['transform', [1, 0, 0, 1, 100, 200]], path_('stroke', [0, 0, 0, 1, 50, 0]), ['restore', null], path_('stroke', [0, 0, 0, 1, 0, 40]), path_('fill', [0, 10, 10, 1, 60, 10, 1, 60, 10.5, 1, 10, 10.5, 4])));
    expect(rules).toEqual([{ x0: 100, x1: 150, y0: 200, y1: 200 }, { x0: 0, x1: 0, y0: 0, y1: 40 }, { x0: 10, x1: 60, y0: 10, y1: 10 }]);
  });
  test('曲线、斜线、太短的和读不懂的都不要', () => {
    expect(rulesOf(list(path_('stroke', [0, 0, 0, 2, 1, 1, 2, 2, 50, 0]), path_('stroke', [0, 0, 0, 1, 50, 30]), path_('stroke', [0, 0, 0, 1, 2, 0]), path_('stroke', [9, 9])))).toEqual([]);
    const half = rulesOf(list(path_('stroke', [0, 0, 0, 1, 4, 0]), path_('stroke', [0, 0, 0, 1, 0, 4]))); // 「1/2」的分数线留着给公式，表格不看
    expect([half.length, longRules(half)]).toEqual([1, []]);
    expect(rulesOf(undefined)).toEqual([]);
    expect(rulesOf({})).toEqual([]);
  });
});

test('每行之间画了线：一格写成几行的接在一起，两列的长句子也认得出', () => {
  const out = md([it_('Table 1. Concepts', 50, 650), it_('Concept', 50, 630), it_('Definition', 150, 630),
    it_('Culture', 50, 610), it_('The values that people in an organisation share and', 150, 610), it_('pass on to new members.', 150, 600),
    it_('Care', 50, 580), it_('What is done for a patient.', 150, 580), it_('Service', 50, 560), it_('A place that gives care.', 150, 560)],
  [640, 623, 594, 573, 553].flatMap((y) => h(y, 48, 148, 480)));
  expect(out).toContain('| Concept | Definition |\n| --- | --- |\n| Culture | The values that people in an organisation share and pass on to new members. |\n| Care | What is done for a patient. |\n| Service | A place that gives care. |');
});

test('上下合并的格子：短线只切开它盖住的那几列，空着的列留着', () => {
  const out = md([it_('Table 1. Themes', 50, 650), it_('Theme', 50, 630), it_('Part', 150, 630), it_('Item', 300, 630),
    it_('Health', 50, 610), it_('Watch', 150, 610), it_('Pulse', 300, 610), it_('Sleep', 300, 590), it_('Phone', 150, 570), it_('Steps', 300, 570)],
  [...h(640, 48, 148, 298, 480), ...h(623, 48, 148, 298, 480), ...h(602, 298, 480), ...h(582, 148, 298, 480), ...h(560, 48, 148, 298, 480)]);
  expect(out).toContain('| Health | Watch | Pulse |\n|  |  | Sleep |\n|  | Phone | Steps |');
});

test('「27 (22.9%)」上下挨着是两行，第一格的名字可以接着写', () => {
  const rows = [['Age', 'Below 30', '27 (22.9%)', 610], ['', '30–60', '33 (27.0%)', 600], ['Place of', 'Urban', '27 (16.1%)', 585], ['residence', 'Rural', '33 (39.3%)', 575], ['Work', 'Paid', '20 (30.1%)', 560], ['', 'Unpaid', '40 (20.3%)', 550]];
  const out = md([it_('Table 1. People', 50, 650), it_('Variable', 50, 630), it_('Category', 150, 630), it_('Died', 300, 630), ...rows.flatMap(([a, b, c, y]) => [...(a ? [it_(a, 50, y)] : []), it_(b, 150, y), it_(c, 300, y)])],
    [640, 622, 542].flatMap((y) => h(y, 48, 148, 298, 480)));
  expect(out).toContain('| Place of residence | Urban | 27 (16.1%) |\n|  | Rural | 33 (39.3%) |\n| Work | Paid | 20 (30.1%) |');
  for (const c of ['27 (22.9%)', '57/184 (31)', '0.14 (0.1–1.45)', '5%', '12']) expect(isCount(c)).toBe(true);
  for (const c of ['30 patients', '(1.2)', 'Age', '']) expect(isCount(c)).toBe(false);
});

test('没有画线的页照旧读', () => {
  const items = [it_('Table 1. Scores', 50, 650), it_('Name', 50, 630), it_('Score', 200, 630), it_('a', 50, 615), it_('1.5', 200, 615), it_('b', 50, 600), it_('2.5', 200, 600)];
  expect(md(items, [])).toBe(md(items, undefined));
  expect(md(items, undefined)).toContain('| a | 1.5 |');
});
