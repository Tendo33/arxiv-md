// PDF 文字 → Markdown：真实论文里碰到的几种情况。版面本身（单双栏、页眉、断词）由 journal-md 的 pdf-text-layout.test.js 覆盖，两边是同一份代码
import { layoutPdfText, looksLikeHeading } from '@pdf-core/text/layout';
import { unicodeOf } from '@pdf-core/text/symbols';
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
  expect(markdown).toContain('## References\n\n- Doe, J. (2020). A paper.\n- Roe, R. (2021). Another.');
  expect(refs).toBe(2);
  expect(markdown).toMatch(/#+ Appendix A\n\nBody text line 0/);
});

test('取消以后不再读下一页', async () => {
  const stop = new AbortController();
  const pdf = { numPages: 5, getPage: jest.fn(async () => ({ getViewport: () => ({ width: 1, height: 1 }), getTextContent: async () => ({ items: [] }), getOperatorList: async () => {}, commonObjs: { get: () => null } })) };
  await expect(extractPages(pdf, { signal: stop.signal, onPage: (n) => { if (n === 2) stop.abort(); } })).rejects.toMatchObject({ code: 'canceled' });
  expect(pdf.getPage).toHaveBeenCalledTimes(2);
});
