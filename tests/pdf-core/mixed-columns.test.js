// 一页里有通栏也有两栏：先读完左栏再读右栏，不把两边的行交错着读
import { layoutPdfText } from '../../packages/pdf-parse-core/src/text/layout.js';

const item = (str, x, y, w, size = 10) => ({ str, x, y, w, size, bold: false, font: 'Body' });
const wide = (n, from) => Array.from({ length: n }, (_, i) => item(`Wide line ${i} of the abstract runs over the whole width of this page,`, 50, from - i * 12, 500));
/** 一栏正文：每行从一串话里切出来，接得上才读得通 */
const column = (name, n, x, from) => Array.from({ length: n }, (_, i) => item(`${name}${i} keeps going with words that`, x, from - i * 12, 240));
const order = (items, name) => [...layoutPdfText([{ width: 600, height: 800, number: 1, items }]).markdown.matchAll(new RegExp(`(?:${name})\\d+`, 'g'))].map((m) => m[0]);
const run = (name, n) => Array.from({ length: n }, (_, i) => `${name}${i}`);

test('通栏的摘要下面是两栏正文：左栏读完再读右栏', () => {
  expect(order([...wide(20, 700), ...column('left', 8, 50, 440), ...column('right', 8, 310, 440)], 'left|right')).toEqual([...run('left', 8), ...run('right', 8)]);
});

test('两栏只剩两行也算；两边的行高低错开一点也算', () => {
  expect(order([...wide(20, 700), ...column('left', 2, 50, 440), ...column('right', 2, 310, 436)], 'left|right')).toEqual([...run('left', 2), ...run('right', 2)]);
});

test('宽的一行把两段两栏隔开：上面一段读完，再读下面一段', () => {
  const items = [...column('a', 3, 50, 700), ...column('b', 3, 310, 700), ...wide(20, 640), ...column('c', 3, 50, 380), ...column('d', 3, 310, 380)];
  expect(order(items, 'a|b|c|d')).toEqual([...run('a', 3), ...run('b', 3), ...run('c', 3), ...run('d', 3)]);
});

test('通栏页面上左右各一个短词（作者、图例）：还是一行一行读', () => {
  const short = Array.from({ length: 4 }, (_, i) => [item(`name${i * 2}`, 50, 440 - i * 12, 60), item(`name${i * 2 + 1}`, 320, 440 - i * 12, 60)]).flat();
  expect(order([...wide(20, 700), ...short], 'name')).toEqual(run('name', 8));
});

test('边栏的字离正文很近，正文又比左边线缩进一点（PLOS 第 2 页）：不连成一行', () => {
  const side = Array.from({ length: 10 }, (_, i) => item(`side${i} of the data`, 36, 588 - i * 12, 155, 8));
  const edge = Array.from({ length: 14 }, (_, i) => item(`Main line ${i} fills the column of this page with words,`, 198, 760 - i * 12, 360));
  const main = Array.from({ length: 10 }, (_, i) => item(`main${i} goes on with the words of the text that`, 204, 588 - i * 12, 354));
  expect(order([...edge, ...side, ...main], 'main|side')).toEqual([...run('main', 10), ...run('side', 10)]);
});

describe('最后一页只有几行（Springer）：看得出整篇是两栏的，就先左后右', () => {
  const pages = (body, last) => layoutPdfText([...body, last].map((items, i) => ({ width: 600, height: 800, number: i + 1, items }))).markdown;
  const full = (n) => [...column(`p${n}left`, 30, 50, 700), ...column(`p${n}right`, 30, 310, 700)];
  const last = [...column('left', 3, 50, 700), ...column('right', 3, 310, 695)];
  const seen = (md) => [...md.matchAll(/(?<!\w)(?:left|right)\d+/g)].map((m) => m[0]);

  test('两栏的论文：左边几行读完再读右边，行短也一样', () => {
    expect(seen(pages([full(1), full(2), full(3)], last.map((it) => ({ ...it, w: 90 }))))).toEqual([...run('left', 3), ...run('right', 3)]);
  });

  test('左边线和前几页对不上（并排的图例、作者）：照旧一行一行读', () => {
    const off = last.map((it) => ({ ...it, x: it.x + 25, w: 90 }));
    expect(seen(pages([full(1), full(2), full(3)], off))).toEqual(['left0', 'right0', 'left1', 'right1', 'left2', 'right2']);
  });

  test('单栏的论文：不受影响', () => {
    const one = (n) => Array.from({ length: 30 }, (_, i) => item(`Page ${n} line ${i} runs over the whole width of this page and`, 50, 700 - i * 12, 500));
    const short = last.map((it) => ({ ...it, w: 90 }));
    expect(seen(pages([one(1), one(2), one(3)], short))).toEqual(['left0', 'right0', 'left1', 'right1', 'left2', 'right2']);
  });
});
