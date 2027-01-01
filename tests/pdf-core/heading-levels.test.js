import { layoutPdfText } from '@pdf-core/text/layout';

const at = (str, x, y, more = {}) => ({ str, x, y, w: str.length * 4.5, size: 10, bold: false, font: 'Text', ...more });
const B = { bold: true, font: 'Text-Bold' };
/** 一栏排下来：['h', 字, 样式] 是标题，数字是几行正文 */
function column(list, { x = 60, w = 470, top = 700 } = {}) {
  let y = top;
  const items = [];
  for (const one of list) {
    if (typeof one === 'number') { for (let i = 0; i < one; i += 1) { items.push(at(`The text goes on and on here in line ${i} of the part.`, x, y, { w })); y -= 12; } } else { y -= 14; items.push(at(one[0], x, y, { ...B, ...one[1] })); y -= 16; }
  }
  return items;
}
const sheet = (items, number) => ({ width: 595, height: 842, number, items, rules: [] });
const read = (items) => layoutPdfText([sheet([at('The title of the paper', 60, 780, { size: 24 })], 1), sheet(items, 2)]).markdown;
const heads = (md) => md.split('\n').filter((l) => l.startsWith('#'));

test('和「INTRODUCTION」一个样的都是一级，不认识的名字也算（BMJ）', () => {
  const md = read(column([['INTRODUCTION'], 3, ['COHORT DESCRIPTION'], 3, ['Setting of the study'], 3, ['Sample size'], 3, ['METHODS'], 3, ['Patient involvement'], 3, ['DISCUSSION'], 3]));
  expect(heads(md)).toEqual(['## INTRODUCTION', '## COHORT DESCRIPTION', '### Setting of the study', '### Sample size', '## METHODS', '### Patient involvement', '## DISCUSSION']);
});

test('小节也叫 Background、Conclusions 时，跟着自己那一级（JMIR）', () => {
  const big = { size: 15, font: 'Head', bold: false }; const mid = { size: 13 };
  const md = read(column([['Introduction', big], 3, ['Background', mid], 3, ['Objectives', mid], 3, ['Methods', big], 3, ['Study Design', mid], 3, ['Discussion', big], 3, ['Conclusions', mid], 3]));
  expect(heads(md)).toEqual(['## Introduction', '### Background', '### Objectives', '## Methods', '### Study Design', '## Discussion', '### Conclusions']);
});

test('大标题下面紧跟着另一种字体的小节标题：是两条（PLOS）', () => {
  const md = read([...column([['Introduction', { size: 12, font: 'Head-Bold' }], 3]), at('Materials and methods', 60, 600, { ...B, size: 12, font: 'Head-Bold' }), at('Sample preparation', 60, 584, { ...B, size: 12 }), ...column([4], { top: 566 })]);
  expect(heads(md).slice(-2).map((h) => h.replace(/^#+ /, ''))).toEqual(['Materials and methods', 'Sample preparation']);
});

test('左栏正文旁边正好是右栏的大标题：不插进左栏的句子里', () => {
  const left = column([14], { x: 42, w: 248 });
  const right = [...column([5], { x: 304, w: 248 }), at('Methods', 304, 700 - 6 * 12, { size: 15, font: 'Head' }), ...column([6], { x: 304, w: 248, top: 700 - 8 * 12 })];
  const md = read([...left, ...right]);
  expect(heads(md)).toEqual(['## Methods']);
  expect(md).not.toMatch(/\. Methods The/);
});

test('文献、致谢的字再小也是一级，「只留正文」要靠它们', () => {
  const small = { size: 9, font: 'Small-Bold' };
  const md = read(column([['INTRODUCTION'], 3, ['Aim of the study'], 3, ['METHODS'], 3, ['DISCUSSION'], 3, ['Limits of it', small], 3, ['Ways ahead', small], 3, ['Acknowledgements', small], 3, ['References', small], 3]));
  expect(heads(md).slice(-2)).toEqual(['## Acknowledgements', '## References']);
});
