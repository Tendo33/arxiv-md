import { withoutTicks, wordsOnce } from '@pdf-core/text/ticks';

const at = (text, x, y, more = {}) => ({ text, shown: text, x0: x, x1: x + text.length * 4, y, size: 8, ...more });
const left = (segs) => withoutTicks(segs).map((s) => s.shown);

test('坐标轴上的刻度去掉，柱子上的数值留下', () => {
  const axis = ['0', '20', '40', '60', '80', '100'].map((t, i) => at(t, 50 - t.length * 4, 100 + i * 20));
  const bars = [at('93.5', 80, 193.5 + 4), at('71.9', 120, 175.9), at('88.3', 160, 192)];
  expect(left([...axis, ...bars, at('Accuracy', 20, 230)])).toEqual(['93.5', '71.9', '88.3', 'Accuracy']);
});

test('横轴：一截里的一串、隔开的几截、并排的两张图', () => {
  expect(left([at('0 2000 4000 6000 0 2000 4000 6000', 50, 90), at('Steps', 90, 80)])).toEqual(['Steps']);
  expect(left([...['0', '1', '2', '3', '0', '1', '2', '3'].map((t, i) => at(t, 50 + i * 30, 90)), at('iter.', 90, 80)])).toEqual(['iter.']);
  expect(left([at('−1.0 −0.5', 50, 90, { x1: 120 }), at('0.0 0.5', 155, 90, { x1: 217 }), at('1.0', 254, 90)])).toEqual([]);
});

test('对数轴：10 和自成一截的指数', () => {
  const axis = [1, 2, 3].flatMap((n) => [at('10', 50, 100 + n * 30), at(`−${n}`, 58.5, 104 + n * 30, { size: 5 })]);
  expect(left([...axis, at('train loss', 90, 150)])).toEqual(['train loss']);
  expect(left([1, 2, 3].map((n) => at('10', 50, 100 + n * 30, { shown: `10 <sup>${n}</sup>` })))).toEqual([]);
});

test('年份、人数、表格一样的数都留着', () => {
  const kept = [at('2021', 50, 90), at('2022', 80, 90), at('2023', 110, 90), at('(n = 24)', 50, 200), at('0.49', 50, 300), at('26.49', 50, 280), at('5.15', 50, 260)];
  expect(left(kept)).toEqual(kept.map((s) => s.shown));
});

test('一样的词写一次，人数不合并；没有词就不写', () => {
  expect(wordsOnce(['Steps', '20-layer', 'Steps', '20-layer', 'Excluded (n = 2)', 'Excluded (n = 2)', '5', '5'])).toEqual(['Steps', '20-layer', 'Excluded (n = 2)', 'Excluded (n = 2)', '5', '5']);
  expect(wordsOnce(['(a)', '(b)', '3.5'])).toEqual([]);
});
