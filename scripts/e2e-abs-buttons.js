/* eslint-env node */
// 摘要页按钮 e2e：干净 profile 加载 dist，把 arxiv.org/abs/2401.00001 路由到离线 fixture，其余请求一律拦下。
// 1. 点按钮、出进度和结果时，按钮不移位，320 宽也不横向滚动。
// 2. 设成「总是解析 PDF」并填了 Key 时，点一下就建任务：不打开新页面，也不再确认一次。
// 3. 作者撤回的论文：页面认得出来，复制出去的笔记开头写明。
// 运行：E2E_PLAYWRIGHT_DIR=… CHROME_PATH=… xvfb-run -a node scripts/e2e-abs-buttons.js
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

const PAPER = `<article class="ltx_document"><h1 class="ltx_title ltx_title_document">Withdrawn work</h1><section class="ltx_section"><h2 class="ltx_title">1 Intro</h2><div class="ltx_para"><p class="ltx_p">${'The body of the earlier version. '.repeat(40)}</p></div></section></article>`;

async function run(lang, storage, check) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-e2e-abs-'));
  const ctx = await chromium.launchPersistentContext(prof, {
    headless: false, executablePath: process.env.CHROME_PATH || undefined,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, `--lang=${lang}`],
  });
  try {
    await ctx.route(/^https?:/, (route) => (route.request().url() === ABS ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: FIXTURE }) : route.abort()));
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    await sw.evaluate(async ({ lang, sync = {}, local = {} }) => {
      await chrome.storage.sync.set({ language: lang, ...sync });
      await chrome.storage.local.set({ language: lang, ...local });
    }, { lang, ...storage });
    await new Promise((resolve) => { setTimeout(resolve, 1000); }); // 安装后的引导页先开完
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(ABS);
    await page.locator('#arxiv-md-strip #markdown').waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    const boxes = () => page.evaluate(() => [...document.getElementById('arxiv-md-strip').shadowRoot.querySelectorAll('.act')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width].map(Math.round); }));
    await check({ ctx, sw, page, boxes });
  } finally {
    await ctx.close();
    fs.rmSync(prof, { recursive: true, force: true });
  }
}

(async () => {
  for (const lang of ['en', 'zh']) {
    await run(lang, {}, async ({ page, boxes }) => {
      const before = await boxes();
      await page.click('#arxiv-md-strip #markdown');
      await page.locator('#arxiv-md-strip .card').waitFor({ timeout: 15000 });
      assert.deepEqual(await boxes(), before, `${lang}：出进度时按钮移位了`);
      await page.locator('#arxiv-md-strip .card:not([data-tone="working"])').waitFor({ timeout: 60000 });
      assert.deepEqual(await boxes(), before, `${lang}：出结果时按钮移位了`);
      for (const width of [375, 320]) {
        await page.setViewportSize({ width, height: 800 });
        const over = await page.evaluate(() => { const strip = document.getElementById('arxiv-md-strip').shadowRoot.querySelector('.strip'); return strip.scrollWidth - strip.clientWidth; });
        assert.ok(over <= 0, `${lang}@${width}：按钮超出 ${over}px`);
      }
    });
    // 正文一直下不来：能取消，说清没有保存，按钮马上能再用
    await run(lang, {}, async ({ ctx, sw, page }) => {
      await ctx.route(/\/html\/|ar5iv/, () => {});
      await page.click('#arxiv-md-strip #markdown');
      await page.locator('#arxiv-md-strip .card .cancel').click({ timeout: 15000 });
      await page.locator('#arxiv-md-strip .card:not([data-tone="working"])').waitFor({ timeout: 3000 });
      assert.match(await page.locator('#arxiv-md-strip .card').textContent(), /已取消，没有保存|Canceled, nothing was saved/);
      assert.equal(await page.locator('#arxiv-md-strip #markdown').isEnabled(), true);
      assert.equal((await sw.evaluate(() => chrome.downloads.search({}))).length, 0);
    });
    await run(lang, {}, async ({ ctx, sw, page }) => {
      await ctx.route(ABS, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: FIXTURE.replace('<div id="abs">', (m) => `${m}<span class="error">This paper has been withdrawn by A B</span>`) }));
      await ctx.route(/\/html\/2401\.00001/, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAPER }));
      await page.reload();
      await page.locator('#arxiv-md-strip #markdown').waitFor({ timeout: 15000 });
      const send = (message) => sw.evaluate(async ([url, m]) => chrome.tabs.sendMessage((await chrome.tabs.query({})).find((x) => x.url === url).id, m), [ABS, message]);
      assert.equal((await send({ type: 'PAGE_FACTS' })).withdrawn.reason, 'This paper has been withdrawn by A B');
      const copied = await send({ type: 'TRIGGER_CONVERSION', mode: 'copy', reply: true });
      assert.match(copied.markdown || JSON.stringify(copied), /status: withdrawn[\s\S]*# Withdrawn work\n\n> \*\*Withdrawn \/ 已撤稿\*\*/);
    });
    for (const provider of ['paddleocr', 'mineru']) {
      await run(lang, { sync: { conversionMode: 'always', pdfProvider: provider }, local: { providerKeys: { [provider]: 'fixture-not-a-real-key' } } }, async ({ ctx, sw, page }) => {
        const pages = ctx.pages().length;
        await page.click('#arxiv-md-strip #markdown');
        await page.waitForTimeout(3000);
        assert.equal(ctx.pages().length, pages, `${lang} ${provider}：打开了新页面`);
        const tasks = await sw.evaluate(async () => (await chrome.storage.local.get('mineruTasks')).mineruTasks || []);
        assert.equal(tasks.length, 1, `${lang} ${provider}：没有建任务`);
        assert.doesNotMatch(tasks[0].status, /^awaiting_/);
      });
    }
  }
  console.log('e2e abs buttons: PASS');
})().catch((e) => { console.error('e2e abs buttons: FAIL —', e.message); process.exit(1); });
