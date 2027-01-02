import { layoutPdfText } from '@pdf-core/text/layout';
import { withoutHiddenCopies } from '@pdf-core/text/hidden-copy';

const at = (str, x, y, more = {}) => ({ str, x, y, w: str.length * 4.5, size: 10, bold: false, font: 'Text', ...more });
const page = (items, number = 1) => ({ width: 595, height: 842, number, items, rules: [] });
const filler = (n, y, x = 50) => Array.from({ length: n }, (_, i) => at(`Filler line ${i} keeps the usual size of this column here`, x, y - i * 12));
const first = page([at('The title of the paper', 60, 780, { size: 24 }), ...filler(20, 700)]);
const small = { size: 7, font: 'Caption' };

test('「FIGURE 1」单独一行、字号更小（Frontiers）：和下面的图注是一条；隔得远的不接', () => {
  const read = (y) => layoutPdfText([first, page([...filler(8, 700), at('FIGURE 1', 62, 438, { size: 5.5, font: 'Bold' }), at('Impact of age for omission (A) and timing (B).', 62, y, small), at('Age in years.', 62, y - 9, small), ...filler(8, 380)], 2)]).markdown;
  expect(read(428)).toContain('> **FIGURE 1** (PDF p. 2) Impact of age for omission (A) and timing (B). Age in years.\n');
  expect(read(405)).toContain('> **FIGURE 1** (PDF p. 2)\n');
});

test('图注在左栏底下，右栏顶上接着正文：不吞进图注，没说完的那句接回去', () => {
  const column = (n, y, x, last) => [...Array.from({ length: n }, (_, i) => at(`Body line ${i} of a column that goes on and on`, x, y - i * 12, { w: 240 })), ...(last ? [at(last, x, y - n * 12, { w: 240 })] : [])];
  const cap = { size: 9, font: 'Caption' };
  const md = layoutPdfText([first, page([...column(40, 740, 41, 'the symptoms of this disorder were first'), at('Figure 2 Study cohort selection among primary care', 41, 110, { ...cap, w: 225 }), at('patients screened.', 41, 99, { ...cap, w: 80 }), at('proposed by the group that we have named above, and', 306, 740, { w: 240 }), ...column(50, 728, 306)], 2)]).markdown;
  expect(md).toMatch(/> \*\*Figure 2\*\* \(PDF p\. \d\) Study cohort selection among primary care patients screened\.$/m);
  expect(md).toContain('were first proposed by the group');
});

describe('从 Word 稿裁出来的图带着看不见的正文（MDPI）', () => {
  const word = { size: 9, font: 'ABCDEF+PalatinoLinotype' };
  const say = ['Data regarding inhalers prescribed during the period were collected', 'from the records of the hospital, and the clinical information was', 'provided by the primary care program of the whole region.'];
  const others = Array.from({ length: 4 }, (_, i) => page(filler(20, 700), i + 3));
  const tail = 'Results are given below.';
  const real = [at('2.3. Data Collected', 60, 424), ...say.map((t, i) => at(t, 60, 400 - i * 13)), at(tail, 200, 361)];
  const hidden = [at('2.3. Data Collected', 90, 421, word), ...say.map((t, i) => at(t, 90, 403 - i * 12, word)), at('below.', 90, 367, word), at('J. Clin. Med. 2025, 14, x FOR PEER REVIEW', 90, 800, word)];
  const label = at('Excluded (n = 12)', 200, 600, word);

  test('去掉看不见的那一份，图里的字和正文都还在', () => {
    const { items } = withoutHiddenCopies([first, page([label, ...hidden, ...real], 2), ...others])[1];
    expect(items).toEqual([label, ...real]);
  });

  test('没有叠在一起的不动：附录里用别的字体又引了一遍', () => {
    const pages = [first, page(real, 2), page(say.map((t, i) => at(t, 60, 300 - i * 12, word)), 3), ...others];
    expect(withoutHiddenCopies(pages).map((p) => p.items)).toEqual(pages.map((p) => p.items));
  });

  test('叠在一起、但说的不是同一段话的不动', () => {
    const pages = [first, page([...real, at('A watermark that says something else entirely here', 70, 399, word)], 2), ...others];
    expect(withoutHiddenCopies(pages)[1].items).toHaveLength(6);
  });
});
