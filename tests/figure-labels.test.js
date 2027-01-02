// 图的说明写出是哪张图，而不是每张都写「figure」
import { parseHTML } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert.js';

const img = (src, alt = 'Refer to caption') => `<img src="2501.00001v1/${src}" class="ltx_graphics" alt="${alt}">`;
const caption = (tag) => `<figcaption class="ltx_caption"><span class="ltx_tag ltx_tag_figure">${tag}</span>Words.</figcaption>`;
const figure = (inner) => `<figure class="ltx_figure">${inner}</figure>`;
const convert = (body) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article class="ltx_document"><section class="ltx_section">${body}</section></article></body></html>`).document, { assetPageUrl: 'https://arxiv.org/html/2501.00001v1' });
const labels = (body) => Array.from(convert(body).matchAll(/!\[([^\]]*)\]\(|<img[^>]*alt="([^"]*)"/g), (m) => m[1] ?? m[2]);

test.each([
  ['a plain figure', figure(img('x1.png') + caption('Figure 1: ')), ['Figure 1']],
  ['panels without a caption', figure(figure(img('a.png')) + figure(img('b.png')) + caption('Figure 2: ')), ['Figure 2', 'Figure 2']],
  ['lettered panels', figure(figure(img('a.png') + caption('(a) ')) + figure(img('b.png') + caption('(b) ')) + caption('Fig. 3. ')), ['Fig. 3 (a)', 'Fig. 3 (b)']],
  ['panels with a number of their own', figure(figure(img('a.png') + caption('Figure 4: ')) + figure(img('b.png') + caption('Figure 5: '))), ['Figure 4', 'Figure 5']],
  ['pictures in a table', figure(`<table class="ltx_tabular"><tbody><tr><td>${img('a.png')}</td><td>${img('b.png')}</td></tr></tbody></table>${caption('Figure 6: ')}`), ['Figure 6', 'Figure 6']],
  ['embedded drawings', figure('<object type="image/svg+xml" data="2501.00001v1/c.svg"></object>' + caption('Figure 7: ')), ['Figure 7']],
  ['captions in the row below', figure(`${img('a.png')}${img('b.png')}${figure(caption('Fig. 8: '))}${figure(caption('Fig. 9: '))}`), ['Fig. 8', 'Fig. 9']],
  ['a caption apart from its picture', `<div class="ltx_para">${img('teaser.png', '[Uncaptioned image]')}</div> ${figure(caption('Figure 1: '))}`, ['Figure 1']],
])('%s', (_, body, expected) => expect(labels(body)).toEqual(expected));

test('does not take the number of a figure that has its own picture, or that follows text', () => {
  expect(labels(`<div class="ltx_para">${img('uni_logo.png')}</div>${figure(img('a.png') + caption('Figure 1: '))}`)).toEqual(['uni logo', 'Figure 1']);
  expect(labels(`<div class="ltx_para">${img('uni_logo.png')}<p class="ltx_p">Text.</p></div>${figure(caption('Figure 1: '))}`)).toEqual(['uni logo']);
});

test('keeps what the authors wrote, and says “image” when nothing is known', () => {
  expect(labels(figure(img('a.png', 'A bar chart.') + caption('Figure 1: ')))).toEqual(['A bar chart.']);
  expect(labels(`<div class="ltx_para">${img('x12.png')}</div>`)).toEqual(['image']);
});
