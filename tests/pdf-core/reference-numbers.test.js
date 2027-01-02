import { startsLikeRef } from '@pdf-core/text/references';
import { layoutPdfText } from '@pdf-core/text/layout';

const at = (str, x, y, more = {}) => ({ str, x, y, w: str.length * 4, size: 8, bold: false, font: 'Text', ...more });
const body = (x, y, n) => Array.from({ length: n }, (_, i) => at(`The text goes on and on here in line ${i} of the part.`, x, y - i * 12, { size: 10, w: 240 }));
const page = (items, number) => ({ width: 595, height: 842, number, items, rules: [] });
const read = (...pages) => layoutPdfText([page([at('The title of the paper', 60, 780, { size: 24 }), ...body(60, 700, 30)], 1), ...pages.map((p, i) => page(p, i + 2))]).markdown;
const head = (x, y) => at('References', x, y, { size: 12, bold: true, font: 'Text-Bold' });
/** [离上一行多远, 字, 缩进] */
const list = (x, top, lines) => { let y = top; return lines.map(([gap, str, inset = 0]) => { y -= gap; return at(str, x + inset, y); }); };
const refs = (md) => md.split('## References')[1].trim().split(/\n+/);

test('「1.」「[1]」和没有点的「1」（BMJ）都写成 [1]，和正文里的引用对得上', () => {
  for (const mark of [(n) => `${n}.`, (n) => `[${n}]`, (n) => `${n}`]) {
    const md = read([head(60, 700), ...list(60, 690, [[10, `${mark(1)} Li E. A paper about one thing that had`], [10, '12 patients in all. J Things 2017.', 10], [10, `${mark(2)} Wu A. A second paper. J Things`], [10, '2019.', 10], [10, `${mark(3)} Bo C. A third paper. J Things 2020.`]])]);
    expect(refs(md)).toEqual(['[1] Li E. A paper about one thing that had 12 patients in all. J Things 2017.', '[2] Wu A. A second paper. J Things 2019.', '[3] Bo C. A third paper. J Things 2020.']);
  }
});

test('编号自己占一小块、和字隔得开（PLOS 第二页起）：还是那一条的编号', () => {
  const md = read([head(200, 700), ...[1, 2, 3, 4].flatMap((n) => [at(`${n}.`, 198, 700 - n * 24, { w: 10 }), at(`Li E. Paper number ${n} of the list.`, 218, 700 - n * 24), at(`J Things 2017. PMID: 1815847${n}`, 218, 690 - n * 24)])]);
  expect(refs(md)).toHaveLength(4);
  expect(refs(md)[2]).toBe('[3] Li E. Paper number 3 of the list. J Things 2017. PMID: 18158473');
});

test('按姓名排、没有缩进（Wiley）：条与条之间空得大一点，一条一条分开；换栏也分得开', () => {
  const one = (name, n) => [[14, `${name}, A., and B. Roe. 2010. “The Title of Paper`], [10, `Number ${n} in the List.” Journal of Things`], [10, `33, no. ${n}: 180–187.`]];
  const md = read([head(45, 700), ...list(45, 695, [...one('Basu', 1), ...one('Chen', 2), ...one('Deng', 3)]), ...list(310, 790, [...one('Evans', 4), ...one('Foley', 5), ...one('Grant', 6)])]);
  expect(refs(md).map((l) => l.slice(0, 7))).toEqual(['- Basu,', '- Chen,', '- Deng,', '- Evans', '- Foley', '- Grant']);
});

test('页码折行，后半截碰巧像编号（「29:667–」换行「85. doi: …」）：还是上一条', () => {
  const md = read([head(60, 700), ...list(60, 690, [[10, '1. Li E. First paper. Trends Things. (2021) 29:667–'], [10, '85. doi: 10.1016/j.x.2021.01.003', 10], [10, '2. Wu A. Second paper. Cells 2021, 10,'], [10, '3. [CrossRef]', 10], [10, '3. Bo C. Third paper. J Things. 2015;47(4):1122–'], [10, '35. https://doi.org/10.3758/x.5', 10], [10, '4. Du D. Last paper. Int J Things. 2019;44:451–'], [10, '62. https://doi.org/10.1007/x.7', 10]])]);
  expect(refs(md)).toEqual([
    '[1] Li E. First paper. Trends Things. (2021) 29:667–85. https://doi.org/10.1016/j.x.2021.01.003',
    '[2] Wu A. Second paper. Cells 2021, 10, 3. [CrossRef]',
    '[3] Bo C. Third paper. J Things. 2015;47(4):1122–35. https://doi.org/10.3758/x.5',
    '[4] Du D. Last paper. Int J Things. 2019;44:451–62. https://doi.org/10.1007/x.7',
  ]);
});

test('少认出一条、附录里从 1 重新编号：后面的条目都还在', () => {
  const some = (numbers) => numbers.flatMap((n) => [[10, `${n}. Li E. Paper ${n} of the list. J Things 2017.`]]);
  const md = read([head(60, 700), ...list(60, 690, some([1, 2, 4, 5, 6, 1, 2, 3, 4, 5, 6, 7, 8]))]);
  expect(refs(md).map((l) => l.slice(0, 3))).toEqual([1, 2, 4, 5, 6, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => `[${n}]`));
});

test('按姓名排的文献：姓前面带 van、de 的，机构署名的，也是新的一条', () => {
  const before = 'Learn. Med. 32, 271–281. doi: 10.1080/10401334.2020.1723593';
  for (const text of ['van den Broek, S., Querido, S. (2020). Social identification', 'Van der Auwera, G. A., and B. D. O’Connor. 2020. Genomics', 'Bundesministerium (2020). Verordnung zur Abweichung']) expect(startsLikeRef(before, text)).toBe(true);
  for (const text of ['van de weg naar huis', 'Medicine (2020) and the rest', 'de la Cruz and others']) expect(startsLikeRef(before, text)).toBe(false);
});

test('MDPI 的免责声明不算最后一条文献', () => {
  const md = read([head(60, 700), ...list(60, 690, [[12, '1. Li, E. The first of the papers. J. Test. 2024, 1, 2–9.'], [12, '2. Wang, F. The second of the papers. J. Test. 2023, 4, 5–6.'], [12, 'Disclaimer/Publisher’s Note: The statements are those of the authors.']])]);
  expect(refs(md).slice(-2)).toEqual(['[2] Wang, F. The second of the papers. J. Test. 2023, 4, 5–6.', 'Disclaimer/Publisher’s Note: The statements are those of the authors.']);
});
