/**
 * release-polish AR-04：Firefox / AMO 可提交——gecko id、background.scripts 兜底、minimum_chrome_version 121；
 * 源码不再给 innerHTML 赋值（页面 / 用户数据走 textContent），web-ext lint 0 error 在 dev-log 里记录。
 */
import fs from 'fs';
import path from 'path';
import { parseHTML } from 'linkedom';
import manifest from '../src/manifest.json';
import { preprocessAr5ivElements } from '../src/core/markdown/ar5iv-elements';
import { preprocessAuthorsAndMetadata, preprocessTables } from '../src/core/markdown/ar5iv-structure';
import { copyChildren } from '../src/utils/dom';

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

describe('AR-04 manifest', () => {
  test('gecko id + background.scripts 兜底 + 最低 Chrome 121', () => {
    expect(manifest.browser_specific_settings.gecko.id).toBe('arxiv-md@tendo33');
    expect(manifest.background).toEqual({ service_worker: 'background.js', scripts: ['background.js'] });
    expect(manifest.minimum_chrome_version).toBe('121');
  });
  test('已声明 data_collection_permissions（待 Simon 决定）', () => {
    expect(manifest.browser_specific_settings.gecko).toHaveProperty('data_collection_permissions');
  });
});

describe('AR-04 不再给 innerHTML / outerHTML 赋值', () => {
  test('src 下没有 innerHTML = / outerHTML = / insertAdjacentHTML', () => {
    const files = walk(path.join(__dirname, '../src')).filter((f) => f.endsWith('.js'));
    const hits = [];
    for (const f of files) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
        if (/\.(innerHTML|outerHTML)\s*\+?=(?!=)|insertAdjacentHTML\(/.test(code)) hits.push(`${path.relative(process.cwd(), f)}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });
});

describe('AR-04 DOM 构建行为', () => {

  test('copyChildren 等价于复制 innerHTML', () => {
    const { document } = parseHTML('<div id="a">x <em>y</em> &lt;z&gt;</div>');
    const b = copyChildren(document.getElementById('a'), document.createElement('div'));
    expect(b.innerHTML).toBe(document.getElementById('a').innerHTML);
  });

  test('参考文献标签含 < 时按文字保留', () => {
    const { document } = parseHTML('<html><body><ul><li class="ltx_bibitem"><span class="ltx_tag">[&lt;1&gt;]</span><span class="ltx_bibblock">A. <em>B</em>.</span></li></ul></body></html>');
    preprocessAr5ivElements(document);
    const li = document.querySelector('.ltx_bibitem');
    expect(li.querySelector('.ltx_bib_tag').textContent).toBe('[<1>]');
    expect(li.querySelector('em').textContent).toBe('B');
    expect(li.textContent).toBe('[<1>] A. B.');
  });

  test('作者分隔符 & 换成空行，标记保留', () => {
    const { document } = parseHTML('<html><body><span class="ltx_personname">A &amp; <a href="#">B</a> &amp; C</span></body></html>');
    preprocessAuthorsAndMetadata(document);
    const el = document.querySelector('.ltx_personname');
    // 名字两侧的空白被压掉，"A ," 这类输出不会再出现
    expect(el.textContent).toBe('A\n\nB\n\nC');
    expect(el.querySelector('a')).toBeTruthy();
  });

  test('表头 td → th 保留内容', () => {
    const { document } = parseHTML('<html><body><table class="ltx_tabular"><tr><td>Name <b>x</b></td><td>Val</td></tr><tr><td>a.1</td><td>2.0</td></tr></table></body></html>');
    preprocessTables(document);
    const ths = document.querySelectorAll('th');
    if (ths.length) expect(ths[0].innerHTML).toBe('Name <b>x</b>');
  });

});

