/* eslint-env node */
// 没有 HTML 版的论文，提问和保存时读 PDF 里的文字：真浏览器里走一遍 后台 → 隐藏页 → pdf.js → 页面卡片。
// 下载故意慢 1.5 秒，好在中途点「取消」。
// 隐藏页的请求不一定拦得到，所以在 dist 的副本里给它换一个只会给本地 PDF 的 fetch；别的代码都是原样。
// 运行：E2E_PLAYWRIGHT_DIR=… CHROME_PATH=… xvfb-run -a node scripts/e2e-pdf-text.js
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');

const root = path.resolve(__dirname, '..');
const dist = process.env.E2E_DIST || path.join(root, 'dist');
const { chromium } = createRequire(path.join(process.env.E2E_PLAYWRIGHT_DIR || root, 'package.json'))('playwright');
const ABS = 'https://arxiv.org/abs/2401.00001';
const FIXTURE = fs.readFileSync(path.join(root, 'tests/fixtures/abs/abs-2401.00001.html'), 'utf8');
const PAGES = 40;

// 文献没有编号，正文里写作者和年份
const REFS = ['Brown, A., and Fox, B. (2018). How foxes jump over dogs that sleep. | J. Foxes 1, 1-9.', 'Dog, C. (2019). Sleeping while being jumped over by others. | J. Dogs 2, 10-19.', 'Hound, D., Lazy, E., and Quick, F. (2020). Three authors on the same old dog. | J. Dogs 3, 20-29.', 'Jump, G. (2021). The height of a jump and what it takes. | J. Foxes 4, 30-39.', 'Over, H., and Under, I. (2022). Over and under the lazy animals. | J. Foxes 5, 40-49.', 'Zebra, J. (2023). An animal that does not jump at all. | J. Zebras 6, 50-59.'];

