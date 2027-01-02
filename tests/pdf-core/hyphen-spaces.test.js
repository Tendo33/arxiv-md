import { layoutPdfText } from '@pdf-core/text/layout';

const at = (str, x, y, more = {}) => ({ str, x, y, w: str.length * 4.5, size: 10, bold: false, font: 'Text', ...more });
const read = (items) => layoutPdfText([{ width: 595, height: 842, number: 1, items: [at('The title of the paper', 60, 780, { size: 24 })], rules: [] }, { width: 595, height: 842, number: 2, items, rules: [] }]).markdown;
/** 一行接一行，每行是几个紧挨着的片段 */
const lines = (...list) => list.flatMap((parts, i) => { let x = 60; return [parts].flat().map((p) => { const it = typeof p === 'string' ? at(p, x, 700 - i * 12) : at(p[0], x, 700 - i * 12, { w: p[1] }); x += it.w; return it; }); });

test('连字符后面另起一个片段、开头带空格（BMJ Open），或者夹一个窄空片段（PLOS）：不留空格', () => {
  const md = read(lines(['We ran a model-', ' based study of the cost-', ' effectiveness of care'], ['and measured LDL-', [' ', 0.35], 'C in all of the people who came in.']));
  expect(md).toContain('a model-based study of the cost-effectiveness of care and measured LDL-C in all');
});

test('两个前半共用一个后半：真空格留着，换行处也留着', () => {
  const md = read(lines(['Scores were taken pre-', ' and post-', ' treatment in countries with low-'], 'and middle-income, by an intention-', 'to-treat analysis of everyone in it.'));
  expect(md).toContain('pre- and post-treatment in countries with low- and middle-income');
  expect(md).toContain('intention-to-treat');
});

test('换行处的连字符：单词本来就有的留着，排版断开的去掉', () => {
  const md = read(lines('This was a peer-', 'reviewed and exercise-', 'induced change in HIV-', 'positive people with high-', 'density housing, a self-', 'esteem scale, and the treat-', 'ment was long-', 'itudinal and incorpo-', 'rated dose–', 'response curves with α‐', 'synuclein, and it was cor-', 'related with age.'));
  for (const w of ['peer-reviewed', 'exercise-induced', 'HIV-positive', 'high-density', 'self-esteem', 'treatment', 'longitudinal', 'incorporated', 'dose–response', 'α‐synuclein', 'correlated']) expect(md).toContain(w);
});

test('用另一种连字符（‐）断开的词也接得上（Wiley）', () => {
  expect(read(lines('The labora‐', 'tory was open‐', 'ended and open to all. The laboratory is big.', 'Each question was open and ended late.'))).toContain('The laboratory was open‐ended');
});

test('从不在行尾断词的论文：行尾的连字符都是词自己的；会断词的论文照旧', () => {
  const kept = ['An ophthalmologist-', 'certified plan for semi-', 'urban people and agri-', 'income was less-', 'known here.'];
  expect(read(lines(...kept))).toContain('An ophthalmologist-certified plan for semi-urban people and agri-income was less-known here.');
  // 「treatment」别处完整出现过，这里却断开了：这篇会断词
  expect(read(lines(...kept, 'The treatment is a treat-', 'ment of the iso-', 'type kind.'))).toMatch(/semiurban .*agriincome .*a treatment of the isotype/);
});

test('断词用「-」、词自己用「‐」的论文，两种分开看', () => {
  expect(read(lines('The treatment and control of treat-', 'ment, and a treat-', 'ment or con-', 'trol or con-', 'trol of semi‐', 'urban iso-', 'types.'))).toMatch(/semi‐urban isotypes/);
});

test('前半是文中的词、后半是完整分词：留着；main-taining 这类不算；固定写法留着', () => {
  const md = read(lines('The treatment of each site and the main health aims. A site-', 'attached nurse is health-', 'promoting and main-', 'taining an anti-', 'inflammatory diet in second-', 'line treat-', 'ment of like-', 'minded people.'));
  for (const w of ['site-attached', 'health-promoting', 'maintaining', 'anti-inflammatory', 'second-line', 'like-minded', 'treatment of like']) expect(md).toContain(w);
});
