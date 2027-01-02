import { parseHTML } from 'linkedom';
import { isBlockFormula } from '../src/core/markdown/ar5iv-math';

const formulas = (html) => Array.from(parseHTML(`<!doctype html><html><body>${html}</body></html>`).document.querySelectorAll('math'));
const M = '<math display="inline"><mi>x</mi></math>';
const TALL = '\\displaystyle x';

describe('公式在不在句子里', () => {
  test('旁边有字就是句子里的，不管字在前、在后还是在别的标签里', () => {
    for (const html of [`<p>word ${M}</p>`, `<p>${M} word</p>`, `<p>${M}<span><em>词</em></span></p>`]) {
      expect(isBlockFormula(formulas(html)[0], TALL)).toBe(false);
    }
  });
  test('只有标点、别的公式、已换成占位符的公式和注释时，不算句子', () => {
    for (const html of [`<p>${M}.</p>`, `<p>${M}, ${M}</p>`, `<p>MATHINLINESTART12MATHINLINEEND ${M}</p>`, `<p><!-- word -->${M}</p>`]) {
      expect(isBlockFormula(formulas(html)[0], TALL)).toBe(true);
    }
  });
  test('一段里公式再多，也不为每条公式复制整段', () => {
    const all = formulas(`<p>word ${M.repeat(300)}</p>`);
    const block = all[0].parentElement;
    block.cloneNode = () => { throw new Error('copied'); };
    expect(all.every((math) => !isBlockFormula(math, TALL))).toBe(true);
  });
});
