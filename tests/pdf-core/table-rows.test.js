// 表格里一行是一行：不把几行挤进一格，不读到一半就断，也不把一格折的行拆成两行
import { layoutPdfText } from '@pdf-core/text/layout';

const it_ = (str, x, y, size = 9) => ({ str, x, y, w: str.length * size * 0.45, size, bold: false, font: 'Body' });
const body = Array.from({ length: 8 }, (_, i) => ({ ...it_(`Body text line ${i} that is long enough to count as the usual size of this page.`, 50, 780 - i * 12, 10), w: 430 }));
const h = (y, ...xs) => xs.slice(1).map((x1, i) => ({ x0: xs[i], x1, y0: y, y1: y }));
const md = (items, rules = []) => layoutPdfText([{ width: 600, height: 800, items: [...body, ...items], rules }]).markdown;
const row = (y, ...cells) => cells.map(([x, str]) => it_(str, x, y));

test('the group name stands halfway between its two rows', () => {
  const out = md([it_('Table 1. Participants', 50, 650), ...row(630, [50, 'Variable'], [200, 'Group'], [380, 'n (%)']),
    ...row(612, [200, 'Female'], [380, '42 (36.8)']), ...row(606, [50, 'Gender']), ...row(600, [200, 'Male'], [380, '72 (63.2)']),
    ...row(582, [200, 'Public'], [380, '47 (41.2)']), ...row(570, [50, 'Insurance'], [200, 'Private'], [380, '61 (53.5)']), ...row(558, [200, 'None'], [380, '6 (5.3)']),
    ...row(540, [200, 'Employed'], [380, '24 (21.0)']), ...row(534, [50, 'Work']), ...row(528, [200, 'Not employed'], [380, '90 (79.0)'])],
  [640, 622, 592, 550, 520].flatMap((y) => h(y, 48, 480)));
  expect(out).toContain('| Gender | Female | 42 (36.8) |\n|  | Male | 72 (63.2) |\n| Insurance | Public | 47 (41.2) |\n|  | Private | 61 (53.5) |\n|  | None | 6 (5.3) |\n| Work | Employed | 24 (21.0) |\n|  | Not employed | 90 (79.0) |');
});

test('the p value stands halfway between the rows before and after', () => {
  const pair = (y, name, a, b, p) => [...row(y, [220, 'Before'], [300, a[0]], [360, a[1]]), ...row(y - 6, [50, name], [430, p]), ...row(y - 12, [220, 'After'], [300, b[0]], [360, b[1]])];
  const out = md([it_('Table 1. Answers', 50, 650), ...row(630, [50, 'Question'], [220, 'Time'], [300, 'N'], [360, '%'], [430, 'p']),
    ...pair(612, 'Is it useful?', ['54', '88.5'], ['59', '96.7'], '0.125'), ...pair(582, 'Is it safe?', ['41', '67.2'], ['55', '90.2'], '0.003'), ...pair(552, 'Is it real?', ['52', '85.2'], ['53', '86.9'], '1.000')],
  [640, 622, 592, 562, 532].flatMap((y) => h(y, 48, 480)));
  expect(out).toContain('| Is it useful? | Before | 54 | 88.5 | 0.125 |\n|  | After | 59 | 96.7 |  |\n| Is it safe? | Before | 41 | 67.2 | 0.003 |\n|  | After | 55 | 90.2 |  |');
});

test('a cell that breaks off at "vs" or at a comma goes on in the next line', () => {
  const out = md([it_('Table 1. Use', 50, 650), ...row(630, [50, 'Use'], [180, 'Age'], [330, 'Sex']),
    ...row(614, [50, 'Video'], [180, '875/1307 (66.9%) vs.'], [330, '764/1122 (68.1%) vs']), ...row(602, [180, '325/454 (71.6%)'], [330, '428/624 (68.6%)']),
    ...row(590, [50, 'Podcast'], [180, '40/1303 (3.1%) vs.'], [330, '48/1119 (4.3%) vs']), ...row(578, [180, '40/455 (8.8%)'], [330, '32/624 (5.1%)'])]);
  expect(out).toContain('| Video | 875/1307 (66.9%) vs. 325/454 (71.6%) | 764/1122 (68.1%) vs 428/624 (68.6%) |\n| Podcast | 40/1303 (3.1%) vs. 40/455 (8.8%) | 48/1119 (4.3%) vs 32/624 (5.1%) |');
  const ranges = md([it_('Table 2. Odds', 50, 650), ...row(630, [50, 'Time'], [180, 'OR'], [300, '95% CI'], [400, 'p']),
    ...row(614, [50, 'Baseline'], [180, '0.77'], [300, '0.41,'], [400, '0.42']), ...row(602, [300, '1.45']),
    ...row(590, [50, 'Month 10'], [180, '1.03'], [300, '0.83,'], [400, '0.81']), ...row(578, [300, '1.28'])]);
  expect(ranges).toContain('| Baseline | 0.77 | 0.41, 1.45 | 0.42 |\n| Month 10 | 1.03 | 0.83, 1.28 | 0.81 |');
});

test('a table with its head ruled and no line at its foot is read to its end', () => {
  const names = ['Layout', 'Order', 'Speed', 'Recall', 'Safety', 'Comfort'];
  const rows = names.flatMap((n, i) => row(600 - i * 14, [50, n], [200, `${i} (0.${i})`], [340, `${30 + i} (13.${i})`]));
  const out = md([it_('Table 1. Satisfaction', 50, 650), ...row(630, [50, 'Item'], [200, 'Low'], [340, 'High']), ...row(618, [200, 'n (%)'], [340, 'n (%)']), ...rows],
    [640, 612].flatMap((y) => h(y, 48, 198, 338, 480)));
  for (const [i, n] of names.entries()) expect(out).toContain(`| ${n} | ${i} (0.${i}) | ${30 + i} (13.${i}) |`);
});
