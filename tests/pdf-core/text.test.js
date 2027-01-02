// PDF 文字 → Markdown：真实论文里碰到的几种情况。版面本身（单双栏、页眉、断词）由 journal-md 的 pdf-text-layout.test.js 覆盖，两边是同一份代码
import { layoutPdfText, looksLikeHeading } from '@pdf-core/text/layout';
import { readable, unicodeOf } from '@pdf-core/text/symbols';
import { extractPages } from '@pdf-core/text/extract';

const item = (str, y, size = 10, bold = false, x = 50) => ({ str, x, y, w: str.length * size * 0.5, size, bold });
const page = (items) => ({ width: 600, height: 800, items });
const body = (from, n = 8) => Array.from({ length: n }, (_, i) => item(`Body text line ${i} that is long enough to count as the usual size of the page`, from - i * 12));

test('Word 的 Symbol 字体字符换成普通字符', () => {
  expect(unicodeOf('\uf061\uf0b1x')).toBe('α±x');
  expect(unicodeOf('plain')).toBe('plain');
});

test('字号大的公式行不当成标题', () => {
  for (const line of ['X ( n ) = a − b', '( n ) ( n )', '1', 'N 2 N −1']) expect(looksLikeHeading(line)).toBe(false);
  for (const line of ['3.2 Identity Mapping', 'Discussion', '2 方法']) expect(looksLikeHeading(line)).toBe(true);
  const { markdown } = layoutPdfText([page([...body(700), item('E = mc 2 + b', 560, 14), ...body(530)])]);
  expect(markdown).not.toMatch(/^#/m);
});

test('参考文献和正文一样大、紧挨着第一条，也认得出；后面的附录不算参考文献', () => {
  const { markdown, refs } = layoutPdfText([page([...body(700), item('References', 604), item('[1] Doe, J. (2020). A paper.', 592), item('[2] Roe, R. (2021). Another.', 580), item('Appendix A', 540, 13, true), ...body(515, 3)])]);
  expect(markdown).toContain('## References\n\n[1] Doe, J. (2020). A paper.\n\n[2] Roe, R. (2021). Another.');
  expect(refs).toBe(2);
  expect(markdown).toMatch(/#+ Appendix A\n\nBody text line 0/);
});

test('取消以后不再读下一页', async () => {
  const stop = new AbortController();
  const pdf = { numPages: 5, getPage: jest.fn(async () => ({ getViewport: () => ({ width: 1, height: 1 }), getTextContent: async () => ({ items: [] }), getOperatorList: async () => {}, commonObjs: { get: () => null } })) };
  await expect(extractPages(pdf, { signal: stop.signal, onPage: (n) => { if (n === 2) stop.abort(); } })).rejects.toMatchObject({ code: 'canceled' });
  expect(pdf.getPage).toHaveBeenCalledTimes(2);
});

describe('段落、标题和断词', () => {
  const W = 430; // 一整行的宽度
  const line = (str, y, { x = 50, w = W, size = 10, bold = false, font = 'Body' } = {}) => ({ str, x, y, w, size, bold, font });
  const md = (...pages) => layoutPdfText(pages.map((items) => page(items))).markdown;
  const filler = (from, n = 6) => Array.from({ length: n }, (_, i) => line(`Filler line ${i} keeps the usual size and the usual left edge of this page,`, from - i * 12));

  test('首行缩进开始新的一段', () => {
    const text = md([...filler(700), line('and this is where it ends.', 628, { w: 130 }), line('The next paragraph is indented and goes on', 616, { x: 62, w: 418 }), line('for two lines.', 604, { w: 70 })]);
    expect(text).toMatch(/where it ends\.\n\nThe next paragraph is indented and goes on for two lines\.$/);
  });

  test('一句话被换页、图注和脚注隔开：接回去，图注放在后面', () => {
    const text = md([...filler(700), line('the sentence stops at the foot of', 628), line('1 A footnote in small type.', 90, { size: 7, w: 120 })], [line('Figure 1. A picture on top of the page.', 700, { size: 9 }), line('this page and ends here.', 600, { w: 120 }), ...filler(580)]);
    expect(text).toContain('the sentence stops at the foot of this page and ends here.');
    expect(text.indexOf('> **Figure 1**')).toBeGreaterThan(text.indexOf('ends here.'));
  });

  test('隔着单独成行的公式时不接，公式留在原来的位置', () => {
    const text = md([...filler(700), line('the value is given by', 628, { w: 110 }), line('E = mc + b', 600, { x: 220, w: 60 }), line('where m is the mass.', 572, { w: 110 })]);
    expect(text).toMatch(/given by\n\n\[Formula, PDF p\. 1\] E = mc \+ b\n\nwhere m is the mass/);
  });

  test('上标和下标不会自成一行，把一段话切开', () => {
    const text = md([...filler(700), line('the norm of the vector x', 628, { w: 120 }), line('2', 632.5, { x: 171, w: 4, size: 6 }), line('i', 624.5, { x: 171, w: 3, size: 6 }), line('is small in every case.', 616, { w: 110 })]);
    expect(text).toMatch(/the vector x<sup>2<\/sup><sub>i<\/sub> is small in every case\.$/);
  });

  test('换行处的连字符：单词本来就有的留着，排版断开的去掉', () => {
    const text = md([line('We use pre-trained and pre-computed models and a fine-tuned network on this task,', 700), line('a level that is right for a long constraint; the specific task we tested, left, to, right.', 688),
      line('It is pre-', 676), line('tested and fine-', 664), line('tuned under a con-', 652), line('straint that is task-', 640), line('specific, read left-to-', 628), line('right with Kolmogorov-', 616), line('Arnold networks.', 604)]);
    expect(text).toContain('It is pre-tested and fine-tuned under a constraint that is task-specific, read left-to-right with Kolmogorov-Arnold networks.');
  });

  test('参考文献的字数比正文多：正文字号仍按正文算，段落的第一行不会变成标题', () => {
    const refs = Array.from({ length: 30 }, (_, i) => line(`${i + 1}. Doe J. A reference printed smaller than the text of the paper (2020).`, 560 - i * 11, { size: 8 }));
    const out = md([...filler(700), line('Furthermore, a new paragraph opens with a line like this', 610, { w: 300 }), ...filler(598, 1), line('References', 575, { bold: true, font: 'Body-Bold' }), ...refs]);
    expect(out.match(/^#+ .*/gm)).toEqual(['## References']);
  });

  test('「2.1 | Study Sites」：竖线不要，编号和层级照旧；正文里的竖线不动', () => {
    const head = (str, y) => line(str, y, { w: 120, size: 10, bold: true, font: 'Body-Bold' });
    const out = md([...filler(720), head('2 | Methods', 636), head('2.1 | Study Sites', 612), ...filler(590), line('1 | Kept as it is in the text of the paper.', 518, { w: 300 })]);
    expect(out).toContain('## 2 Methods\n\n### 2.1 Study Sites\n\nFiller');
    expect(out).toContain('1 | Kept as it is');
  });

  test('正文后面的小节和它下面的字一样小，只是加粗：也是标题，不并进上一段和参考文献', () => {
    const small = (str, y, more) => line(str, y, { size: 8, w: 300, ...more });
    const head = (str, y) => small(str, y, { w: 90, bold: true, font: 'Body-Bold' });
    const out = md([...filler(700, 12), head('Consent', 540), small('Every patient agreed in writing.', 525), head('Data Availability Statement', 500), small('The data are open.', 485),
      head('References', 460), small('1. Doe J. A paper (2020).', 445), head('Supporting Information', 420), small('Additional files can be found online.', 405)]);
    expect(out).toContain('## Consent\n\nEvery patient agreed in writing.\n\n## Data Availability Statement\n\nThe data are open.\n\n## References\n\n[1] Doe J. A paper (2020).\n\n## Supporting Information\n\nAdditional files');
  });

  test('和正文一样大的作者名单（Wiley）：不进正文，留在 byline 里', () => {
    const out = layoutPdfText([page([line('A Study of Fish on Reefs', 760, { size: 18 }), line('Qing Hu1,2 | Bingkuan Zhu4 | Zhihang Ma2', 735), line('| Xiaolin Ma1', 723, { w: 60 }), line('ABSTRACT', 700, { size: 12, bold: true, font: 'Body-Bold' }), ...filler(680, 8)])]);
    expect(out.markdown).toMatch(/^## ABSTRACT\n\nFiller/);
    expect(out.byline).toEqual(['Qing Hu1,2 | Bingkuan Zhu4 | Zhihang Ma2', '| Xiaolin Ma1']);
  });

  test('粗体小标题：自成一行的是标题，后面接着正文的加粗', () => {
    const text = md([...filler(700), line('and ends.', 628, { w: 50 }), line('Search strategy', 604, { w: 80, bold: true, font: 'Body-Bold' }), ...filler(592, 2), line('and ends.', 568, { w: 50 }),
      line('Contributions', 544, { w: 70, bold: true, font: 'Body-Bold' }), line('We propose a method', 544, { x: 126, w: 354 }), line('that works.', 532, { w: 60 })]);
    expect(text).toMatch(/\n### Search strategy\n\nFiller line 0/);
    expect(text).toMatch(/\n\*\*Contributions\*\* We propose a method that works\.$/);
  });

  test('整段粗体的摘要、带单位编号的作者名单不当成标题', () => {
    const bold = { bold: true, font: 'Body-Bold' };
    const text = md([line('Ann Lee1, Bo Wu2 & Cy Ray3', 740, { ...bold, w: 200 }), ...[0, 1, 2, 3].map((i) => line(`Bold abstract line ${i} of a whole paragraph`, 716 - i * 12, bold)), ...filler(650)]);
    expect(text).not.toMatch(/^#/m);
  });

  test('字号大的作者名单不当成标题；没有「Abstract」时进题录，不进正文', () => {
    const { markdown, byline } = layoutPdfText([page([line('A Large Paper Title', 760, { size: 20 }), line('Ann Lee3, Bo Wu3,4, Cy Ray1,5', 730, { size: 12, w: 200 }), ...filler(700)])]);
    expect(markdown).not.toMatch(/^#|Ann Lee/m);
    expect(byline).toEqual(['Ann Lee3, Bo Wu3,4, Cy Ray1,5']);
  });

  test('编号标题可以以 fMRI、mRNA 开头；每个实验下面的「Results」归那一节', () => {
    const at = (y, name) => [line(name, y, { size: 12, w: 120 }), ...filler(y - 20, 2), line('Results', y - 56, { size: 12, w: 40 }), ...filler(y - 76, 2)];
    const text = md([...at(740, '3.1 fMRI-NF versus control'), ...at(600, '3.2 Heat equation'), ...at(460, '3.3 Wave equation'), ...at(320, '3.4 mRNA levels')]);
    expect(text.match(/^#+ .*$/gm)).toEqual(['### 3.1 fMRI-NF versus control', '#### Results', '### 3.2 Heat equation', '#### Results', '### 3.3 Wave equation', '#### Results', '### 3.4 mRNA levels', '#### Results']);
  });

  test('参考文献排在双栏页面的下半截：右栏上半截的小节先读，文献不会归到它名下', () => {
    const column = (x, from, n, size, word) => Array.from({ length: n }, (_, i) => line(`${word} ${i} (2020)`, from - i * 12, { x, w: 240, size }));
    const text = md([...column(50, 740, 20, 10, 'left text'), line('References', 480, { size: 13, w: 60 }), ...column(50, 460, 12, 7, 'left ref'),
      ...column(310, 740, 12, 10, 'right text'), line('Supplementary material', 580, { x: 310, size: 13, w: 130 }), ...column(310, 560, 4, 10, 'extra'), ...column(310, 460, 12, 7, 'right ref')]);
    expect(text.match(/^#+ .*$/gm)).toEqual(['## Supplementary material', '## References']);
    expect(text.indexOf('right ref 0')).toBeGreaterThan(text.indexOf('left ref 11'));
    expect(text.indexOf('extra 3')).toBeLessThan(text.indexOf('## References'));
  });

  test('没编号的参考文献：首行缩进或悬挂缩进都按条分开，跨栏跨页也一样', () => {
    const refs = (first, rest, from, n, name) => Array.from({ length: n }, (_, i) => [line(`${name} ${i}, A. (2020). A title that goes`, from - i * 24, { x: first, w: 200 }), line('on to the second line.', from - i * 24 - 12, { x: rest, w: 90 })]).flat();
    for (const [first, rest] of [[58, 50], [50, 62]]) {
      const pages = [page([...filler(740), line('References', 640, { size: 12, w: 60 }), ...refs(first, rest, 620, 5, 'Lee')]), page(refs(first, rest, 740, 5, 'Wu'))];
      const { markdown, refs: count } = layoutPdfText(pages);
      expect(count).toBe(10);
      expect(markdown).toContain('- Lee 4, A. (2020). A title that goes on to the second line.\n- Wu 0, A. (2020). A title');
    }
  });

  test('首页左边的窄边栏不会插进正文', () => {
    const main = Array.from({ length: 12 }, (_, i) => line(`main ${i} text goes on`, 700 - i * 12, { x: 200, w: 350 }));
    const side = Array.from({ length: 10 }, (_, i) => line(`side ${i} note`, 699 - i * 12, { x: 40, w: 148, size: 8, font: 'Side' }));
    const text = md([...main, ...side]);
    expect(text).toContain(Array.from({ length: 12 }, (_, i) => `main ${i} text goes on`).join(' '));
    expect(text.indexOf('side 0')).toBeGreaterThan(text.indexOf('main 11'));
  });

  test('正文里的「Table 1」换到行首不是图注；圆点列表写成 Markdown 列表；原样印着的 ## 不是标题', () => {
    const text = md([...filler(700), line('the numbers are listed in', 628), line('Table 1 and the text goes on.', 616, { w: 150 }), line('• First point', 592, { w: 70 }), line('• Second point', 580, { w: 75 }), line('## Question', 540, { w: 60 })]);
    expect(text).not.toContain('> **Table 1');
    expect(text).toContain('- First point\n- Second point');
    expect(text).toContain('\\## Question');
  });

  test('字体真名带子集前缀也认得出粗体', async () => {
    const pdf = { numPages: 1, getPage: async () => ({ getViewport: () => ({ width: 1, height: 1 }), getTextContent: async () => ({ items: [{ str: 'Methods', transform: [9, 0, 0, 9, 0, 0], width: 30, fontName: 'f1' }] }), getOperatorList: async () => {}, commonObjs: { get: () => ({ name: 'ABCDEF+NimbusRomNo9L-Medi' }) } }) };
    const [{ items }] = await extractPages(pdf);
    expect(items[0]).toMatchObject({ bold: true, font: 'NimbusRomNo9L-Medi' });
  });
});

// 不带这个选项时 pdf.js 不给字体真名，粗体全认不出来，而且不报错
test('打开 PDF 时要了字体真名', () => {
  const source = require('fs').readFileSync(require('path').join(__dirname, '../../src/offscreen/pdf-text.js'), 'utf8');
  expect(source).toMatch(/getDocument\(\{[^}]*fontExtraProperties: true/);
});

describe('表格和公式', () => {
  const cell = (str, x, y, size = 9) => ({ str, x, y, w: str.length * size * 0.5, size, bold: false, font: 'Body' });
  const row = (y, cells, xs = [60, 200, 260, 320]) => cells.flatMap((c, i) => (c ? [cell(c, xs[i], y)] : []));
  const text = (from, n, x = 50, w = 430) => Array.from({ length: n }, (_, i) => ({ str: `Filler line ${i} keeps the usual size and the usual left edge of this page,`, x, y: from - i * 12, w, size: 10, bold: false, font: 'Body' }));
  const md = (items, more = {}) => layoutPdfText([{ ...page(items), ...more }]).markdown;
  const grid = '| Model | Dev | Test |\n| --- | --- | --- |\n| Small | 84.6 | 83.4 |\n| Large | 86.7 | 85.9 |';
  const rows = (top) => [...row(top, ['Model', 'Dev', 'Test']), ...row(top - 12, ['Small', '84.6', '83.4']), ...row(top - 24, ['Large', '86.7', '85.9'])];

  test('表格按列还原，跟在表注后面，写明在 PDF 第几页', () => {
    const out = md([...text(700, 6), cell('Table 1. Results on two sets.', 50, 600), ...rows(584), ...text(520, 6)], { number: 7 });
    expect(out).toContain(`> **Table 1** (PDF p. 7) Results on two sets.\n\n${grid}\n\nFiller line 0`);
  });

  test('表注在表格下面的也认得出', () => {
    expect(md([...text(700, 6), ...rows(610), cell('Table 1. Results on two sets.', 50, 568), ...text(530, 6)])).toContain(`**Table 1** (PDF p. 1) Results on two sets.\n\n${grid}`);
  });

  test('双栏页面上半栏宽的表格不会带进旁边一栏的正文', () => {
    const left = [...text(700, 12, 50, 235), cell('Table 1. Results on two sets.', 50, 530), ...row(514, ['Model', 'Dev', 'Test'], [60, 160, 220]), ...row(502, ['Small', '84.6', '83.4'], [60, 160, 220]), ...row(490, ['Large', '86.7', '85.9'], [60, 160, 220]), ...text(450, 12, 50, 235)];
    const out = md([...left, ...text(700, 32, 315, 235)]);
    expect(out).toContain(grid);
    expect(out.match(/Filler line/g)).toHaveLength(56);
  });

  test('「Table 2 shows …」是正文；表注下面没有分栏的字，就不硬拼成表格', () => {
    const out = md([...text(700, 3), { ...cell('Table 2 shows that the larger model wins on every set we tried here.', 50, 640, 10), w: 430 }, ...text(628, 6), cell('Table 3. A table that is a picture.', 50, 520), ...text(490, 6)]);
    expect(out).not.toMatch(/\*\*Table 2|\n\|/);
    expect(out).toContain('> **Table 3** (PDF p. 1) A table that is a picture.');
  });

  // 每一格是 [字, x]；rows 是 [和上一行的距离, ...格子]
  const wrappedTable = (top, rows) => { let y = top; return rows.flatMap(([gap, ...cells]) => { y -= gap; return cells.map(([str, x, w]) => ({ str, x, y, w: w || str.length * 4, size: 8 })); }); };
  const tableOf = (md) => md.split('\n').filter((l) => l.startsWith('|') && !/^\|[ :|-]+\|$/.test(l));

  test('单元格写成好几行：行内近、行间远，按列接回一行；上下居中、没对齐的也归到那一行', () => {
    const rows = [[14, ['Study', 50], ['Design', 200], ['Finding', 350]]];
    const all = [1, 2, 3, 4, 5, 6, 7];
    for (const n of all) {
      rows.push([15, ['Open trials and', 200], ['Symptoms became', 350]]);
      if (n === 3) rows.push([4.5, ['Authors3 et al.', 50]], [5.5, ['controlled', 200], ['less severe after', 350]], [10, ['studies', 200], ['training', 350]]);
      else rows.push([10, [`Authors${n} et al.`, 50], ['controlled', 200], ['less severe after', 350]], [10, ['studies', 200], ['training', 350]]);
    }
    const { markdown } = layoutPdfText([page([...body(760, 4), item('Table 1. Included studies.', 690, 10, true), ...wrappedTable(690, rows), ...body(400, 4)])]);
    expect(tableOf(markdown)).toEqual(['| Study | Design | Finding |', ...all.map((n) => `| Authors${n} et al. | Open trials and controlled studies | Symptoms became less severe after training |`)]);
  });

  test('第一格也换行、行距只差一点、最后一列是长句子：还是一张表，字不掉到正文里', () => {
    const long = 'Create a legislative mandate, partner with citizen groups and evaluate the results';
    const rows = [[14, ['Article', 50], ['Year', 130], ['Recommendations', 200]]];
    for (const n of [1, 2, 3, 4, 5]) rows.push([11.7, [`Baum${n} et al.,`, 50], [`201${n}`, 130], [long, 200, 340]], [10, [`201${n} [1${n}]`, 50], ['in all policy efforts through partnership with many academics', 200, 250]]);
    const { markdown } = layoutPdfText([page([...body(760, 4), item('Table 2. Articles.', 690, 10, true), ...wrappedTable(690, rows), ...body(400)])]);
    expect(tableOf(markdown)).toEqual(['| Article | Year | Recommendations |', ...[1, 2, 3, 4, 5].map((n) => `| Baum${n} et al., 201${n} [1${n}] | 201${n} | ${long} in all policy efforts through partnership with many academics |`)]);
  });

  test('行距有松有紧，但挨着的两行同一列都是数：是两行，不合并', () => {
    const rows = [[14, ['Task', 50], ['Small', 200], ['Large', 300]]];
    for (const n of [1, 2, 3, 4]) rows.push([15, [`Group${n}`, 50], [`1${n}.1`, 200], [`2${n}.1`, 300]], [10, [`3${n}.2`, 200], [`4${n}.2`, 300]]);
    const { markdown } = layoutPdfText([page([...body(760, 4), item('Table 3. Scores.', 690, 10, true), ...wrappedTable(690, rows), ...body(400)])]);
    expect(tableOf(markdown)).toHaveLength(9);
  });

  test('按章编号的图表（Figure 2.2、Table A.1）名字不切开', () => {
    const out = md([...text(700, 6), cell('Figure 2.2: A picture.', 50, 600), ...text(570, 3), cell('Table A.1. Settings.', 50, 510), ...text(480, 3)]);
    expect(out).toContain('> **Figure 2.2** (PDF p. 1) A picture.');
    expect(out).toContain('> **Table A.1** (PDF p. 1) Settings.');
  });

  const script = (str, x, up, font = 'CMMI7') => ({ str, x, y: 628 + up, w: str.length * 3.5, size: 7, bold: false, font });

  test('上标、下标写明是上标下标；序数词和星号不动；标题、表格照旧', () => {
    const main = (str, x) => ({ str, x, y: 628, w: str.length * 5, size: 10, bold: false, font: 'Body' });
    const out = md([...text(700, 6), main('the risk R', 50), script('e', 100, 3.6), main(' of each w', 104), script('k,i', 154, -1.5), main(' is 10', 165), script('−3', 195, 3.6), main(' on the 4', 203), script('th', 248, 3.6), main(' try', 256), script('∗', 276, 3.6), ...text(604, 6)]);
    expect(out).toContain('the risk R<sup>e</sup> of each w<sub>k,i</sub> is 10<sup>−3</sup> on the 4th try∗');
  });

  test('上标带方括号（Medicine 的引用）：左括号也在上标里；正文大小的括号不动', () => {
    const main = (str, x) => ({ str, x, y: 628, w: str.length * 5, size: 10, bold: false, font: 'Body' });
    const out = md([...text(700, 6), main('It was seen.', 50), script('[', 110, 3.6), script('5,6', 113.5, 3.6), script(']', 124, 3.6), main(' The score (', 128), script('a', 188, 3.6), main(') is', 192), ...text(604, 6)]);
    expect(out).toContain('It was seen.<sup>[5,6]</sup> The score (<sup>a</sup>) is');
  });

  test('公式里写成 ^ 和 _；单元格里的上标也留着', () => {
    const at = (str, x, y, size = 10, font = 'CMMI10') => ({ str, x, y, w: str.length * size / 2, size, bold: false, font });
    expect(md([...text(700, 6), at('L = a', 200, 610), at('2', 225, 613.6, 7), at(' + b', 229, 610), at('ij', 249, 608.5, 7), ...text(570, 6)])).toMatch(/\[Formula, PDF p\. 1\] L = a\^2 \+ b_\{ij\}/);
    const note = { ...cell('a', 278, 575.2), size: 6, w: 3 };
    expect(md([...text(700, 6), cell('Table 1. Results on two sets.', 50, 600), ...rows(584), note, ...text(520, 6)])).toContain('| Small | 84.6 | 83.4<sup>a</sup> |');
  });

  test('正文比表格的字大：表注和表格隔得稍开也认得出；并成一个片段的几列表头分开', () => {
    const xs = [60, 200, 260, 320, 380];
    const wide = { ...cell('Alpha Beta Gamma Delta', 200, 571), w: 200 };
    const out = md([...text(700, 6), { ...cell('Table 1. Results on four models, in bold where', 50, 608, 10), w: 430 }, { ...cell('they win.', 50, 596, 10) }, cell('Set', 60, 571), wide, ...row(552, ['Dev', '84.6', '83.4', '82.1', '80.0'], xs), ...row(540, ['Test', '86.7', '85.9', '84.2', '81.3'], xs), ...text(490, 6)]);
    expect(out).toContain('| Set | Alpha | Beta | Gamma | Delta |');
  });

  test('连字用了字体自己的编号：填得成词才换，证据不够不动；TeX 公式字体的编号按固定的表换', () => {
    const say = (str) => ({ str, x: 50, y: 628, w: 430, size: 10, bold: false, font: 'Body' });
    expect(md([...text(700, 6), say('The e\ue013ects di\ue013er between the two groups of patients that we studied'), ...text(616, 6)])).toContain('The effects differ between');
    expect(md([...text(700, 6), say('A word such as zq\ue013x is not one that we know and it is left alone here'), ...text(616, 6)])).not.toContain('zqffx');
    expect(readable([page([{ ...say('\x0f'), font: 'CMMI10' }, { ...say('\x12'), font: 'CMEX10' }])])[0].items.map((it) => it.str)).toEqual(['ϵ', '(']);
  });

  test('ffi 放在「ÿ」的编号上：填回去能成词才换，真的 ÿ 不动', () => {
    const say = (str) => ({ str, x: 50, y: 628, w: 430, size: 10, bold: false, font: 'Body' });
    const out = md([...text(700, 6), say('The eÿcacy of treatment and the diÿculties of Louÿs in L’Haÿ-les-Roses'), ...text(616, 6)]);
    expect(out).toContain('The efficacy of treatment and the difficulties of Louÿs in L’Haÿ-les-Roses');
  });

  test('图里的字和正文一样大：句子照样越过图注接上；中间是公式的不接', () => {
    const say = (str, y, w = 430) => ({ str, x: 50, y, w, size: 10, bold: false, font: 'Body' });
    const fig = [say('weight layer', 560, 60), say('relu', 530, 20), cell('Figure 2. A building block.', 50, 500)];
    const out = md([...text(700, 6), say('the sentence stops right above the picture that', 628), ...fig, say('is comparably good or better than the one that was constructed.', 470), ...text(446, 6)]);
    expect(out).toContain('the picture that is comparably good');
  });

  test('分成几截的公式合成一块，编号跟着它', () => {
    const at = (str, x, y, font = 'CMMI10') => ({ str, x, y, w: str.length * 5, size: 10, bold: false, font });
    const out = md([...text(700, 6), at('L(x) = a + b', 200, 610), at('i=1', 210, 600, 'CMR7'), at('(2.1)', 450, 610, 'Body'), ...text(570, 6)]);
    expect(out).toMatch(/\n\n\[Formula, PDF p\. 1\] L\(x\) = a \+ b\ni=1 \(2\.1\)\n\nFiller/);
  });

  test('顶格的公式、带单词的编号公式也认得；段落里的符号、统计数、列表不算；散开的碎片归到公式里', () => {
    const at = (str, x, y, font = 'CMMI10') => ({ str, x, y, w: str.length * 5, size: 10, bold: false, font });
    const say = (str, y, x = 50) => at(str, x, y, 'Body');
    const show = (...items) => md([...text(700, 6), ...items, ...text(560, 6)]);
    expect(show(at('Q = a + b', 50, 606), at('S', 68, 597))).toContain('\n\n[Formula, PDF p. 1] Q = a + b S\n\n');
    expect(show(say('Germination index (%) = number of seeds germinated × 100', 606, 90), say('(4)', 606, 460))).toContain('[Formula, PDF p. 1] Germination index (%) = number of seeds germinated × 100 (4)');
    const tall = (str, y) => at(str, 90, y, 'CMEX10');
    expect(show(tall('⎧', 612), at('a = b + 1', 110, 610), tall('⎪⎪', 606), tall('⎨', 602), tall('⎪⎪', 598), at('c = d + 2', 110, 596), tall('⎩', 592))).toContain('[Formula, PDF p. 1] {a = b + 1\nc = d + 2\n');
    for (const line of ['*p < 0.05', 'F(1,143) = 30.85; P<.001', '• P ≤ 0.05.', 'where p = a + b and']) expect(show(say(line, 606))).not.toContain('[Formula');
    expect(md([...text(700, 6), at('α = a + b', 50, 628), ...text(616, 6)])).not.toContain('[Formula');
  });

  test('公式照分数线拼成 (a)/(b)，根号、求和的上下限也还原；长出一大截的横线是表格的，不算', () => {
    const at = (str, x, y, size = 10, w = str.length * size * 0.5, font = 'CMMI10') => ({ str, x, y, w, size, bold: false, font });
    const bar = (x0, x1, y) => ({ x0, x1, y0: y, y1: y });
    const show = (items, rules) => layoutPdfText([{ ...page([...text(700, 6), ...items, ...text(545, 6)]), rules }]).markdown;
    const two = [at('Q =', 150, 600), at('a + b', 172, 607), at('c', 182, 593), at('+ 1', 202, 600), at('(3)', 450, 600, 10, 15, 'Body')];
    expect(show(two, [bar(171, 198, 602.5)])).toContain('[Formula, PDF p. 1] Q = (a + b)/c + 1 (3)\n');
    expect(show(two, [bar(50, 480, 602.5)])).not.toContain('/c');
    const sum = [at('S =', 150, 600), at('X', 172, 609, 10, 14, 'CMEX10'), at('i=1', 173, 588, 7, 11), at('n', 177, 613, 7, 4), at('x', 190, 600), at('i', 195, 598.5, 7, 3), at('+', 204, 600), at('√', 216, 607, 10, 8, 'CMSY10'), at('y', 225, 600)];
    expect(show(sum, [bar(224, 231, 608)])).toContain('[Formula, PDF p. 1] S = ∑_{i=1}^{n} x_i + √(y)\n');
  });

  test('编号不插进公式中间：几行只有一个就写在最后，各有各的就各归各行；紧跟在字后面的括号不是编号', () => {
    const at = (str, x, y, font = 'CMMI10') => ({ str, x, y, w: str.length * 5, size: 10, bold: false, font });
    const show = (items) => layoutPdfText([page([...text(700, 6), ...items, ...text(540, 6)])]).markdown;
    const lines = [at('u = a + b', 150, 612), at('v = c + d', 150, 598), at('w = e + f', 150, 584)];
    expect(show([...lines, at('(17)', 450, 598, 'Body')])).toContain('u = a + b\nv = c + d\nw = e + f (17)\n');
    expect(show([lines[0], at('(', 450, 612, 'Body'), at('1a', 455, 612, 'Body'), at(')', 465, 612, 'Body'), lines[1], at('(1b)', 450, 598, 'Body')])).toContain('u = a + b (1a)\nv = c + d (1b)\n');
    expect(show([at('u = a +', 150, 612), at('f', 190, 612), at('(2)', 196, 612), at('+ c + d', 165, 598)])).toMatch(/f ?\(2\) \+ c \+ d/);
  });

  test('句子里的分数拼成 ckM/H 放回原处；表格的线、缺了字的不拼', () => {
    const at = (str, x, y, size = 10, w = str.length * size * 0.5, font = 'Body') => ({ str, x, y, w, size, bold: false, font });
    const bar = (x0, x1, y = 602.5) => ({ x0, x1, y0: y, y1: y });
    const show = (items, rules) => layoutPdfText([{ ...page([...text(700, 6), at('The growth rate of plants and the density we define as r =', 50, 600, 10, 290), ...items, at(', which we then use in every model of this study.', 362, 600, 10, 118), ...text(588, 6)]), rules }]).markdown;
    const top = at('ck', 345, 606.5, 7, 8); const more = at('M', 353, 606.5, 7, 6);
    const low = at('H', 348, 596, 7, 5);
    expect(show([top, more, low], [bar(344, 360)])).toContain('we define as r = ckM/H, which we then use');
    expect(show([top, at('i', 353, 605, 5, 2), low, at('+ 1', 353, 596, 7, 7)], [bar(344, 361)])).toContain('r = ck<sub>i</sub>/(H+ 1), which');
    expect(show([at('√', 343, 602, 7, 6, 'CMSY7'), at('d', 350, 596, 7, 4), at('1', 348, 606.5, 7, 4)], [bar(343, 359), bar(349.5, 355, 601.5)])).toContain('r = 1/√(d), which');
    expect(show([top, more, low], [bar(300, 344), bar(344, 360)])).not.toContain('/H');
    expect(show([top, more, low, at('N', 346, 609, 12, 7)], [bar(344, 360)])).not.toContain('/H');
  });

  test('和字母分开存的符号合回那个字母：Schölkopf、Kamiński、w̃；原文的撇号不动', () => {
    const at = (str, x, w, y = 600, size = 10, font = 'Body') => ({ str, x, y, w, size, bold: false, font });
    const show = (...items) => md([...text(700, 6), at('The method was first described by', 50, 160), ...items, at('in a study that we follow in every part of this work.', 330, 250), ...text(588, 6)]);
    expect(show(at('Sch¨', 220, 21), at('olkopf', 236, 30))).toContain('by Schölkopf in');
    expect(show(at('Kami ´', 220, 27), at('nski', 243, 20))).toContain('by Kamiński in');
    expect(show(at('Ve', 220, 11), at('\u0301', 231, 0), at(' ', 231, 0), at('lez', 231, 12))).toContain('by Vélez in');
    expect(show(at('Mart', 220, 18), at('´', 238, 3), at('ınez', 238, 18))).toContain('by Martínez in');
    expect(show(at('˜', 221, 5, 600, 10, 'CMR10'), at('w', 220, 7, 600, 10, 'CMMI10'), at('+ 1', 232, 14))).toContain('by w\u0303 + 1 in');
    expect(show(at('+ ˜', 220, 14), at('τ', 230, 4.3, 600, 10, 'MTMI'), at('a', 235, 5, 600, 10, 'Times-Italic'))).toContain('+ τ\u0303a in');
    expect(show(at('students´ and Norway´s', 220, 100))).toContain('by students´ and Norway´s in');
  });

  test('横着排的整页表格转正了再读；页边竖着的编号仍然不要', async () => {
    const turned = (str, x, y) => ({ str, transform: [0, 9, -9, 0, 600 - y, x], width: str.length * 4.5, fontName: 'f' });
    const upright = (str, y) => ({ str, transform: [10, 0, 0, 10, 50, y], width: 430, fontName: 'f' });
    const names = Array.from({ length: 16 }, (_, i) => [`Study number ${i}`, `${80 + i}.5`, `${70 + i}.25`]);
    const sheet = [turned('Table 1. Every study in the review.', 50, 540), ...[['Study', 'Dev', 'Test'], ...names].flatMap((r, i) => r.map((c, k) => turned(c, [60, 260, 340][k], 524 - i * 12)))];
    const content = [[...Array.from({ length: 9 }, (_, i) => upright(`Body text line ${i} that is long enough to count as the usual size`, 700 - i * 12)), turned('arXiv:2401.00001v1 [cs.LG] 1 Jan 2024', 200, 580)], sheet];
    const pages = await extractPages({ numPages: 2, getPage: async (n) => ({ view: [0, 0, 600, 800], getViewport: () => ({ width: 600, height: 800 }), getTextContent: async () => ({ items: content[n - 1] }), getOperatorList: async () => {}, commonObjs: { get: () => ({ name: 'Body' }) } }) });
    expect(pages.map((p) => [p.number, p.width])).toEqual([[1, 600], [2, 600], [2, 800]]);
    const out = layoutPdfText(pages);
    expect(out.markdown).toContain('> **Table 1** (PDF p. 2) Every study in the review.\n\n| Study | Dev | Test |\n| --- | --- | --- |\n| Study number 0 | 80.5 | 70.25 |');
    expect(out.markdown).not.toContain('arXiv:2401');
    expect(out.pages).toBe(2);
  });
});