/** 有文字层的 PDF；lines 为 0 就像扫描版 */
function makePdf(lines) {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  const kids = [];
  for (let p = 1; p <= PAGES; p += 1) {
    const body = Array.from({ length: lines }, (_, l) => `(Page ${p} line ${l} the quick brown fox jumps over the lazy dog${p === 2 && l === 3 ? ' \\(Hound et al., 2020\\)' : ''}) Tj T*`).join('\n');
    const text = lines && p === PAGES ? `/F1 16 Tf (References) Tj 12 -11 Td /F1 10 Tf\n${REFS.flatMap((ref) => ref.split(' | ').map((line, i) => `${i ? '12 -11' : '-12 -11'} Td (${line.replace(/[()]/g, '\\$&')}) Tj`)).join('\n')}` : body;
    // 第一页末尾有一张表：存下来应该还是一张表，写明在第几页
    const table = lines && p === 1 ? [['Table 1. Scores of the fox.'], ['Model', 'Dev', 'Test'], ['Small', '84.6', '83.4'], ['Large', '86.7', '85.9']].flatMap((row, y) => row.map((cell, x) => `BT /F1 9 Tf ${72 + x * 120} ${270 - y * 13} Td (${cell}) Tj ET`)).join('\n') : '';
    const stream = `BT /F1 10 Tf 72 740 Td 11 TL\n${text}\nET\n${table}`;
    objs.push(`<</Length ${stream.length}>>stream\n${stream}\nendstream`);
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${objs.length} 0 R>>`);
    kids.push(`${objs.length} 0 R`);
  }
  objs[1] = `<</Type/Pages/Count ${PAGES}/Kids[${kids.join(' ')}]>>`;
  let out = '%PDF-1.4\n';
  const at = objs.map((obj, i) => { const start = out.length; out += `${i + 1} 0 obj${obj}endobj\n`; return start; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function patchedDist(pdf) {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-e2e-dist-'));
  fs.cpSync(dist, copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'e2e-paper.pdf'), pdf);
  fs.writeFileSync(path.join(copy, 'e2e-fetch.js'), `const real = fetch; globalThis.fetch = (url, init) => (String(url).startsWith('https://arxiv.org/pdf/') ? new Promise((resolve) => { setTimeout(resolve, 1500); }).then(() => real('e2e-paper.pdf', init)) : Promise.reject(new TypeError('blocked')));`);
  const page = path.join(copy, 'offscreen.html');
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('<script', '<script src="e2e-fetch.js"></script>\n  <script'));
  return copy;
}

async function run(lang, pdf, check) {
  const copy = patchedDist(pdf);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-e2e-pdf-'));
  const ctx = await chromium.launchPersistentContext(prof, {
    headless: false, executablePath: process.env.CHROME_PATH || undefined,
    args: [`--disable-extensions-except=${copy}`, `--load-extension=${copy}`, `--lang=${lang}`],
  });
  try {
    await ctx.route(/^https?:/, (route) => {
      const url = route.request().url();
      if (url === ABS) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: FIXTURE });
      if (/\/html\/|ar5iv/.test(url)) return route.fulfill({ status: 404, contentType: 'text/html', body: '<p>No HTML</p>' });
      return route.abort();
    });
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    await sw.evaluate(async (language) => {
      await chrome.storage.sync.set({ language });
      await chrome.storage.local.set({ language, askSite: 'claude' });
      globalThis.e2eOpened = [];
      chrome.tabs.create = async ({ url }) => { globalThis.e2eOpened.push(url); return { id: 1 }; }; // 不打开真的 AI 网站
    }, lang);
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
    const page = await ctx.newPage();
    await page.goto(ABS);
    const strip = page.locator('#arxiv-md-strip');
    await strip.locator('#markdown').waitFor({ timeout: 15000 });
    await strip.locator('.about:not(:empty)').waitFor({ timeout: 15000 });
    assert.match(await strip.locator('.about').textContent(), /只有 PDF|only has a PDF/);
    await check({
      strip,
      async preview() {
        const tab = await sw.evaluate(async (url) => (await chrome.tabs.query({})).find((x) => x.url === url)?.id, page.url());
        const view = await ctx.newPage();
        await view.goto(`chrome-extension://${new URL(sw.url()).host}/preview.html?tab=${tab}&url=${encodeURIComponent(page.url())}`);
        return view;
      },
      opened: () => sw.evaluate(() => globalThis.e2eOpened), files: () => sw.evaluate(async () => (await chrome.downloads.search({})).length),
      text: async () => fs.readFileSync(await sw.evaluate(async () => (await chrome.downloads.search({}))[0].filename), 'utf8'),
    });
  } finally {
    await ctx.close();
    fs.rmSync(prof, { recursive: true, force: true });
    fs.rmSync(copy, { recursive: true, force: true });
  }
}

