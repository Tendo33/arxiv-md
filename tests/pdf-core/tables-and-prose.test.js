// 表格和正文挨在一起：列不能掉到表外，正文也不能被当成表格
import { layoutPdfText } from '@pdf-core/text/layout';

const at = (str, x, y, { size = 9, w = str.length * size * 0.45 } = {}) => ({ str, x, y, w, size, bold: false, font: 'Body' });
const h = (y, x0 = 45, x1 = 550) => ({ x0, x1, y0: y, y1: y });
const row = (y, xs, cells) => cells.map((c, i) => (c ? at(c, xs[i], y) : null)).filter(Boolean);
/** 两栏正文，两边都写满 */
const columns = (from, n) => Array.from({ length: n }, (_, i) => [at(`Left column line ${i} keeps on talking about the same study`, 45, from - i * 11, { w: 244 }), at(`Right column line ${i} goes on with the next part of it`, 306, from - i * 11, { w: 244 })]).flat();
const one = (from, n) => Array.from({ length: n }, (_, i) => at(`Body text line ${i} that is long enough to count as the usual size of this page`, 45, from - i * 11, { w: 505 }));
const read = (items, rules = []) => layoutPdfText([{ width: 595, height: 800, items, rules }]).markdown;
const X = [51, 179, 283, 381, 471];
const rows = (top, n, gap = 15) => Array.from({ length: n }, (_, i) => row(top - i * gap, X, [`Name ${'abcdefghij'[i]}`, `1.${i}2`, `0.${i}9`, `3.${i}1`, `5.${i}6`])).flat();

test('底色只框出一列里的几个格子：框线不是分行的线', () => {
  const box = (i) => { const y = 620 - i * 15; return [h(y + 10, 260, 360), h(y - 4, 260, 360)]; };
  const out = read([...one(780, 8), at('Table 1. Effects', 45, 660), ...row(640, X, ['Trait', 'Low', 'Mid', 'High', 'Top']), ...rows(620, 8)],
    [...[655, 632, 505].flatMap((y) => [h(y, 45, 160), h(y, 160, 260), h(y, 260, 360), h(y, 360, 450), h(y, 450, 550)]), ...[0, 1, 2, 4, 5].flatMap(box)]);
  expect(out).toContain('| Name a | 1.02 | 0.09 | 3.01 | 5.06 |\n| Name b | 1.12 | 0.19 | 3.11 | 5.16 |');
});

test('短名字配一句长话的两列表：话和人对得上', () => {
  const say = (y, who, words, next) => [at(who, 51, y), at(words, 127, y, { w: 415 }), at(next, 300, y - 11)];
  const out = read([...one(780, 8), at('Table 2. Quotes', 45, 670), ...row(650, [51, 320], ['Participants', 'Quotes']),
    ...say(632, 'OP12', 'When I walk up the stairs something pinches my leg and that hurts me', 'up to my back.'),
    ...say(606, 'HP24', 'There was this older man who came alone and fell in front of the door', 'and was hurt.'),
    ...say(580, 'OP1', 'I have suffered because of that and there is no one that you can ask', 'about the way.')], [h(662), h(643)]);
  expect(out).toMatch(/\| OP12 \| When I walk .* up to my back\. \|\n\| HP24 \| There was .* and was hurt\. \|\n\| OP1 \| I have suffered .* about the way\. \|/);
});

test('几行合写的 p 值夹在两行中间：自成一列，不贴到旁边的数上', () => {
  const Y = [51, 220, 300, 380];
  const group = (y, p) => [...row(y, Y, ['Good', '65.5 (74)', '54.5 (6)', '35.9 (42)']), ...row(y - 16, Y, ['Poor', '25.7 (29)', '45.5 (5)', '23.4 (15)']), at(p, 500, y - 7)];
  const out = read([...one(780, 8), at('Table 3. Sleep', 45, 670), ...row(650, [...Y, 495], ['Item', 'All', 'Low', 'High', 'p-Value']), ...group(630, '0.742'), ...group(598, '0.682'), ...group(566, '<0.001')]);
  expect(out).toContain('| Item | All | Low | High | p-Value |');
  expect(out).not.toMatch(/\d\) (0\.|<)|(0\.742|0\.682|<0\.001) \d/);
  for (const p of ['0.742', '0.682', '<0.001']) expect(out).toMatch(new RegExp(`\\| ${p} \\|`));
});

test('表格下面紧接着两栏正文：表格完整，正文还是正文，右边的列也不掉出去', () => {
  const out = read([...columns(780, 10), at('TABLE 3. Predictors of the score', 45, 650), ...row(630, X, ['Variable', 'B', 'Error', 'Beta', 't']), ...rows(614, 8), ...columns(479, 20)], [h(640), h(624), h(500), h(41)]);
  expect(out).toContain('| Variable | B | Error | Beta | t |');
  expect(out).toContain('| Name h | 1.72 | 0.79 | 3.71 | 5.76 |');
  expect(out).not.toMatch(/^\|.*column line/m);
  expect(out).toMatch(/Left column line 19/);
});

test('两栏正文里刚好在行首的「Table 3.」：不把正文当成表格', () => {
  const text = columns(780, 40);
  text[40].str = 'Table 3. This is due to a better setting used in the analysis';
  expect(read(text)).not.toMatch(/^\|/m);
});
