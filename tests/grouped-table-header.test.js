// 分组表头：「BLEU-4」下面分几列，合成一行后每一列都要写明属于哪一组；数据行不能被当成表头
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
/** 单元格写成 "文字"、"文字*2"（横跨两列）、"文字/2"（纵跨两行）；rule 里的行上方有通栏横线 */
const cell = (text, tag, rule) => {
  const [, label, kind, n] = text.match(/^(.*?)(?:([*/])(\d))?$/);
  const span = kind ? ` ${kind === '*' ? 'colspan' : 'rowspan'}="${n}"` : '';
  return `<${tag} class="ltx_td${rule ? ' ltx_border_t' : ''}"${span}>${label}</${tag}>`;
};
const table = (rows, { rules = [], head = 0 } = {}) => {
  const html = rows.map((row, y) => `<tr>${row.map((text) => cell(text, y < head ? 'th' : 'td', rules.includes(y))).join('')}</tr>`);
  const body = head ? `<thead>${html.slice(0, head).join('')}</thead><tbody>${html.slice(head).join('')}</tbody>` : `<tbody>${html.join('')}</tbody>`;
  const { document } = parseHTML(`<!doctype html><html><body><article class="ltx_document"><table class="ltx_tabular">${body}</table></article></body></html>`);
  return convertAr5ivDocument(document, {}).trim().split('\n').map((l) => l.replace(/^\| | \|$/g, '').split(' | ').map((c) => c.trim()));
};

test('组名写到它管的每一列', () => {
  const out = table([['', 'Energy*2', 'Time*2'], ['Model', 'Mean', 'Max', 'Mean', 'Max'], ['A', '1', '2', '3', '4']]);
  expect(out[0]).toEqual(['Model', 'Energy / Mean', 'Energy / Max', 'Time / Mean', 'Time / Max']);
  expect(out.slice(2)).toEqual([['A', '1', '2', '3', '4']]);
});

test('三层表头合成一行', () => {
  const out = table([['', 'Set*4'], ['', 'Near*2', 'Far*2'], ['Model', 'P', 'R', 'P', 'R'], ['A', '1', '2', '3', '4']], { rules: [0, 3] });
  expect(out[0]).toEqual(['Model', 'Set / Near / P', 'Set / Near / R', 'Set / Far / P', 'Set / Far / R']);
  expect(out).toHaveLength(3);
});

test('小标题是数字：原文在它下面画了线就算表头', () => {
  const rows = [['', 'Length*3'], ['Model', '128', '256', '512'], ['A', '9.1', '8.2', '7.3'], ['B', '9.0', '8.0', '7.0']];
  expect(table(rows, { rules: [0, 2] })[0]).toEqual(['Model', 'Length / 128', 'Length / 256', 'Length / 512']);
});

test('数据行不并进表头，组名仍逐列写明', () => {
  const rows = [['Model', 'Score*2'], ['A', '9.1', '8.2'], ['B', '9.0', '8.0']];
  for (const rules of [[], [0, 1], [0, 1, 2]]) {
    const out = table(rows, { rules });
    expect(out[0]).toEqual(['Model', 'Score', 'Score']);
    expect(out.slice(2)).toEqual([['A', '9.1', '8.2'], ['B', '9.0', '8.0']]);
  }
});

test('被错收进 thead 的数据行不并', () => {
  const out = table([['', 'Kotliarov*2', 'Hao*2'], ['Random', '.00257', '.00091', '.01126', '.5'], ['Pivoted', '1', '2', '3', '4']], { head: 2, rules: [0, 1] });
  expect(out[0]).toEqual(['', 'Kotliarov', 'Kotliarov', 'Hao', 'Hao']);
  expect(out[2]).toEqual(['Random', '.00257', '.00091', '.01126', '.5']);
});

test('没有数字的表也不误并', () => {
  const rows = [['Shape*2', 'Order*2'], ['V', 'Volume', 'M', 'Mean'], ['A', 'Area', 'P', 'Median']];
  const out = table(rows, { rules: [0, 1] });
  expect(out[0]).toEqual(['Shape', 'Shape', 'Order', 'Order']);
  expect(out).toHaveLength(4);
  const headed = table([['Name', 'Text*2'], ['a', 'yes', 'no'], ['b', 'no', 'yes']], { head: 1, rules: [0, 1, 2] });
  expect(headed).toHaveLength(4);
});

