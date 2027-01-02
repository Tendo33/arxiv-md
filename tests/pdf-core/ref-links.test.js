// PDF 文献上看不见的链接：接回那条文献，顺便修好被排版打散的网址
import { extractPages } from '@pdf-core/text/extract';
import { layoutPdfText } from '@pdf-core/text/layout';
import { bareUrls, linksOfRefs, mendUrls, plainTail, plainUrl, withLinks } from '@pdf-core/text/ref-links';

const DOI = 'https://doi.org/10.1016/j.test.2024.01.002';

test('同一个 DOI 写成一种', () => {
  expect(plainUrl('http://dx.doi.org/10.1016/S0140-6736%2809%2961794-3')).toBe('https://doi.org/10.1016/S0140-6736(09)61794-3');
  expect(plainUrl('http://www.ncbi.nlm.nih.gov/pubmed/123')).toBe('http://www.ncbi.nlm.nih.gov/pubmed/123');
});

test('印着去处的，去处变成链接', () => {
  const pubmed = 'http://www.ncbi.nlm.nih.gov/pubmed/123';
  expect(withLinks('Li, E. First. 2024, 1, 2. [CrossRef] [PubMed]', [pubmed, DOI])).toBe(`Li, E. First. 2024, 1, 2. [CrossRef](${DOI}) [PubMed](${pubmed})`);
  expect(withLinks('Li E. [Cross- Ref]', ['https://doi.org/10.1016/S0140-6736(09)61794-3'])).toBe('Li E. [CrossRef](https://doi.org/10.1016/S0140-6736%2809%2961794-3)');
  expect(withLinks('Li E. [CrossRef]', [pubmed])).toBe(`Li E. [CrossRef] ${pubmed}`);
});

test('没印网址的，写在最后；印了的、拿不准的不动', () => {
  expect(withLinks('Li E. First. 2024.', [DOI])).toBe(`Li E. First. 2024. ${DOI}`);
  expect(withLinks('Li E. First. 2024.', ['http://arxiv.org/abs/2201.12354'])).toBe('Li E. First. 2024. http://arxiv.org/abs/2201.12354');
  for (const [text, urls] of [
    ['Li E. First. doi: 10.1016/j.test.2024.01.002', [DOI]],
    ['Li E. First. 2024.', ['https://doi.org/10.1016/j.a', 'https://doi.org/10.1016/j.b']],
    ['Li E. First. 2024.', ['http://refhub.elsevier.com/S2405-8440(24)09327-7/sref1']],
  ]) expect(withLinks(text, urls)).toBe(text);
});

test('一条文献最后的去处写成一种：DOI 的完整网址，再加 PMID', () => {
  const medline = '(http://www.ncbi.nlm.nih.gov/entrez/query.fcgi?cmd=Retrieve&db=PubMed&list_uids=123&dopt=Abstract)';
  for (const [tail, plain] of [
    [`[FREE Full text](https://x.test/a%28b%29) [doi: 10.1016/j.test.2024.01.002] [Medline: 123]${medline}`, `${DOI} PMID: 123`],
    ['[CrossRef](https://doi.org/10.1016/S0140-6736%2809%2961794-3) [PubMed](https://www.ncbi.nlm.nih.gov/pubmed/123)', 'https://doi.org/10.1016/S0140-6736(09)61794-3 PMID: 123'],
    ['doi: 10.1016/j.test.2024.01.002.', DOI],
    ['DOI 10.1016/j.test.2024.01.002', DOI],
    ['10.1016/j.test–2024', 'https://doi.org/10.1016/j.test-2024'],
    [`[Medline: 123]${medline}`, 'https://pubmed.ncbi.nlm.nih.gov/123/'],
    ['[FREE Full text](https://x.test/a)', 'https://x.test/a'],
    [`${DOI} PMID: 123`, `${DOI} PMID: 123`],
  ]) expect(plainTail(`Li E. First. 2024;1:2. ${tail}`)).toBe(`Li E. First. 2024;1:2. ${plain}`);
});

