// 每格都是折了行的长句、没有框线的表：行与行之间只有更宽一点的空白
import { layoutPdfText } from '../../packages/pdf-parse-core/src/text/layout.js';

const word = (str, x, y, size = 8) => ({ str, x, y, w: str.length * size * 0.45, size, bold: false, font: 'Body' });
const COLS = [50, 150, 330];
/** rows：每格是几行字；行内隔 10，行与行之间再多空 gap */
function table(rows, { gap = 6, cols = COLS } = {}) {
  const items = [{ ...word('Table 1. Interventions and results of the included studies.', 50, 700, 9), bold: true, font: 'Bold' }];
  let y = 680;
  for (const row of rows) {
    row.forEach((lines, k) => lines.forEach((t, i) => items.push(word(t, cols[k], y - i * 10))));
    y -= Math.max(...row.map((l) => l.length)) * 10 + gap;
  }
  const after = Array.from({ length: 12 }, (_, i) => ({ ...word(`Line ${i} of the running text that follows the table on this page goes from the left to the right edge`, 50, y - 40 - i * 12, 10), w: 500 }));
  return layoutPdfText([{ width: 600, height: 800, number: 1, items: [...items, ...after] }]).markdown.split('\n').filter((l) => /^\|/.test(l) && !/^\| ---/.test(l)).map((l) => l.slice(2, -2).split(' | '));
}
const HEAD = [['Authors, year'], ['Intervention, content'], ['Results of interest']];
const A = [['Qin et al,', '2023 [12]'], ['Smartphone pictures of', 'the foot and personal', 'advice from a nurse'], ['The scores were higher', 'than in the other group']];
const B = [['Marques et al,', '2023 [10]'], ['Standard consultations', 'with an application'], ['No difference was found', 'between the two groups', 'after twelve weeks']];
const C = [['Firdaus et al,', '2022 [9]'], ['A mobile program for', 'people with diabetes'], ['Behaviour improved in', 'the group that used it']];
const flat = (row) => row.map((lines) => lines.join(' '));

test('一行表折成几行字：合成一行，每格的话接完整', () => {
  expect(table([HEAD, A, B, C])).toEqual([HEAD, A, B, C].map(flat));
});

test('挨着写、每一格都另起一句的，是新的一行', () => {
  const tight = table([HEAD, A, [['Zhang, 2022'], ['Calls by telephone'], ['Scores went up']], B, C], { gap: 6 });
  expect(tight[2]).toEqual(['Zhang, 2022', 'Calls by telephone', 'Scores went up']);
});

test('圆点不单独成一列', () => {
  const cols = [50, 200, 212];
  const rows = [[['Domain'], ['Questions to ask'], []], [['Technology'], ['•'], ['Have patients been', 'consulted about it?']], [['Adopters'], ['•'], ['Have staff been part', 'of the development?']], [['Organizations'], ['•'], ['Has training for the', 'wards been planned?']]];
  const got = table(rows, { cols });
  expect(got.slice(1)).toEqual([['Technology', '• Have patients been consulted about it?'], ['Adopters', '• Have staff been part of the development?'], ['Organizations', '• Has training for the wards been planned?']]);
});

test('一组一组隔开的数表：还是一行字一行', () => {
  const block = (name, n) => [[name, 'Male', 'Female'], ['', `${n} (12.5)`, `${n + 7} (14.1)`], ['', `${n + 1} (50.2)`, `${n + 9} (49.3)`]];
  const got = table([HEAD, block('Age', 21), block('Weight', 64), block('Height', 158)]);
  expect(got.length).toBeGreaterThanOrEqual(10);
});