(async () => {
  for (const lang of ['zh', 'en']) {
    await run(lang, makePdf(40), async ({ strip, preview, opened, files, text }) => {
      const ask = strip.locator('[data-ask="core"]');
      const settled = strip.locator('.card:not([data-tone="working"])');
      // 读到一半取消：什么也没复制，还能再问
      await ask.click();
      await strip.locator('.card .cancel').click({ timeout: 15000 });
      await settled.waitFor({ timeout: 3000 });
      assert.match(await strip.locator('.card').textContent(), /已取消|Canceled/);
      await ask.click();
      await strip.locator('.card[data-tone="good"]').waitFor({ timeout: 60000 });
      assert.match(await strip.locator('.card').textContent(), lang === 'zh' ? /问题和 PDF 文字已复制.*共 40 页/ : /Question and PDF text copied.*40 pages/);
      assert.deepEqual(await strip.locator('.card .steps li').allTextContents(), lang === 'zh' ? ['粘贴文字', '下载 PDF', '拖进聊天框'] : ['Paste', 'Save the PDF', 'Drag it to chat']); // 要自己动手的，按顺序列出来
      assert.match(await strip.locator('.ask-top .ask-then').textContent(), lang === 'zh' ? /再粘贴/ : /then paste/);
      assert.deepEqual(await opened(), [], `${lang}：还没说清楚就打开了 AI 网站`);
      await strip.locator('.card .does .main').click();
      for (let i = 0; i < 50 && !(await opened()).length; i += 1) await new Promise((resolve) => { setTimeout(resolve, 100); });
      assert.deepEqual((await opened()).map((url) => new URL(url).hostname), ['claude.ai']);
      assert.equal(await files(), 0, `${lang}：提问时存了文件`);
      // 保存：同一份文字存成一个 Markdown 文件，卡片写明来自 PDF
      await strip.locator('#markdown').click();
      await strip.locator('.card[data-tone="good"]', { hasText: lang === 'zh' ? '已保存 PDF 里的文字' : 'Saved the text of the PDF' }).waitFor({ timeout: 60000 });
      assert.match(await strip.locator('.card').textContent(), /\.md.*40/);
      assert.equal(await files(), 1, `${lang}：没有存下 Markdown`);
      const saved = await text();
      assert.ok(saved.includes('> **Table 1** (PDF p. 1) Scores of the fox.\n\n| Model | Dev | Test |\n| --- | --- | --- |\n| Small | 84.6 | 83.4 |'), `${lang}：PDF 里的表格没有还原：${saved.slice(saved.indexOf('Scores') - 60, saved.indexOf('Scores') + 200)}`);
      // 预览页：PDF 的文字不算缺，旁边列出要问公式、图表时怎么带上 PDF；选了问题就能一起打开
      const view = await preview();
      await view.locator('#status.is-info .steps li').first().waitFor({ timeout: 60000 });
      assert.equal(await view.locator('#status .steps li').count(), 3);
      assert.match(await view.locator('#open-files').textContent(), lang === 'zh' ? /^打开 PDF$/ : /^Open the PDF$/);
      // 点「Hound et al., 2020」，就地看到那条文献
      const cite = view.locator('article section a.cite', { hasText: 'Hound et al., 2020' });
      await cite.click({ timeout: 20000 });
      const cited = view.locator('article .cited');
      await cited.waitFor({ state: 'visible', timeout: 5000 });
      assert.match(await cited.textContent(), /^Hound, D\., Lazy, E\., and Quick, F\. \(2020\)/);
      await view.keyboard.press('Escape');
      await cited.waitFor({ state: 'hidden', timeout: 5000 });
      await view.locator('[data-ask="core"]').click();
      await view.locator('#open-files', { hasText: lang === 'zh' ? '复制并打开 Claude 和 PDF' : 'Copy and open Claude and the PDF' }).waitFor({ timeout: 5000 });
      // 复制并打开以后，同一个按钮只再复制，不多开一个标签页
      await view.evaluate(() => { window.tabs = []; chrome.tabs.create = async ({ url }) => { window.tabs.push(url); return { id: 1 }; }; navigator.clipboard.writeText = async () => {}; navigator.clipboard.write = async () => {}; });
      await view.click('#copy');
      await view.locator('#copy', { hasText: lang === 'zh' ? '再复制一次' : 'Copy again' }).waitFor({ timeout: 5000 });
      await view.click('#copy');
      await view.locator('#status.is-good').waitFor({ timeout: 5000 });
      assert.deepEqual(await view.evaluate(() => window.tabs.map((url) => new URL(url).hostname)), ['claude.ai']);
      await view.close();
    });
  }
  await run('zh', makePdf(0), async ({ strip, opened, files }) => {
    // 扫描版：保存时说清原因，不留空文件
    await strip.locator('#markdown').click();
    await strip.locator('.card', { hasText: '扫描版' }).waitFor({ timeout: 60000 });
    assert.equal(await files(), 0, '扫描版也存了文件');
    await strip.locator('[data-ask="core"]').click();
    await strip.locator('.card[data-tone="warn"]').waitFor({ timeout: 60000 });
    assert.match(await strip.locator('.card').textContent(), /扫描版/);
    await strip.locator('.card .does .main').click();
    await strip.locator('.card[data-tone="good"]').waitFor({ timeout: 5000 });
    assert.deepEqual((await opened()).map((url) => new URL(url).hostname).sort(), ['arxiv.org', 'claude.ai']);
  });
  console.log('e2e pdf text: PASS');
})().catch((e) => { console.error('e2e pdf text: FAIL —', e.message); process.exit(1); });
