import { layoutPdfText } from '@pdf-core/text/layout';
import { BOLD_FONT } from '@pdf-core/text/extract';

const at = (str, x, y, more = {}) => ({ str, x, y, w: str.length * 4.5, size: 9, bold: false, font: 'Text-Cn', ...more });
const B = { bold: true, font: 'Text-BdCn' };
const body = (n, x, y, word) => Array.from({ length: n }, (_, i) => at(`${word} line ${i} keeps going on here`, x, y - i * 11));

test('期刊的粗体字名也认得；普通字、数学字体不算', () => {
  for (const f of ['HelveticaNeueLTStd-BdCn', 'HelveticaNeueLTStd-BdCnO', 'MuseoSans-700', 'AdvOT5d4a5f24.B', 'AdvOT45bf69de.BI', 'Times-Bold']) expect([f, BOLD_FONT.test(f)]).toEqual([f, true]);
  for (const f of ['HelveticaNeueLTStd-Cn', 'MuseoSans-300', 'AdvOT7d6df7ab.I', 'SFRM0700', 'MSBM10', 'NimbusRomNo9L-Regu']) expect([f, BOLD_FONT.test(f)]).toEqual([f, false]);
});

const page = (items, more = {}) => layoutPdfText([{ width: 595, height: 842, number: 1, items, rules: [], ...more }]).markdown;
const wide = (str, y, more) => at(str, 60, y, { w: 470, ...more });

test('摘要里的小标题各自成段，不混在一整段里', () => {
  const md = page([
    at('Background:', 60, 600, { ...B, w: 50 }), at('The liver makes the factors that stop a bleed in most people.', 113, 600, { w: 400 }),
    at('Methods:', 60, 589, { ...B, w: 40 }), at('We asked forty people about the bleeds they had in the last year and then', 103, 589, { w: 420 }),
    wide('we counted them twice, with two people who did not know each other at all.', 578),
    at('Results:', 60, 567, { font: 'AdvTT2c8ce45a', w: 40 }), at('There were fewer bleeds than we had thought at first, in every group.', 103, 567, { w: 420 }),
  ]);
  expect(md.split('\n\n').map((p) => p.slice(0, 18))).toEqual(['**Background:** The', '**Methods:** We ask', '**Results:** There '].map((p) => p.slice(0, 18)));
});

test('一句话中间的粗体词刚好在行首：不另起一段', () => {
  const md = page([wide('We compared the two groups and found that all of the', 600), at('Results', 60, 589, { ...B, w: 35 }), at('of the first group were better than those of the second.', 98, 589, { w: 400 })]);
  expect(md.split('\n\n')).toHaveLength(1);
});

test('首页一条边栏加两栏（BMJ Open）：摘要读完再读右栏，方框放到引言前面', () => {
  const items = [
    ...Array.from({ length: 12 }, (_, i) => at(`side note ${i}`, 40, 520 - i * 10, { size: 8, w: 60 })),
    at('ABSTRACT', 147, 521, { ...B, size: 10, w: 42 }),
    at('Objective', 147, 510, { ...B, w: 33 }), at('To see how the left', 184, 510, { w: 150 }), ...body(6, 147, 499, 'left').map((it) => ({ ...it, w: 190 })), at('left is done.', 147, 433, { w: 60 }),
    at('INTRODUCTION', 147, 410, { ...B, size: 10, w: 70 }), ...body(8, 147, 399, 'intro').map((it) => ({ ...it, w: 190 })),
    at('STRENGTHS AND LIMITATIONS OF THIS STUDY', 365, 520, { ...B, size: 10, w: 180 }),
    at('⇒', 365, 507, { size: 8, w: 7, font: 'Symbol' }), at('The box has a first point.', 377, 507, { w: 150 }),
    at('⇒', 365, 496, { size: 8, w: 7, font: 'Symbol' }), at('The box has a second point.', 377, 496, { w: 150 }),
    ...body(12, 358, 460, 'right').map((it) => ({ ...it, w: 190 })),
  ];
  const md = page(items);
  const order = ['ABSTRACT', '**Objective** To see how the left left line 0', 'left is done.', 'STRENGTHS', '- The box has a first point.', '- The box has a second point.', 'INTRODUCTION', 'intro line 7', 'right line 0', 'side note'].map((t) => md.indexOf(t));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(Math.min(...order)).toBeGreaterThanOrEqual(0);
});
