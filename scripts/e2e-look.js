/* eslint-env node */
// 弹窗和设置页 e2e：干净 profile 加载 dist，全部离线。中英文、深浅色都看：
// 1. 弹窗不超过 600px 高，不横向滚动，出了任务和记录也一样；键盘走到的控件都有看得见的焦点；
// 2. 设置每个分区在 1440 / 390 / 320 宽都不横向滚动；
// 3. 点一下就换 PDF 服务并存好，不碰 chrome.permissions。
// 运行：E2E_PLAYWRIGHT_DIR=… CHROME_PATH=… xvfb-run -a node scripts/e2e-look.js
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');

const root = path.resolve(__dirname, '..');
const dist = process.env.E2E_DIST || path.join(root, 'dist');
const { chromium } = createRequire(path.join(process.env.E2E_PLAYWRIGHT_DIR || root, 'package.json'))('playwright');
const TAB = { id: 1, index: 0, url: 'https://arxiv.org/abs/1706.03762', title: '[1706.03762] Attention Is All You Need' };

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-e2e-look-'));
  const ctx = await chromium.launchPersistentContext(prof, {
    headless: false, executablePath: process.env.CHROME_PATH || undefined,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  let code = 1;
  try {
    await ctx.route(/^https?:/, (route) => route.abort());
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    const base = `chrome-extension://${new URL(sw.url()).host}`;
    const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const lang of ['zh', 'en']) {
      for (const theme of ['light', 'dark']) {
        const at = `${lang} ${theme}`;
        await sw.evaluate(async ({ lang, theme }) => {
          const now = Date.now();
          const task = (id, status, extra) => ({ id, status, progress: 40, createdAt: now - 90e3, provider: 'mineru', paperInfo: { arxivId: '1810.04805', title: 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding' }, ...extra });
          await chrome.storage.sync.set({ language: lang, themePreference: theme, pdfProvider: 'mineru' });
          await chrome.storage.local.set({ mineruTasks: [task('a', 'failed', { errorCode: 'QUOTA_EXCEEDED', error: 'raw' }), task('b', 'completed', { progress: 100, zipUrl: 'https://example.com/a.zip' })] });
        }, { lang, theme });

        const popup = await ctx.newPage();
        const errors = [];
        popup.on('pageerror', (e) => errors.push(e.message));
        await popup.addInitScript((tab) => { const real = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async (q) => (q && q.active ? [tab] : real(q)); }, TAB);
        await popup.setViewportSize({ width: 360, height: 600 });
        await popup.goto(`${base}/popup.html`);
        await popup.waitForSelector('#save');
        await popup.waitForSelector('#tasks li');
        await popup.waitForTimeout(500);
        const height = await popup.evaluate(() => document.body.getBoundingClientRect().height);
        assert.ok(height <= 600, `${at}：弹窗高 ${height}px`);
        assert.ok(await sideways(popup) <= 0, `${at}：弹窗横向滚动`);
        for (let i = 0; i < 12; i += 1) {
          await popup.keyboard.press('Tab');
          const seen = await popup.evaluate(() => {
            const el = document.activeElement;
            if (el === document.body) return true;
            const shown = [el, el.parentElement].some((x) => { const s = getComputedStyle(x); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || s.boxShadow !== 'none'; });
            return shown || el.outerHTML.slice(0, 120);
          });
          assert.equal(seen, true, `${at}：看不到焦点`);
        }
        assert.deepEqual(errors, []);
        await popup.close();

        const settings = await ctx.newPage();
        await settings.addInitScript(() => {
          window.asked = [];
          for (const name of ['request', 'contains', 'remove']) try { chrome.permissions[name] = async () => { window.asked.push(name); return false; }; } catch { /* 只读时忽略 */ }
        });
        await settings.goto(`${base}/settings.html`);
        await settings.waitForSelector('[data-tab]');
        const tabs = await settings.locator('[data-tab]').evaluateAll((all) => all.map((x) => x.dataset.tab));
        assert.ok(tabs.length >= 4);
        for (const width of [1440, 390, 320]) {
          await settings.setViewportSize({ width, height: 900 });
          for (const tab of tabs) {
            await settings.click(`[data-tab="${tab}"]`);
            assert.ok(await sideways(settings) <= 0, `${at}：设置「${tab}」在 ${width} 宽时横向滚动`);
          }
        }
        await settings.click('[data-tab="pdf"]');
        await settings.click('label:has(> input[name="pdfProvider"][value="paddleocr"])');
        await settings.waitForTimeout(400);
        assert.equal(await sw.evaluate(async () => (await chrome.storage.sync.get('pdfProvider')).pdfProvider), 'paddleocr');
        assert.deepEqual(await settings.evaluate(() => window.asked), []);
        await settings.close();
      }
    }
    console.log('e2e look: PASS');
    code = 0;
  } catch (e) {
    console.error('e2e look: FAIL —', e.message);
  } finally {
    await ctx.close();
    fs.rmSync(prof, { recursive: true, force: true });
  }
  process.exit(code);
})();
