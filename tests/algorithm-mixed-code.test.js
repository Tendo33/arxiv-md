// 算法框里代码和普通步骤可以混排，也可以有几段代码，一行都不能少
import { parseHTML, Node } from 'linkedom';
import { convertAr5ivDocument } from '../src/core/markdown/markdown-convert';

beforeAll(() => { global.Node = Node; });
const conv = (body) => convertAr5ivDocument(parseHTML(`<!doctype html><html><body><article><figure class="ltx_float ltx_float_algorithm"><figcaption>Algorithm 1 X</figcaption>${body}</figure></article></body></html>`).document);
const line = (text) => `<div class="ltx_listingline">${text}</div>`;
const code = (...lines) => `<div class="ltx_listing ltx_lstlisting">${lines.map(line).join('')}</div>`;
const steps = (...lines) => `<div class="ltx_listing">${lines.map(line).join('')}</div>`;

describe('算法框', () => {
  test.each([
    ['两段代码', code('def client():', '  send()') + code('def server():', '  recv()'), 'def client():\n  send()\ndef server():\n  recv()'],
    ['步骤加代码', steps('Require: data') + code('a = 1', '  b = 2') + steps('Ensure: model'), 'Require: data\na = 1\n  b = 2\nEnsure: model'],
    ['步骤里有一小段行内代码', steps('Load with <code class="ltx_lstlisting">load()</code>', 'update'), 'Load with load()\nupdate'],
  ])('%s', (_name, body, expected) => {
    expect(conv(body)).toContain(`\n${expected}\n`);
  });
});