test('拿不准的去处不动', () => {
  for (const text of [
    'Li E. First. 2024. [CrossRef]',
    `Li E. First. 2024. [doi: 10.1016/j.a.2024]. ${DOI}`,
    'Li E. First. 2024. doi: 10.1128/mbio.00889-',
    'Li E. First. 2024. [doi: 10.1016/j.a.2024]. [doi: 10.1016/j.b.2024]',
    'Li E. First. 2024. https://x.test/10.1016/j.a [accessed 2024-01-02]',
  ]) expect(plainTail(text)).toBe(text);
});

test('打散的网址照链接拼回去，别的字不动', () => {
  const urls = bareUrls([{ links: [{ url: DOI }, { url: 'https://www.test.gov.au/a/b.html' }] }, {}]);
  expect(mendUrls('See h t t ps : // d o i. org / 1 0.1016/j.te s t.2024.01.002. And more text.', urls)).toBe(`See ${DOI}. And more text.`);
  expect(mendUrls('At www.test.gov.au/a/ b.html, and www.test.gov.au here.', urls)).toBe('At www.test.gov.au/a/b.html, and www.test.gov.au here.');
});

test('双栏里，链接归盖住的那一条', () => {
  const ref = (x0, y, page = 0) => ({ lines: [{ page, y, size: 8, x0, x1: x0 + 200 }, { page, y: y - 10, size: 8, x0, x1: x0 + 200 }] });
  const [a, b, c, d] = [ref(50, 500), ref(50, 480), ref(300, 500), ref(50, 500, 1)];
  const at = (x0, y, url) => ({ x0, x1: x0 + 40, y0: y - 2, y1: y + 8, url });
  const found = linksOfRefs([a, b, c, d], [{ links: [at(200, 490, 'https://x.test/a'), at(60, 480, 'https://x.test/b'), at(310, 500, 'https://x.test/c'), at(60, 100, 'https://x.test/none')] }, {}]);
  expect([a, b, c, d].map((each) => found.get(each))).toEqual([['https://x.test/a'], ['https://x.test/b'], ['https://x.test/c'], undefined]);
});

describe('从 PDF 读起', () => {
  const line = (y, str) => ({ str, transform: [8, 0, 0, 8, 50, y], width: str.length * 4, height: 8, fontName: 'f' });
  const pdf = (getAnnotations) => ({ numPages: 1, getPage: async () => ({
    view: [0, 0, 600, 800], getViewport: () => ({ width: 600, height: 800 }), getAnnotations, commonObjs: { get: () => ({ name: 'Serif' }) }, getOperatorList: async () => ({ fnArray: [], argsArray: [] }),
    getTextContent: async () => ({ items: [line(700, 'References'), line(680, '1. Li E, Wang F. The first of the papers. J Test. 2024;1:2-9.'), line(668, '2. Wang F, Li E. The second of the papers. J Test. 2023;4:5-6.'), line(656, '3. Zhou G, Li E. The third of the papers. J Test. 2022;7:8-9.')] }),
  }) });
  const read = async (annotations) => layoutPdfText(await extractPages(pdf(annotations))).markdown;

  test('链接进到那条文献里；脚本、邮箱不要', async () => {
    const md = await read(async () => [{ subtype: 'Link', url: DOI, rect: [200, 666, 290, 676] }, { subtype: 'Link', url: 'mailto:a@x.test', rect: [60, 654, 90, 664] }, { subtype: 'Link', rect: [60, 678, 90, 688] }]);
    expect(md).toContain(`J Test. 2023;4:5-6. ${DOI}`);
    expect(md).toContain('[1] Li E, Wang F. The first of the papers. J Test. 2024;1:2-9.\n');
    expect(md).not.toContain('mailto');
  });

  test('读不出链接，文字照常', async () => {
    expect(await read(async () => { throw new Error('broken'); })).toContain('[2] Wang F, Li E. The second of the papers. J Test. 2023;4:5-6.');
  });
});
