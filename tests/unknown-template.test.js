import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert.js';

const error = (name) => `<span class="ltx_ERROR undefined">${name}</span>`;
const convert = (body, options = { assetPageUrl: 'https://arxiv.org/html/2612.48325v2' }) => {
  const { document } = parseHTML(`<html><body><article class="ltx_document"><h1 class="ltx_title ltx_title_document">A Long Title: And More</h1>${body}</article></body></html>`);
  return convertAr5ivDocument(document, options);
};

describe('commands arXiv could not convert', () => {
  const figure = `<figure class="ltx_figure">${error('\\includegraphics')}<br class="ltx_break"><p class="ltx_p ltx_align_center">[width=]figures/fig1_framework.pdf</p><figcaption class="ltx_caption"><span class="ltx_tag">Fig. 1: </span>Overview.</figcaption></figure>`;

  test('says which figure is missing and links the PDF', () => {
    const md = convert(figure);
    expect(md).toContain('[Figure missing from the web version: fig1\\_framework.pdf (see the PDF)](https://arxiv.org/pdf/2612.48325v2)');
    expect(md).not.toContain('width=');
    expect(md).toContain('Overview.');
  });

  test('still says so without a page address', () => {
    const md = convert(figure, {});
    expect(md).toMatch(/[_*]Figure missing from the web version: fig1\\_framework\.pdf[_*]/);
    expect(md).not.toContain('arxiv.org/pdf');
  });

  test('leaves other text after the command alone', () => {
    expect(convert(`<div class="ltx_para"><p class="ltx_p">See ${error('\\includegraphics')} the plot of results.</p></div>`)).toContain('the plot of results.');
  });

  test('sets names, affiliations and the footnote apart', () => {
    const md = convert(`<div class="ltx_para">${error('\\addauthor')}<p class="ltx_p">Zhiruo Zhou1,2,eq
${error('\\addauthor')}Zelin Li1,eq,corr
${error('\\addauthorbreak')}Houde Liu2,corr
${error('\\addaffiliation')}1Tsinghua University
${error('\\addaffiliationbreak')}2Wuhan University of Technology
${error('\\firstcolumnfootnote')}<sup class="ltx_sup">*</sup>Equal contribution.</p></div>`);
    expect(md).toContain('Zhiruo Zhou (1, 2, \\*), Zelin Li (1, \\*, †), Houde Liu (2, †)\n\n1 Tsinghua University; 2 Wuhan University of Technology\n\n');
    expect(md).toMatch(/\n\S*\*\S*Equal contribution\./);
  });

  test('reads word codes only when the page defines them', () => {
    const md = convert(`<div class="ltx_para">${error('\\addauthor')}<p class="ltx_p">Libing Wucorresponding
${error('\\addauthor')}Xinhai Yanwhu
${error('\\addauthor')}Ana Marques
${error('\\addaffiliation')}whuWuhan University, China</p></div>`);
    expect(md).toContain('Libing Wu (†), Xinhai Yan, Ana Marques\n\nWuhan University, China');
  });

  test('gives theorems, proofs and assumptions their name back', () => {
    const md = convert(`<div class="ltx_para">${error('{theorem}')}<p class="ltx_p">Every set is small.</p></div>
<div class="ltx_para">${error('{assumption}')}<p class="ltx_p">[Smoothness] The loss is smooth.</p></div>
<div class="ltx_para"><p class="ltx_p">We conclude. ${error('{corollary}')} Nothing is large.</p></div>`);
    expect(md).toContain('**Theorem.** Every set is small.');
    expect(md).toContain('**Assumption (Smoothness).** The loss is smooth.');
    expect(md).toMatch(/We conclude\.\s*\n\n\*\*Corollary\.\*\* Nothing is large\./);
  });

  test('splits JEL codes from keywords and drops the running head', () => {
    const md = convert(`<div class="ltx_para">${error('\\shortTitle')}<p class="ltx_p">A Long Title
${error('\\JEL')}D63; L92
${error('\\Keywords')}Pricing; Railways</p></div>`);
    expect(md).toMatch(/\*\*JEL\.\*\* D63; L92\s*\n\n\*\*Keywords\.\*\* Pricing; Railways/);
    expect(md).not.toMatch(/^A Long Title$/m);
  });
});
