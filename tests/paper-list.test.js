import { parseHTML } from 'linkedom';
import { paperListUrl, readPaperList } from '../src/core/paper-list';

const LIST = `<dl id="articles">
<dt><a href="/abs/2612.37633" title="Abstract">arXiv:2612.37633</a> [<a href="/pdf/2612.37633">pdf</a>, <a href="https://arxiv.org/html/2612.37633v1">html</a>]</dt>
<dd><div class="list-title"><span class="descriptor">Title:</span> Do LLM   Debaters Mention the Votes?</div><div class="list-authors"><a href="#">Yaroslav Rogoza</a>, <a href="#">Jane Doe</a></div></dd>
<dt><a href="/abs/hep-th/9711200">arXiv:hep-th/9711200</a> [<a href="/pdf/hep-th/9711200">pdf</a>]</dt>
<dd><div class="list-title"><span class="descriptor">Title:</span> The Large N Limit</div></dd>
<dt><a href="/abs/2612.37633">arXiv:2612.37633</a></dt><dd></dd></dl>`;
const SEARCH = `<li class="arxiv-result"><p class="list-title"><a href="https://arxiv.org/abs/2612.37755">arXiv:2612.37755</a> [<a href="https://arxiv.org/pdf/2612.37755">pdf</a>]</p>
<p class="title is-5">ConvNets Beat <span class="search-hit">Transformers</span></p><p class="authors"><span>Authors:</span> <a>Chaohao Yang</a>, <a>Anand Bhattad</a></p></li>`;
const read = (html) => readPaperList(parseHTML(`<html><body>${html}</body></html>`).document);

test('only arXiv listing, search and author pages count as lists', () => {
  expect(paperListUrl('https://arxiv.org/list/cs.CL/recent?skip=0#x')).toBe('https://arxiv.org/list/cs.CL/recent?skip=0');
  expect(paperListUrl('https://arxiv.org/search/?query=a&searchtype=all')).toBe('https://arxiv.org/search/?query=a&searchtype=all');
  expect(paperListUrl('https://arxiv.org/a/hinton_g_1')).toBeTruthy();
  for (const url of ['https://arxiv.org/abs/1706.03762', 'https://arxiv.org/', 'https://evil.example/list/cs.CL', 'http://arxiv.org/list/cs.CL', '', null]) expect(paperListUrl(url)).toBe('');
});

test('reads a listing page: titles, authors, missing HTML, no duplicates', () => {
  expect(read(LIST)).toEqual([
    { id: '2612.37633', title: 'Do LLM Debaters Mention the Votes?', authors: 'Yaroslav Rogoza, Jane Doe', noHtml: false },
    { id: 'hep-th/9711200', title: 'The Large N Limit', authors: '', noHtml: true },
  ]);
});

test('reads search results; HTML availability is unknown there', () => {
  expect(read(SEARCH)).toEqual([{ id: '2612.37755', title: 'ConvNets Beat Transformers', authors: 'Chaohao Yang, Anand Bhattad', noHtml: false }]);
});

test('reads an author page, where every entry is wrapped in a div', () => {
  expect(read('<dl><div class="mathjax"><dt><a href="/abs/1305.1476">arXiv:1305.1476</a></dt><dd><div class="list-title mathjax">Title: One</div></dd></div><div class="mathjax"><dt><a href="/abs/1003.1345">arXiv:1003.1345</a></dt><dd><div class="list-title mathjax">Title: Two</div></dd></div></dl>')
    .map(({ id, title }) => [id, title])).toEqual([['1305.1476', 'One'], ['1003.1345', 'Two']]);
  // 整页都没列 HTML：不能断定这些论文没有
  expect(read('<dl><dt><a href="/abs/1305.1476">arXiv:1305.1476</a> [<a href="/pdf/1305.1476">pdf</a>]</dt><dd></dd></dl>')[0].noHtml).toBe(false);
});
