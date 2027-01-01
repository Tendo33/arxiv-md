// 首页上出版社自己的话：日期放到最前面；版权、引用格式这些不插在引言中间
import { layoutPdfText } from '../../packages/pdf-parse-core/src/text/layout.js';

const line = (str, x, y, { size = 10, bold = false, w = 240 } = {}) => ({ str, x, y, w, size, bold, font: bold ? 'Bold' : 'Body' });
const prose = (name, n, x, from) => Array.from({ length: n }, (_, i) => line(`${name}${i} keeps going with words that`, x, from - i * 12));
const read = (...pages) => layoutPdfText(pages.map((items, i) => ({ width: 600, height: 800, number: i + 1, items }))).markdown.split('\n\n');
const small = { size: 7, w: 200 };
/** BMJ 的样子：左栏下面是一堆小字，右栏接着写引言 */
const first = (notes) => [line('INTRODUCTION', 50, 700, { bold: true, w: 90 }), ...prose('left', 12, 50, 684), ...notes.map((t, i) => line(t, 50, 480 - i * 20, small)), ...prose('right', 14, 310, 700)];
const second = [...prose('more', 20, 50, 700), line('REFERENCES', 50, 440, { bold: true, w: 80 }), line('1. Smith J. A paper. J Test. 2020;1:2.', 50, 424)];

test('引言里的引用格式、版权和它们旁边的小字挪到参考文献前面，引言接成一段', () => {
  const parts = read(first(['To cite: Smith J, et al. A paper. BMJ Open 2026;1:e1.', 'A line that sits between the two', '© Author(s) 2026. Published by BMJ Group.']), second);
  const at = (t) => parts.findIndex((p) => p.includes(t));
  expect(at('left11')).toBe(at('right0'));
  expect(parts.slice(at('## Article information')).map((p) => p.slice(0, 14))).toEqual(['## Article info', 'To cite: Smith', 'A line that si', '© Author(s) 20', '## REFERENCES', '[1] Smith J. A'].map((p) => p.slice(0, 14)));
});

test('小字里没有一句是出版社的话：不挪，也不多出一节', () => {
  const parts = read(first(['A small remark that the authors made']), second);
  expect(parts.join('\n')).not.toContain('Article information');
  expect(parts.join('\n')).toContain('small remark');
});

test('收稿、接收、发表日期合成一行放在最前面，按先后排', () => {
  const top = (...dates) => read(first([]), [...second.slice(0, 20), ...dates.map((t, i) => line(t, 50, 455 - i * 9, small)), ...second.slice(20).map((o) => ({ ...o, y: o.y - 40 }))])[0];
  expect(top('Received: 26 August 2025 / Accepted: 24 September 2025')).toBe('Received 26 August 2025 · Accepted 24 September 2025');
  expect(top('PUBLISHED 10 March 2026', 'RECEIVED 12 December 2025', 'ACCEPTED 18 February 2026')).toBe('Received 12 December 2025 · Accepted 18 February 2026 · Published 10 March 2026');
  expect(top('Received: 22 October 2025 / Received in final form: 13 January 2026 / Accepted:', '11 March 2026')).toBe('Received 22 October 2025 · Received in final form 13 January 2026 · Accepted 11 March 2026');
});

test('日期和审稿人写在一句里（JMIR）：那句留着，开头也有日期', () => {
  const parts = read(first([]), [...second, line('Edited by A Stone; submitted 20.Oct.2025; accepted 24.Dec.2025; published 23.Jan.2026', 50, 300, small)]);
  expect(parts[0]).toBe('Submitted 20.Oct.2025 · Accepted 24.Dec.2025 · Published 23.Jan.2026');
  expect(parts.join('\n')).toContain('Edited by A Stone; submitted 20.Oct.2025');
});

test('只有一个日期，或者日期写在句子里：不当成收稿日期', () => {
  expect(read(first(['Published 10 March 2026']), second)[0]).toBe('## INTRODUCTION');
  expect(read(first(['Forms were received 2 May 2024 and accepted 3 May 2024 by staff']), second)[0]).toBe('## INTRODUCTION');
});
