import { linkWords } from '../../packages/pdf-parse-core/src/text/word-links.js';

// 一个字宽 5，字号 10。[x, y, 字]
const item = ([x, y, str]) => ({ x, y, str, w: str.length * 5, size: 10 });
// 盖在第 from 到 to 个字上的框
const box = (url, [x, y], from, to) => ({ url, x0: x + from * 5, x1: x + to * 5, y0: y - 2, y1: y + 9 });
const over = (url, line, words) => box(url, line, line[2].indexOf(words), line[2].indexOf(words) + words.length);

function run(texts, lines, links) {
  const store = [...texts];
  linkWords(store.map((_, i) => ({ page: 0, last: 0, get: () => store[i], set: (t) => { store[i] = t; } })), [{ items: lines.map(item), links }]);
  return store;
}
const U = 'https://example.org/a';

describe('linkWords', () => {
  const line = [50, 700, 'The code is in our repository (see online supplemental file 2).'];

  test('作者名后面的单位角标也被框住：链接写在名字上，角标留在外面', () => {
    const names = [50, 700, 'Maryam Babar 1, Ali Hamide 1'];
    expect(run(['Maryam Babar <sup>1</sup>, Ali Hamide <sup>1</sup>'], [names], [over(U, names, 'Maryam Babar 1')])).toEqual([`[Maryam Babar](${U}) <sup>1</sup>, Ali Hamide <sup>1</sup>`]);
  });

  test('只链接框住的那几个字', () => {
    expect(run([line[2]], [line], [over(U, line, 'our repository')])).toEqual([`The code is in [our repository](${U}) (see online supplemental file 2).`]);
  });

  test('右括号和句号留在链接外面', () => {
    expect(run([line[2]], [line], [over(U, line, 'online supplemental file 2).')])[0]).toBe(`The code is in our repository (see [online supplemental file 2](${U})).`);
  });

  test('折成两行的、同一行断成两截的，都是一个链接', () => {
    const a = [50, 700, 'See the supplemen-'];
    const b = [50, 688, 'tary appendix for more.'];
    expect(run(['See the supplementary appendix for more.'], [a, b], [over(U, a, 'the supplemen-'), over(U, b, 'tary appendix')])[0]).toBe(`See [the supplementary appendix](${U}) for more.`);
    const c = [50, 700, '[DOCX File , 16 KB-Multimedia Appendix 1]'];
    expect(run([c[2]], [c], [over(U, c, '[DOCX File , 16 '), over(U, c, 'KB-Multimedia Appendix 1]')])[0]).toBe(`[DOCX File , 16 KB-Multimedia Appendix 1](${U})`);
  });

  test('同样的字有好几处：靠前面的字认；认不出来就不动', () => {
    const a = [50, 700, 'First see Table S1 and later'];
    const b = [50, 688, 'Table S1 again.'];
    const text = 'First see Table S1 and later Table S1 again.';
    expect(run([text], [a, b], [over(U, a, 'Table S1')])[0]).toBe(`First see [Table S1](${U}) and later Table S1 again.`);
    expect(run([text], [a, b], [over(U, b, 'Table S1')])[0]).toBe(text);
  });

  test('版权、作者主页、引用编号、写着地址的字都不动', () => {
    const l = [50, 700, 'Ann Lee CC BY [12] github.com/a/b'];
    const links = [over('https://orcid.org/0000-0001', l, 'Ann Lee'), over('https://creativecommons.org/licenses/by/4.0/', l, 'CC BY'), over(U, l, '[12]'), over('https://github.com/a/b', l, 'github.com/a/b')];
    expect(run([l[2]], [l], links)).toEqual([l[2]]);
  });

  test('一整块框住两行的，分不清是哪几个字，不动', () => {
    const a = [50, 700, 'healthy lifestyle. Huang'];
    const b = [50, 688, 'et al. evaluated a game'];
    expect(run([`${a[2]} ${b[2]}`], [a, b], [{ url: U, x0: 50, x1: 170, y0: 686, y1: 709 }])).toEqual([`${a[2]} ${b[2]}`]);
  });

  test('一段里好几个链接，地址里的括号和多余的 {} 不弄坏 Markdown', () => {
    const l = [50, 700, 'Use Model-A or Model-B today'];
    expect(run([l[2]], [l], [over('https://x.org/a_(1)', l, 'Model-A'), over('https://x.org/b%7B%7D', l, 'Model-B')])[0]).toBe('Use [Model-A](https://x.org/a_%281%29) or [Model-B](https://x.org/b) today');
  });

  test('没有链接的页、旧数据没有 links 都照常', () => {
    const store = ['text'];
    linkWords([{ page: 0, last: 0, get: () => store[0], set: (t) => { store[0] = t; } }], [{ items: [] }]);
    expect(store).toEqual(['text']);
  });
});
