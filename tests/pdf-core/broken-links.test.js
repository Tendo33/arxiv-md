import { layoutPdfText } from '@pdf-core/text/layout';

const at = (str, x, y, more = {}) => ({ str, x, y, w: str.length * 4.5, size: 10, bold: false, font: 'Text', ...more });
const read = (items) => layoutPdfText([{ width: 595, height: 842, number: 1, items: [at('The title of the paper', 60, 780, { size: 24 })], rules: [] }, { width: 595, height: 842, number: 2, items, rules: [] }]).markdown;
/** 一行接一行，每行是几个紧挨着的片段；片段开头的空格没有宽度 */
const lines = (...list) => list.flatMap((parts, i) => { let x = 60; return [parts].flat().map((p) => { const it = at(p, x, 700 - i * 12, { w: (p.trim() ? p.trimStart().length : 0.08) * 4.5 }); x += it.w; return it; }); });

test('一字一段、每段前面塞了空格的网址（BMC）是整条的，后面的话照样隔开', () => {
  const md = read(lines(['It is in the list at ', 'h', ' t', 't', ' ps', ':', ' /', '/', ' d', ' o', ' i', '.', ' o', 'r', 'g', ' /1', ' 0', ' .1', ' 1', ' 8', ' 6/', ' s1', ' 2', '-', ' 0', ' 2', ' 5', '.'], ['Accessed in May of this year.']));
  expect(md).toContain('https://doi.org/10.1186/s12-025. Accessed in May');
});

test('在行末折断的网址接回去', () => {
  for (const [a, b, whole] of [
    ['see https://doi.', 'org/10.1016/j.cell.2023.11.044.', 'https://doi.org/10.1016/j.cell.2023.11.044.'],
    ['see https://doi.org/10.1016/j.cell.2023.', '11.044.', 'https://doi.org/10.1016/j.cell.2023.11.044.'],
    ['see https://doi.org/10.1016/S1047-2797(01)', '00307-6.', 'https://doi.org/10.1016/S1047-2797(01)00307-6.'],
    ['see [doi: 10.', '3390/cancers15235648]', '10.3390/cancers15235648]'],
    ['see https://www.ethiopia.et/wp-', 'content/uploads/a.pdf.', 'https://www.ethiopia.et/wp-content/uploads/a.pdf.'],
    ['see https://creativecom-', 'mons.org/licenses/by/4.0/.', 'https://creativecommons.org/licenses/by/4.0/.'],
  ]) expect(read(lines(`The text goes on here, ${a}`, `${b} The text goes on.`))).toContain(whole);
});

test('网址已经完了：后面的话不粘上去', () => {
  for (const [a, b] of [
    ['https://www.who.int/data/list', 'and the rest of it is here.'],
    ['https://www.who.int/data/list', '(accessed on 15 June).'],
    ['https://doi.org/10.1002/crq.21410.', 'Alegria, M. wrote it.'],
    ['https://www.who.int/web2.pdf', '2015 was the year.'],
  ]) expect(read(lines(`The text goes on here, see ${a}`, b))).toContain(`${a} ${b}`);
});

test('文献里折行的网址，下半截像编号也不当成下一条', () => {
  const md = read([...lines('The text goes on and on here in this part.'), at('References', 60, 660, { bold: true, font: 'Text-Bold', size: 12 }), ...['1. Smith A. A paper about one thing. https://www.a.com/pii/S0168851', '022000549. Cited 2022.', '2. Jones B. A paper about another thing. 2020.'].map((s, i) => at(s, 60, 640 - i * 12))]);
  expect(md).toContain('https://www.a.com/pii/S0168851022000549.');
  expect(md).toMatch(/\n\[2\] Jones B/);
});
