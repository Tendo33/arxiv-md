/** 作者撤回的论文：认得出来，笔记开头写明；没撤回的不误报 */
import { parseHTML } from 'linkedom';
import { arxivApiUrl, parseArxivAtom } from '@core/arxiv-api';
import { convertPaperHtml } from '@core/converter/paper-markdown';
import { pdfTextNote } from '@core/converter/pdf-text-note';
import { withdrawnOnPage } from '@core/metadata-extractor';
import { buildAbstractFallbackMarkdown } from '@core/paper-export';
import { isMissingPaper } from '@core/pdf-address';
import { withdrawnFrom, withdrawnLine } from '@core/withdrawn';

const entry = (id, comment, summary = 'We study things.') => `<entry><id>http://arxiv.org/abs/${id}</id><title>T ${id}</title><published>2026-12-01T00:00:00Z</published><summary>${summary}</summary><author><name>A B</name></author>${comment ? `<arxiv:comment>${comment}</arxiv:comment>` : ''}</entry>`;
const feed = (...entries) => `<feed><id>https://arxiv.org/api/x</id>${entries.join('')}</feed>`;
const page = (html) => parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;

test.each([
  ['Withdrawn by the author due to overstated claims', true],
  ['This paper has been withdrawn by the authors because of an error in Lemma 2.', true],
  ['The manuscript was withdrawn', true],
  ['This submission has been temporarily withdrawn', true],
  ['12 pages. Replaces the withdrawn paper 1234.5678', false],
  ['Withdrawn papers are studied in Section 2', false],
  ['We examine why papers are withdrawn', false],
  ['', false],
])('%s → %s', (text, yes) => { expect(Boolean(withdrawnFrom(text))).toBe(yes); });

test('a version in the address: the latest one is asked for too, and only it says the paper is withdrawn', () => {
  expect(arxivApiUrl('2612.40897v1')).toMatch(/id_list=2612\.40897v1,2612\.40897$/);
  expect(arxivApiUrl('2612.40897')).toMatch(/id_list=2612\.40897$/);
  const meta = parseArxivAtom(feed(entry('2612.40897v2', 'Withdrawn by the author'), entry('2612.40897v1', '8 pages')), '2612.40897v1');
  expect(meta).toMatchObject({ title: 'T 2612.40897v1', withdrawn: { reason: 'Withdrawn by the author' } });
  expect(parseArxivAtom(feed(entry('1706.03762v7', '15 pages')))).not.toHaveProperty('withdrawn');
  expect(parseArxivAtom(feed(entry('0704.0001v3', '', 'This paper has been withdrawn by the author.'))).withdrawn.reason).toMatch(/^This paper/);
});

test('abstract page: the notice, the comment or the submission history is enough', () => {
  expect(withdrawnOnPage(page('<div id="abs"><span class="error">This paper has been withdrawn by A B</span><table><td class="tablecell comments mathjax">Withdrawn because of a flaw</td></table></div>'))).toEqual({ withdrawn: { reason: 'Withdrawn because of a flaw' } });
  expect(withdrawnOnPage(page('<div id="abs"><span class="error">This paper has been withdrawn by A B</span></div>')).withdrawn.reason).toBe('This paper has been withdrawn by A B');
  expect(withdrawnOnPage(page('<div class="submission-history"><b>[v2]</b> <em>(withdrawn)</em></div>'))).toEqual({ withdrawn: { reason: '' } });
  expect(withdrawnOnPage(page('<td class="comments">15 pages</td><div class="submission-history">[v1]</div>'))).toEqual({});
});

test('every way to a note says it under the title, and the properties carry it', () => {
  const withdrawn = { reason: 'Withdrawn: see *erratum* $x$' };
  const info = { arxivId: '2612.40897v1', title: 'T', authors: ['A B'], year: 2026, abstract: 'Short.', withdrawn };
  const html = '<article class="ltx_document"><h1 class="ltx_title ltx_title_document">T</h1><section class="ltx_section"><h2 class="ltx_title">1 Intro</h2><div class="ltx_para"><p class="ltx_p">Body text of the paper that is long enough to keep.</p></div></section></article>';
  const notes = [
    convertPaperHtml({ html, arxivId: info.arxivId, source: 'arxiv-html', pageUrl: 'https://arxiv.org/html/2612.40897v1', paperInfo: info }).markdown,
    pdfTextNote({ markdown: 'Body', pages: 1, read: 1 }, { paperInfo: info, pdfUrl: 'https://arxiv.org/pdf/2612.40897', includeMetadata: true }),
    buildAbstractFallbackMarkdown(info).content,
  ];
  for (const note of notes) {
    expect(note).toMatch(/^---\n[\s\S]*\nstatus: withdrawn\n[\s\S]*?---\n/);
    expect(note).toContain(`# T\n\n${withdrawnLine(withdrawn, info.arxivId)}\n`);
    expect(note).toContain('see \\*erratum\\* \\$x\\$.” <https://arxiv.org/abs/2612.40897>');
  }
  const plain = convertPaperHtml({ html, arxivId: '1', source: 'arxiv-html', pageUrl: 'https://arxiv.org/html/1', paperInfo: { ...info, withdrawn: undefined } }).markdown;
  expect(plain).not.toMatch(/withdrawn/i);
});

test('a number arXiv does not know', () => {
  expect(isMissingPaper('[2612.99999] Article not found')).toBe(true);
  expect(isMissingPaper('[2612.00001] When an article is not found')).toBe(false);
});
