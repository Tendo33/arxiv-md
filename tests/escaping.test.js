import { parseHTML, Node } from 'linkedom';
import { preprocessAr5ivElements } from '../src/core/markdown/ar5iv-elements';

describe('escaping', () => {
  beforeAll(() => { global.Node = Node; });


  test('code listings keep angle-bracket text', () => {
    const { document } = parseHTML('<html><body><pre class="ltx_code">#include &lt;stdio.h&gt;</pre></body></html>');
    preprocessAr5ivElements(document);
    expect(document.querySelector('pre code').textContent).toBe('#include <stdio.h>');
  });
});
