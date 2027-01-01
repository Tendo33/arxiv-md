// 跨页的表格接成一张；附录里的表格排在参考文献后面也不能丢
import { layoutPdfText } from '@pdf-core/text/layout';

const at = (str, x, y, size = 9, font = 'Body') => ({ str, x, y, w: str.length * size * 0.45, size, bold: font !== 'Body', font });
const body = (from, n = 8) => Array.from({ length: n }, (_, i) => ({ ...at(`Body text line ${i} that is long enough to count as the usual size of this page.`, 50, from - i * 12, 10), w: 430 }));
const h = (y, x0 = 48, x1 = 480) => ({ x0, x1, y0: y, y1: y });
const row = (y, ...cells) => cells.map((c, i) => at(c, 50 + i * 150, y));
const running = (n) => [at(`A Journal of Things 2026 p. ${n}`, 200, 20, 7), at(String(n), 560, 20, 7)];
const page = (n, items, rules = []) => ({ width: 600, height: 800, items: [...items, ...running(n)], rules });
const read = (...pages) => layoutPdfText([...pages, page(8, body(700)), page(9, body(700))]).markdown;
const first = page(1, [...body(780, 50), at('Table 1. Studies', 50, 140), ...row(120, 'Author', 'Year', 'Size'), ...row(100, 'Ada', '2019', '12'), ...row(80, 'Bo', '2020', '34')], [h(132), h(112), h(70)]);
const head = row(750, 'Author', 'Year', 'Size');
const rest = [...row(730, 'Cy', '2021', '56'), ...row(710, 'Di', '2022', '78')];
const rules = [h(762), h(742), h(700)];

test('下一页接着写的行接在同一张表里，又印一遍的表头不重复', () => {
  const out = read(first, page(2, [...head, ...rest, ...body(660)], rules));
  expect(out).toContain('| Author | Year | Size |\n| --- | --- | --- |\n| Ada | 2019 | 12 |\n| Bo | 2020 | 34 |\n| Cy | 2021 | 56 |\n| Di | 2022 | 78 |');
  expect(out.match(/\| Author/g)).toHaveLength(1);
});

test('又印一遍的表头这一页折成了两行，也不重复', () => {
  const one = page(1, [...body(780, 50), at('Table 1. Studies', 50, 140), ...row(120, 'Author', 'Size (n)', 'Year'), ...row(100, 'Ada', '12', '2019'), ...row(80, 'Bo', '34', '2020')], [h(132), h(112), h(70)]);
  const two = page(2, [...row(755, 'Author', 'Size', 'Year'), at('(n)', 200, 745), ...row(725, 'Cy', '56', '2021'), ...row(705, 'Di', '78', '2022'), ...body(660)], [h(766), h(738), h(695)]);
  expect(read(one, two)).toContain('| Bo | 34 | 2020 |\n| Cy | 56 | 2021 |\n| Di | 78 | 2022 |');
});

test('下一页没有再印表头也接得上', () => {
  expect(read(first, page(2, [...row(750, 'Cy', '2021', '56'), ...row(730, 'Di', '2022', '78'), ...row(710, 'Ed', '2023', '90'), ...body(660)], [h(762), h(742), h(700)]))).toContain('| Bo | 2020 | 34 |\n| Cy | 2021 | 56 |\n| Di | 2022 | 78 |\n| Ed | 2023 | 90 |');
});

test('下一页的表有自己的表注（写在表格左边界外面也算）：是另一张', () => {
  const out = read(first, page(2, [at('Table 1. Cont.', 20, 775), ...head, ...rest, ...body(660)], rules));
  expect(out).toContain('| Bo | 2020 | 34 |\n\n');
  expect(out).toMatch(/> \*\*Table 1\*\* \(PDF p\. 2\) Cont\./);
});

test('表格下面还有字、列数不一样、下一页是正文：都不接', () => {
  const ended = page(1, [...body(780, 45), at('Table 1. Studies', 50, 200), ...row(180, 'Author', 'Year', 'Size'), ...row(160, 'Ada', '2019', '12'), ...row(140, 'Bo', '2020', '34'), ...body(110, 2)], [h(192), h(172), h(130)]);
  const after = page(2, [...head, ...rest, ...body(660)], rules);
  const four = page(2, [...[750, 730, 710].flatMap((y) => ['a', '1', '2', '3'].map((c, i) => at(c, 50 + i * 120, y))), ...body(660)], rules);
  for (const out of [read(ended, after), read(first, four), read(first, page(2, body(760)))]) expect(out).not.toMatch(/\| Bo \| 2020 \| 34 \|\n\|/);
});

describe('参考文献后面', () => {
  const refs = [at('References', 50, 760, 12, 'Body-Bold'), at('1. Ada A. First paper. J Things. 2001;1:1.', 50, 740), at('2. Bo B. Second paper with a long title that', 50, 728), at('goes on to a second line. J Things. 2002;2:2.', 50, 716)];
  const table = [at('TABLE A1 | Estimates by group, with standard errors', 50, 760), at('in brackets.', 50, 749), ...row(725, 'Term', 'Estimate', 'SE'), ...row(705, 'Coral', '0.12', '0.03'), ...row(685, 'Sand', '0.45', '0.06')];
  const lines = [h(738), h(717), h(675)];

  test('附录的表格和表注都在，不粘在最后一条文献上', () => {
    const out = read(page(1, body(780, 30)), page(2, refs), page(3, [...table, at('Note: values are on the log scale.', 50, 664)], lines));
    expect(out).toContain('[2] Bo B. Second paper with a long title that goes on to a second line. J Things. 2002;2:2.\n');
    expect(out).toContain('> **TABLE A1** (PDF p. 3) Estimates by group, with standard errors in brackets.\n\n| Term | Estimate | SE |\n| --- | --- | --- |\n| Coral | 0.12 | 0.03 |\n| Sand | 0.45 | 0.06 |');
    expect(out).toContain('\n\nNote: values are on the log scale.');
  });
});
