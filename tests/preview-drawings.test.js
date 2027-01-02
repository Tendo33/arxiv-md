/** 预览页：示意图的链接换成图本身；取不到就留着链接 */
import { parseHTML } from 'linkedom';
import { showDrawings } from '../src/ui/preview/drawings';
import { localizeImages } from '@core/paper-images';

const PAGE = 'https://arxiv.org/html/2401.00001v2';
const link = (id, name = 'Diagram') => `<a href="${PAGE}#${id}">${name}</a>`;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="150.4" height="90" viewBox="0 0 150 90"></svg>';
const show = async (html, drawings) => {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const asked = [];
  await showDrawings(document.body, async (data) => { asked.push(data); return drawings && { success: true, drawings }; });
  return { body: document.body, asked };
};

test('图画出来，图里的字收进说明，编号留在右边', async () => {
  const { body, asked } = await show(`<p>${link('S1.pic1')} (in it: <math><mi>A</mi><mo>(</mo></math> · f(x) · <span class="keep"><math><mi>B</mi></math>)</span> (2.1)</p>`, { 'S1.pic1': [SVG] });
  expect(asked).toEqual([{ page: PAGE, ids: ['S1.pic1'] }]);
  const img = body.querySelector('a.drawing img');
  expect(img.getAttribute('alt')).toBe('Diagram: A( · f(x) · B');
  expect([img.getAttribute('width'), img.getAttribute('height')]).toEqual(['150', '90']);
  expect(img.getAttribute('src')).toBe(`data:image/svg+xml,${encodeURIComponent(SVG)}`);
  expect(body.querySelector('p').className).toBe('drawn');
  expect(body.querySelector('p').textContent.trim()).toBe('(2.1)');
  expect(body.querySelector('.tag').textContent).toBe('(2.1)');
});

test('句子中间的图留在句子里，后面的话一个字不少', async () => {
  const { body } = await show(`<p>It follows ${link('a')} (in it: g · f) of h satisfying ${link('b')}, as required (see above).</p>`, { a: [SVG], b: [SVG] });
  expect(body.textContent).toBe('It follows  of h satisfying , as required (see above).');
  expect(body.querySelectorAll('p.drawn')).toHaveLength(0);
  expect(body.querySelectorAll('img')).toHaveLength(2);
});

test('没取到、括号没配上、不是论文里的图：原样不动', async () => {
  const html = `<p>${link('a')} (in it: g · f)</p>`;
  expect((await show(html, null)).body.innerHTML).toBe(html);
  expect((await show(html, {})).body.innerHTML).toBe(html);
  expect((await show(`<p>${link('a')} (in it: g · f</p>`, { a: [SVG] })).body.textContent).toBe(' (in it: g · f');
  expect((await show('<p><a href="https://x.test/html/1#a">Diagram</a> <a href="https://arxiv.org/html/1#S2">Section 2</a></p>', { a: [SVG] })).asked).toEqual([]);
});

test('一条公式里有几张图：每处链接各放一张，存图片时也一样', async () => {
  const html = '<math id="m1"><svg width="10" height="5"><path d="M 0 0"></path></svg><mo>+</mo><svg width="20" height="5"><path d="M 1 1"></path></svg></math>';
  const { body } = await show(`<p>${link('m1')} ${link('m1')}</p>`, { m1: [SVG, SVG.replace('150.4', '20')] });
  expect(Array.from(body.querySelectorAll('img'), (img) => img.getAttribute('width'))).toEqual(['150', '20']);
  const fetchImpl = async () => ({ ok: true, text: async () => html });
  const saved = await localizeImages(`[Diagram](${PAGE}#m1) (in it: i) [Diagram](${PAGE}#m1) (in it: j)`, { fetchImpl });
  expect(saved.markdown).toBe('![Diagram](images/01-m1.svg) (in it: i) ![Diagram](images/01-m1-2.svg) (in it: j)');
  expect(saved.images).toHaveLength(2);
});
