/* eslint-env node */
// 挑选 e2e：干净 profile 加载 dist，全部离线。
// 1. 作者页、超过一批上限的列表页都能列出论文；2. 预览真实论文，只留一节再复制，导出按钮在 HTML 页也看得到。
// 运行：E2E_PLAYWRIGHT_DIR=… CHROME_PATH=… xvfb-run -a node scripts/e2e-pick.js
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');

const root = path.resolve(__dirname, '..');
const dist = process.env.E2E_DIST || path.join(root, 'dist');
const { chromium } = createRequire(path.join(process.env.E2E_PLAYWRIGHT_DIR || root, 'package.json'))('playwright');
const PAPER = 'https://arxiv.org/html/2305.18290';
const SECOND = 'https://arxiv.org/html/2401.00002';
const AUTHOR = 'https://arxiv.org/a/doe_j_1';
const LIST = 'https://arxiv.org/list/cs.CL/new';
const entry = (n) => `<dt><a href="/abs/2612.${n}">arXiv:2612.${n}</a> [<a href="/pdf/2612.${n}">pdf</a>, <a href="https://arxiv.org/html/2612.${n}v1">html</a>]</dt><dd><div class="list-title mathjax">Title: Paper ${n}</div><div class="list-authors">Jane Doe</div></dd>`;
const PAGES = {
  // 样本里没有直接画在网页上的图，补一张
  [PAPER]: fs.readFileSync(path.join(root, 'tests/fixtures/papers/2305.18290.html'), 'utf8').replace('</h2>', '</h2><div class="ltx_para"><p class="ltx_p"><svg id="e2e.pic1" class="ltx_picture" width="150" height="90" viewBox="0 0 150 90"><g><path d="M 0 0 L 90 90" stroke="#000"></path><foreignObject width="20" height="9"><span>Input</span></foreignObject><foreignObject x="90" y="70" width="20" height="9"><span>Output</span></foreignObject></g></svg></p></div>'),
  [SECOND]: fs.readFileSync(path.join(root, 'tests/fixtures/papers/2305.18290.html'), 'utf8'),
  [AUTHOR]: `<dl><div class="mathjax">${entry(10001)}</div><div class="mathjax">${entry(10002)}</div></dl>`,
  [LIST]: `<dl>${Array.from({ length: 130 }, (_, i) => entry(20001 + i)).join('')}</dl>`,
};

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-e2e-pick-'));
  const ctx = await chromium.launchPersistentContext(prof, {
    headless: false, executablePath: process.env.CHROME_PATH || undefined,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--lang=en'],
  });
  let code = 1;
  try {
    await ctx.route(/^https?:/, (route) => {
      const body = PAGES[route.request().url()];
      return body ? route.fulfill({ contentType: 'text/html; charset=utf-8', body }) : route.abort();
    });
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    const base = `chrome-extension://${new URL(sw.url()).host}`;
    await sw.evaluate(async () => { await chrome.storage.local.set({ language: 'en' }); await chrome.storage.sync.set({ language: 'en' }); });

    const batch = await ctx.newPage();
    const pick = async (url) => {
      await batch.goto(`${base}/batch.html?from=${encodeURIComponent(url)}`);
      await batch.waitForSelector('#pickList li', { timeout: 15000 });
      return batch.locator('#pickList li').count();
    };
    assert.equal(await pick(AUTHOR), 2);
    assert.equal(await pick(LIST), 130);
    assert.match(await batch.textContent('#pickAllText'), /100 of 130/);
    await batch.click('#pickAll');
    assert.equal(await batch.locator('#pickList :checked').count(), 100);
    assert.match(await batch.textContent('#pickAdd'), /Export 100/);
    await batch.locator('#pickList input').nth(120).check();
    assert.ok(await batch.isDisabled('#pickAdd'));
    await batch.locator('#pickList input').nth(120).uncheck();
    await batch.click('#pickAdd');
    // 队列满了：已加入的标出来、不能重复勾，也不会悄悄丢掉后面的
    await batch.waitForFunction(() => document.querySelectorAll('#pickList input:disabled').length > 90, null, { timeout: 10000 });
    assert.ok(await batch.isDisabled('#pickAll'));
    await batch.locator('#pickList input').nth(125).check();
    assert.ok(await batch.isDisabled('#pickAdd'));
    assert.match(await batch.textContent('#pickAdd'), /room for 0/);
    await batch.evaluate(() => chrome.runtime.sendMessage({ type: 'BATCH', op: 'pause' }));

    // 有没存成的：按钮只数值得重试的，其余的给出入口（不点重试，不去请求 arXiv）
    const failures = await ctx.newPage();
    await failures.goto(`${base}/batch.html`);
    await failures.evaluate(() => chrome.storage.local.set({ batchExport: { status: 'idle', reason: '', folder: '', items: [
      { id: '2401.00001', title: 'Saved', state: 'done', path: 'a.md' }, { id: '2401.00002', title: 'Busy', state: 'failed', code: 'SOURCE_BUSY' }, { id: '2401.00003', title: 'Scan', state: 'failed', code: 'pdf_no_text' }] } }));
    await failures.waitForSelector('#list .ways a');
    assert.equal(await failures.textContent('#retry'), 'Retry 1');
    assert.ok(await failures.isVisible('#hopeless'));
    assert.equal(await failures.locator('#list .ways a').first().getAttribute('href'), 'https://arxiv.org/pdf/2401.00003');
    assert.deepEqual(await failures.locator('#list li').evaluateAll((rows) => rows.map((li) => li.dataset.state)), ['failed', 'failed', 'done']);
    // 存好的文件点得开；真的删掉以后说明不在了
    const fileId = await sw.evaluate(() => chrome.downloads.download({ url: 'data:text/markdown,hello', filename: 'e2e-open.md' }));
    await failures.waitForFunction(async (id) => (await chrome.downloads.search({ id }))[0]?.state === 'complete', fileId, { timeout: 10000 });
    await failures.evaluate((id) => {
      chrome.downloads.show = (x) => { window.shown = x; };
      return chrome.storage.local.set({ batchExport: { status: 'idle', reason: '', folder: '', items: [{ id: '2401.00001', title: 'Saved', state: 'done', path: 'e2e-open.md', target: 'download', downloadId: id }] } });
    }, fileId);
    await failures.click('#list .file');
    assert.equal(await failures.evaluate(() => window.shown), fileId);
    assert.ok(await failures.isVisible('#show'));
    await sw.evaluate((id) => chrome.downloads.removeFile(id), fileId);
    await failures.evaluate(() => window.dispatchEvent(new Event('focus')));
    await failures.waitForSelector('#list .gone', { timeout: 10000 });
    assert.match(await failures.textContent('#list .gone'), /e2e-open\.md was moved or deleted/);
    await failures.evaluate(() => chrome.runtime.sendMessage({ type: 'BATCH', op: 'clear' }));
    await failures.close();

    const paper = await ctx.newPage();
    await paper.goto(PAPER);
    await paper.waitForTimeout(1500);
    const tab = await sw.evaluate(async (url) => (await chrome.tabs.query({ url }))[0].id, PAPER);
    const preview = await ctx.newPage();
    const errors = [];
    preview.on('pageerror', (e) => errors.push(e.message));
    await preview.goto(`${base}/preview.html?tab=${tab}&url=${encodeURIComponent(PAPER)}`);
    const checks = preview.locator('nav li:not(.group) input');
    await checks.first().waitFor({ timeout: 30000 });
    const total = await checks.count();
    assert.ok(total >= 5, `只有 ${total} 节`);
    await preview.waitForFunction((n) => [...document.querySelectorAll('article > section')].slice(1).filter((s) => s.childElementCount > 1).length === n, total, { timeout: 20000 });
    assert.equal(await preview.locator('.katex-error').count(), 0);
    assert.ok(await preview.locator('article math').count() > 5);
    // 示意图画出来了，不是一个链接
    const drawing = preview.locator('article a.drawing img');
    await drawing.first().waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await drawing.first().getAttribute('alt'), 'Diagram: Input · Output');
    assert.equal(await drawing.first().evaluate((img) => img.decode().then(() => img.naturalWidth)), 170); // 四周各留 10
    // 正文里的引用：真鼠标点一下，就地看到那条文献，页面不动；Esc 收起
    const cite = preview.locator('article section a.cite').first();
    await cite.scrollIntoViewIfNeeded();
    const wasAt = await preview.evaluate(() => window.scrollY);
    await cite.click();
    const cited = preview.locator('article .cited');
    await cited.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await cited.textContent()).startsWith((await cite.textContent()).trim()));
    assert.equal(await preview.evaluate(() => window.scrollY), wasAt);
    await preview.keyboard.press('Escape');
    await cited.waitFor({ state: 'hidden', timeout: 5000 });
    // 在预览页里选中一段：真鼠标点旁边的「Ask about this」，再点问题
    await preview.evaluate(() => { const create = chrome.tabs.create.bind(chrome.tabs); window.openedSites = []; chrome.tabs.create = async (tab) => { if (/^https:/.test(tab.url)) { window.openedSites.push(tab.url); return {}; } return create(tab); }; const write = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = (text) => { window.copiedText = text; return write(text); }; });
    await preview.evaluate(() => { const p = [...document.querySelectorAll('article section p')].find((x) => x.textContent.trim().length > 60 && !x.closest('.dropped')); p.scrollIntoView({ block: 'center' }); const range = document.createRange(); range.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(range); });
    await preview.click('#about-this', { timeout: 5000 });
    await preview.click('[data-ask="clear"]');
    await preview.locator('#status.is-good').filter({ hasText: /Question and selection copied/ }).waitFor({ timeout: 10000 });
    assert.match(await preview.evaluate(() => window.copiedText), /^Explain the passage[\s\S]*\n> /);
    assert.equal(await preview.evaluate(() => window.openedSites.length), 1);
    await preview.click('#ask-whole');
    // 按问题挑：勾好要带的部分，复制出去的是「问题 + 节选 + 没带上什么」
    const redo = preview.locator('[data-ask="redo"]');
    await redo.click();
    assert.equal(await redo.getAttribute('aria-pressed'), 'true');
    const asked = await preview.locator('nav li:not(.group) input:checked').count();
    assert.ok(asked > 1 && asked < total, `按问题勾了 ${asked}/${total}`);
    assert.equal(await preview.textContent('#copy'), 'Copy and open ChatGPT');
    // 读剪贴板会弹授权框，没人点就一直等：改成记下写进去的内容
    await preview.evaluate(() => { const write = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = (text) => { window.copiedText = text; return write(text); }; });
    await preview.click('#ask-site');
    await preview.click('[data-site="none"]'); // 只复制，不打开网站
    assert.equal(await preview.textContent('#copy'), 'Copy for AI');
    await preview.click('#copy');
    await preview.waitForSelector('#status.is-good', { timeout: 10000 });
    const pasted = await preview.evaluate(() => window.copiedText);
    assert.match(pasted, /^I want to reproduce this\..*\n\n---\n/);
    assert.match(pasted, /This is an excerpt\. Left out: .*References/);
    await redo.click(); // 再点一次就取消，全部勾回来
    assert.equal(await preview.locator('nav li:not(.group) input:checked').count(), total);
    assert.equal(await preview.textContent('#copy'), 'Copy');
    const everything = preview.locator('nav .tools button').last();
    await everything.click(); // None
    assert.match(await preview.textContent('#summary'), new RegExp(`0 of ${total}|0/${total}`));
    assert.ok(await preview.isDisabled('#copy') && await preview.isDisabled('#download'));
    // 目录先只列大章：点箭头展开小节，勾选不变
    const arrows = preview.locator('nav li:not([hidden]) .more[aria-expanded="false"]');
    for (let left = await arrows.count(); left > 0; left = await arrows.count()) await arrows.first().click();
    assert.ok(await preview.isDisabled('#copy'));
    await checks.last().check();
    assert.match(await preview.textContent('#summary'), new RegExp(`[1-3](?: of |/)${total}`));
    await everything.click(); // All：全部展开后再量宽度
    // 只要一节：指到那一行，点一下「Only」，再点一下换回全部。用真的鼠标点，盖住了就会失败
    const last = preview.locator('nav li:not(.group):not([hidden])').last();
    await last.hover();
    await last.locator('.only').click();
    assert.ok(await last.locator('input').isChecked());
    assert.match(await preview.textContent('#summary'), new RegExp(`[1-3](?: of |/)${total}`));
    await last.locator('.only').click();
    assert.equal(await preview.locator('nav li:not(.group) input:checked').count(), total);
    await preview.setViewportSize({ width: 390, height: 844 });
    await preview.waitForTimeout(500);
    const width = await preview.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.ok(width[0] <= width[1], `390px 宽时横向滚动：${width}`);
    // 窄窗口里只问一段：面板从底部出来，正文留在原处；真鼠标点叉收起
    const near = () => preview.evaluate(() => { const r = document.querySelector('[data-near]').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; });
    await preview.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const p = [...document.querySelectorAll('article section p')].find((x) => x.textContent.trim().length > 60 && !x.closest('.dropped')); p.dataset.near = ''; p.scrollIntoView({ block: 'center' }); const range = document.createRange(); range.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(range); });
    // 只用键盘：按一次 Tab 就到「Ask about this」，回车
    await preview.locator('#about-this').waitFor({ state: 'visible', timeout: 5000 });
    await preview.evaluate(() => document.activeElement?.blur());
    await preview.keyboard.press('Tab');
    assert.equal(await preview.evaluate(() => document.activeElement.id), 'about-this');
    await preview.keyboard.press('Shift+Tab');
    assert.ok(await preview.evaluate(() => String(getSelection()).length > 50 && document.activeElement.id !== 'about-this'), 'Shift+Tab 回到正文，选区还在');
    await preview.keyboard.press('Tab');
    await preview.keyboard.press('Enter');
    await preview.locator('#ask-quote').waitFor({ state: 'visible', timeout: 5000 });
    const sheet = await preview.locator('#ask').boundingBox();
    const beside = await near();
    assert.ok(beside[0] < sheet.y && beside[1] > 0, `选中的那段不在眼前：${beside} / ${sheet.y}`);
    await preview.click('#ask-close');
    assert.equal(await preview.locator('.is-about').count(), 0);
    assert.ok(Math.abs((await near())[0] - beside[0]) <= 2, '关掉面板后正文动了');
    // 宽表格：宽窗口里用上旁边的空白，窄窗口里标明还能滑，第一列不动。这篇的表不宽，把列复制几份
    const box = preview.locator('article .wide').first();
    await box.evaluate((el) => { for (const row of el.querySelector('table').rows) { const cells = [...row.cells].slice(1); for (let i = 0; i < 7; i += 1) row.append(...cells.map((cell) => cell.cloneNode(true))); } });
    await preview.setViewportSize({ width: 2400, height: 844 });
    await preview.waitForTimeout(500);
    await preview.waitForFunction(() => document.querySelector('article .wide').matches('.wider:not(.slides)'), undefined, { timeout: 5000 });
    const cut = await box.evaluate((el) => el.querySelector('table').getBoundingClientRect().right - el.closest('section').getBoundingClientRect().right);
    assert.ok(cut <= 2, `宽窗口里表格仍被切掉 ${cut}px`);
    await preview.setViewportSize({ width: 390, height: 844 });
    await preview.waitForFunction(() => document.querySelector('article .wide').matches('.slides.more-after[tabindex="0"]'), undefined, { timeout: 5000 });
    assert.match(await box.evaluate((el) => el.previousElementSibling.dataset.say), /^\d+ columns, scroll sideways/);
    const names = () => box.evaluate((el) => el.querySelector('.pinned').getBoundingClientRect().left);
    const before = await names();
    await box.focus();
    await preview.keyboard.press('ArrowRight');
    await preview.waitForFunction(() => document.querySelector('article .wide').matches('.more-before'), undefined, { timeout: 5000 });
    assert.ok(Math.abs(await names() - before) <= 1, '滑动后第一列没有留在原处');
    assert.deepEqual(errors, []);

    // 不开弹窗，在页面上问：指一下按钮就列出问题，点一个就复制好并打开网站；Esc 收起
    await paper.bringToFront();
    const corner = (q) => paper.locator(`#arxiv-md-page-button ${q}`);
    await corner('.ball').hover();
    await corner('[data-act="ask"]').hover();
    await corner('[data-ask="core"]').waitFor({ state: 'visible', timeout: 5000 });
    await sw.evaluate(() => chrome.storage.local.set({ askSite: 'claude' })); // 前面选过「只复制」，记住了；页面上已经画好的也要跟着换
    await sw.evaluate(() => { globalThis.realCreate = chrome.tabs.create; globalThis.opened = []; chrome.tabs.create = async (tab) => { globalThis.opened.push(tab.url); return {}; }; }); // 只记下要打开哪里，不真的访问
    await corner('[data-ask="core"]').click();
    // 备好之前就写明会打开哪个网站；很快备好时这张卡片可能已经换掉
    const during = await corner('.card').textContent();
    assert.match(during, /Then paste it into Claude|Question and text copied/);
    await corner('.card:not([data-tone="working"])').waitFor({ timeout: 60000 });
    assert.match(await corner('.card').textContent(), /Question and text copied/);
    assert.deepEqual(await sw.evaluate(() => globalThis.opened), ['https://claude.ai/new']);
    // 选中一段再问：右键菜单把面板打开，只问这段
    await paper.evaluate(() => { const p = [...document.querySelectorAll('p, blockquote')].find((x) => x.textContent.trim().length > 60); const range = document.createRange(); range.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(range); });
    await sw.evaluate(async (url) => { const [found] = await chrome.tabs.query({ url }); await chrome.tabs.sendMessage(found.id, { type: 'ASK_SELECTION' }); }, PAPER);
    await corner('#ask-quote').waitFor({ state: 'visible', timeout: 5000 });
    await corner('[data-ask="clear"]').click();
    await corner('.card').filter({ hasText: /Question and selection copied/ }).waitFor({ timeout: 60000 });
    assert.equal(await sw.evaluate(() => globalThis.opened.length), 2);
    await paper.evaluate(() => getSelection().removeAllRanges());
    await sw.evaluate(async () => { chrome.tabs.create = globalThis.realCreate; await chrome.storage.local.set({ askSite: 'none' }); }); // 后面的弹窗也不要真的打开网站

    // 弹窗：连同另一个标签页里的论文一起问，合成一份、编好号
    const second = await ctx.newPage();
    await second.goto(SECOND);
    await second.waitForTimeout(1500);
    const popup = await ctx.newPage();
    await popup.addInitScript((active) => {
      const query = chrome.tabs.query.bind(chrome.tabs); // 弹窗在这里是普通标签页，当前页要指给它
      chrome.tabs.query = async (q) => (q.active ? [active] : query(q));
      window.close = () => {};
      for (const name of ['write', 'writeText']) {
        const write = navigator.clipboard[name].bind(navigator.clipboard);
        navigator.clipboard[name] = async (what) => { window.copiedText = typeof what === 'string' ? what : await (await what[0].getType('text/plain')).text(); return write(what); };
      }
    }, { id: tab, index: 0, url: PAPER, title: 'DPO', status: 'complete' });
    await popup.goto(`${base}/popup.html`);
    await popup.check('#together', { timeout: 10000 });
    assert.match(await popup.textContent('.ask-many'), /Also ask about: /);
    await popup.click('[data-ask="compare"]');
    await popup.waitForFunction(() => window.copiedText, null, { timeout: 60000 });
    const together = await popup.evaluate(() => window.copiedText);
    assert.deepEqual(together.match(/^===== Text \d of \d/gm), ['===== Text 1 of 2', '===== Text 2 of 2']);
    assert.match(together, /^Compare these papers/);
    // 论文页上选中一段再打开弹窗：只问这段，连同它所在的部分
    await paper.evaluate(() => { const p = [...document.querySelectorAll('p, blockquote')].find((x) => x.textContent.trim().length > 60); const range = document.createRange(); range.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(range); });
    await popup.reload();
    await popup.locator('#ask-quote').waitFor({ state: 'visible', timeout: 10000 });
    await popup.click('[data-ask="clear"]');
    await popup.waitForFunction(() => window.copiedText, null, { timeout: 60000 });
    assert.match(await popup.evaluate(() => window.copiedText), /The passage I selected, quoted below, is from “[\s\S]*\n> /);
    await paper.evaluate(() => getSelection().removeAllRanges());
    // 自己写了一半就关了弹窗：再打开还在，论文页上圆按钮的面板里也在
    await popup.reload();
    await popup.fill('#question', 'How many samples were used?', { timeout: 10000 });
    await popup.waitForTimeout(300);
    await popup.reload();
    await popup.waitForFunction(() => document.querySelector('#question')?.value, null, { timeout: 10000 });
    assert.equal(await popup.inputValue('#question'), 'How many samples were used?');
    await paper.bringToFront();
    await paper.mouse.move(5, 5);
    await corner('.ball').hover();
    await corner('[data-act="ask"]').hover();
    await corner('#question').waitFor({ state: 'visible', timeout: 5000 });
    await paper.waitForTimeout(300);
    assert.equal(await corner('#question').inputValue(), 'How many samples were used?');
    console.log('e2e pick: PASS');
    code = 0;
  } catch (e) {
    console.error('e2e pick: FAIL —', e.message);
  } finally {
    await ctx.close();
    fs.rmSync(prof, { recursive: true, force: true });
  }
  process.exit(code);
})();