test('表头后面的通栏小节照旧是一行', () => {
  const out = table([['', 'Score*2'], ['Model', 'P', 'R'], ['Panel A*3'], ['A', '1', '2']]);
  expect(out[0]).toEqual(['Model', 'Score / P', 'Score / R']);
  expect(out[2]).toEqual(['Panel A', '', '']);
});

test('通栏标题提到表格上面，列名才是表头；下面分组的照旧逐列写明', () => {
  expect(table([['All results*3'], ['Model', 'P', 'R'], ['A', '1', '2']])).toEqual([['**All results**'], [''], ['Model', 'P', 'R'], ['---', '---', '---'], ['A', '1', '2']]);
  const out = table([['C1*3'], ['Ranking*3'], ['', 'Book*2'], ['Method', 'Recall', 'NDCG'], ['A', '1', '2']]);
  expect(out.slice(0, 5)).toEqual([['**C1**'], [''], ['**Ranking**'], [''], ['Method', 'Book / Recall', 'Book / NDCG']]);
});

test('通栏的字下面不是列名，就留在原处', () => {
  const card = [['Model details*2'], ['Developer', 'Meta AI'], ['Input', 'Text only'], ['Output', 'Text only']];
  for (const rules of [[], [1, 2, 3]]) expect(table(card, { rules })[0]).toEqual(['Model details', '']);
  expect(table([['Scores*3'], ['A', '1', '2'], ['B', '3', '4']])[0]).toEqual(['Scores', '', '']);
});

test('排版用的空行去掉，不拆开组名和小标题；有「⋮」的行留着', () => {
  const out = table([['', 'Full*2'], ['', '', ''], ['Load', 'QPS', 'RSS'], ['A', '1', '2'], ['⋮', '⋮', '⋮'], ['', '', ''], ['B', '3', '4']]);
  expect(out[0]).toEqual(['Load', 'Full / QPS', 'Full / RSS']);
  expect(out.slice(2)).toEqual([['A', '1', '2'], ['⋮', '⋮', '⋮'], ['B', '3', '4']]);
});

test('一格横跨几列的数据，每一列都写上', () => {
  const out = table([['Setting', 'A', 'B', 'C'], ['Optimizer', 'AdamW*3'], ['Delay', '5*2', '7'], ['', '(0.045)*3']], { rules: [1] });
  expect(out.slice(2)).toEqual([
    ['Optimizer', 'AdamW', 'AdamW', 'AdamW'],
    ['Delay', '5', '5', '7'],
    ['', '(0.045)', '(0.045)', '(0.045)'],
  ]);
});

test('跨着第一列的是行名，只写一遍', () => {
  const out = table([['Kind', 'Name', 'P', 'R'], ['x', 'y', '1', '2'], ['Average*2', '3', '4']], { rules: [1] });
  expect(out[3]).toEqual(['Average', '', '3', '4']);
});

test('中间一行小标题放在行首', () => {
  const out = table([['Model', 'P', 'R'], ['', 'GPT-2 Medium*2'], ['A', '1', '2']], { rules: [1, 2] });
  expect(out[2]).toEqual(['GPT-2 Medium', '', '']);
});

test('左右并排的小标题不往左挪，太长的也不逐列重复', () => {
  const title = 'Lines used for silicon in the optical range';
  const out = table([['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'], ['', '', '', '', '', '', `${title}*5`]], { rules: [1] });
  expect(out[2]).toEqual(['', '', '', '', '', '', title, '', '', '', '']);
});

test('表头折成几行：按原文第一条横线合成一行', () => {
  const rows = [['Method', 'DUC1', 'DUC2'], ['', '(0.25m, 10) / (0.5m, 10)*2'], ['A', '30.3 / 48.5', '23.7 / 38.2'], ['B', '44.9 / 66.2', '46.0 / 74.0']];
  const out = table(rows, { rules: [0, 2] });
  expect(out[0]).toEqual(['Method', 'DUC1 / (0.25m, 10) / (0.5m, 10)', 'DUC2 / (0.25m, 10) / (0.5m, 10)']);
  expect(out).toHaveLength(4);
  // 下面没有横线、或者第二行是数：不当表头
  expect(table(rows, { rules: [0] })[0]).toEqual(['Method', 'DUC1', 'DUC2']);
  expect(table([['Method', 'P', 'R'], ['A', '1*2'], ['B', '2', '3']], { rules: [0, 2] })[0]).toEqual(['Method', 'P', 'R']);
});
