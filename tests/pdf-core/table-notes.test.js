// 表格下面的注释：字母不自成一行，也不算表格的一行；作者名单不在中线断开
import { layoutPdfText } from '@pdf-core/text/layout';
import { splitNotes } from '../../packages/pdf-parse-core/src/text/tables.js';

const W = 0.45;
const at = (str, x, y, size = 8.5) => ({ str, x, y, w: str.length * size * W, size, bold: false, font: 'Body' });
const body = (y, n) => Array.from({ length: n }, (_, i) => ({ ...at(`Body text line ${i} that is long enough to count as the usual size of this page.`, 50, y - i * 12, 8.5), w: 430 }));
const md = (items, width = 600) => layoutPdfText([{ width, height: 800, number: 1, items, rules: [] }]).markdown;
const note = (letter, text, y, space = 0) => [{ ...at(letter, 50, y + 3.9, 7), w: 3 }, ...(space ? [{ ...at(' ', 53, y + 3.9, 7), w: space }] : []), at(text, 53 + space, y)];

test('a raised letter stays with its note, close by or behind a wide space', () => {
  for (const space of [0, 10]) {
    const out = md([...body(780, 12), ...note('f', 'BBS: Berg Balance Scale.', 560, space), ...note('g', 'PDQ: Parkinson Disease Questionnaire.', 547, space)]);
    expect(out.replace(/<\/sup> /g, '</sup>')).toContain('<sup>f</sup>BBS: Berg Balance Scale.');
    expect(out.replace(/<\/sup> /g, '</sup>')).toContain('<sup>g</sup>PDQ: Parkinson Disease Questionnaire.');
    expect(out).not.toMatch(/^[fg]$/m);
  }
});

test('a lowered piece after a raised letter stays in its line', () => {
  const out = md([...body(780, 12), { ...at('g', 50, 563.9, 7), w: 3 }, { ...at('A', 53, 560), w: 6 }, { ...at('1C', 59, 558.1, 7), w: 8 }, at(': glycated hemoglobin.', 67, 560)]);
  expect(out).toContain('<sup>g</sup>A1C: glycated hemoglobin.');
});

test('notes read as the last rows go below the table', () => {
  const head = ['Study', 'Effect'];
  const data = [['Qin 2023', '0.84'], ['Total', '']];
  expect(splitNotes([head, ...data])).toEqual({ rows: [head, ...data], notes: [] });
  const notes = ['<sup>a</sup>CTS: carpal tunnel syndrome.', 'FGDs, focus group discussions; IDIs, in-depth interviews.', '*p < 0.05', 'https://doi.org/10.1371/journal.pone.0341143.t002'];
  expect(splitNotes([head, ...data, ...notes.map((n) => [n, ''])])).toEqual({ rows: [head, ...data], notes });
  expect(splitNotes([head, ['Group heading', ''], ['Qin 2023', '0.84']]).notes).toEqual([]);
  expect(splitNotes([['Only one column'], ['*p < 0.05'], ['*p < 0.01']]).notes).toEqual([]);
});
