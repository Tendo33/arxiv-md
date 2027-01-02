// 摘要页那排按钮和右下角的按钮：点了发什么、没有 HTML 版时谁是主按钮、设置怎么影响它们
import { translations } from '../src/config/locales';
import { flush, openPage } from './helpers/page';

const ABS = '<!doctype html><html><head><title>[2401.00001] T</title><meta name="citation_title" content="T"><meta name="citation_arxiv_id" content="2401.00001"></head><body><div class="submission-history">v1</div></body></html>';
const PLAIN = '<!doctype html><html><body></body></html>';
const zh = translations.zh;

async function open({ url = 'https://arxiv.org/abs/2401.00001', html = ABS, sync = {}, local = {}, reply = () => ({}) } = {}) {
  jest.resetModules();
  let listener;
  const sendMessage = jest.fn(async (message) => reply(message));
  const page = openPage(html, { url, sync, local, chrome: { runtime: { sendMessage, onMessage: { addListener: (fn) => { listener = fn; } } } } });
  let see = () => {};
  Object.defineProperty(global, 'IntersectionObserver', { configurable: true, writable: true, value: class { constructor(fn) { see = (on) => fn([{ isIntersecting: on }]); } observe() {} } });
  require('../src/content/index.js');
  await flush();
  const strip = page.document.getElementById('arxiv-md-strip')?.shadowRoot;
  const corner = page.document.getElementById('arxiv-md-page-button')?.shadowRoot;
  const types = () => sendMessage.mock.calls.map(([m]) => m.type);
  const last = (type) => sendMessage.mock.calls.map(([m]) => m).filter((m) => m.type === type).at(-1);
  return { ...page, strip, corner, types, last, tell: (m) => new Promise((done) => { listener(m, {}, done); }), see: (on) => see(on) };
}

test('三个按钮，保存是主按钮；右下角的按钮先不出现，这排滚出去才出现', async () => {
  const ui = await open();
  expect([...ui.strip.querySelectorAll('.act')].map((b) => b.id)).toEqual(['markdown', 'pdf', 'bibtex']);
  expect(ui.strip.querySelectorAll('.act.main')).toHaveLength(1);
  expect(ui.corner.querySelector('.spot').hidden).toBe(true);
  ui.see(false);
  expect(ui.corner.querySelector('.spot').hidden).toBe(false);
});

test('点保存：立刻有反应，结果写在按钮下面', async () => {
  const ui = await open({ reply: (m) => (m.type === 'CONVERT_PAPER' ? { success: true, data: { filename: 'T.md', markdown: '# T' } } : {}) });
  await ui.click(ui.strip.getElementById('markdown'));
  expect(ui.last('CONVERT_PAPER').data.arxivId).toBe('2401.00001');
  expect(ui.last('CONVERT_PAPER').data.notifyFailure).toBeUndefined();
  expect(ui.strip.querySelector('.card').textContent).toContain('T.md');
  expect(ui.strip.getElementById('markdown').disabled).toBe(false);
});

test('点 PDF：下载，不转换', async () => {
  const ui = await open({ reply: (m) => (m.type === 'DOWNLOAD_PDF' ? { success: true, data: { filename: 'T.pdf' } } : {}) });
  await ui.click(ui.strip.getElementById('pdf'));
  expect(ui.types()).toContain('DOWNLOAD_PDF');
  expect(ui.types()).not.toContain('CONVERT_PAPER');
  expect(ui.strip.querySelector('.card').textContent).toContain('T.pdf');
});

test('没有 HTML 版：事先说明，PDF 变成主按钮', async () => {
  const ui = await open({ reply: (m) => (m.type === 'CHECK_AR5IV' ? { success: true, available: false } : {}) });
  expect(ui.strip.querySelector('.about').textContent).toBe(zh.content_ar5iv_unavailable);
  expect(ui.strip.querySelector('.act.main').id).toBe('pdf');
});

test.each([[{}, {}, 'PaddleOCR'], [{}, { providerKeys: { mineru: 'k' } }, 'MinerU'], [{ pdfProvider: 'paddleocr' }, {}, 'PaddleOCR']])('总是解析 PDF 时，按钮上写明发给谁 %#', async (sync, local, name) => {
  const ui = await open({ sync: { conversionMode: 'always', ...sync }, local });
  expect(ui.strip.getElementById('markdown').textContent).toContain(name);
  expect(ui.types()).not.toContain('CHECK_AR5IV');
});

describe('在页面上问 AI', () => {
  const paper = (data = {}) => (m) => ({ CONVERT_PAPER: { success: true, data: { filename: 'T.md', markdown: '# T\n\n## Method\n\n正文', ...data } }, openAiSite: { ok: true } })[m.type] || {};
  const copied = () => navigator.clipboard.writeText.mock.calls.at(-1)?.[0];
  test('摘要页直接列着问题：点一个就复制好并打开网站', async () => {
    const ui = await open({ reply: paper() });
    await ui.click(ui.strip.querySelector('[data-ask="core"]'));
    expect(copied()).toMatch(/核心思路[\s\S]*正文/);
    expect(ui.last('openAiSite').site).toBe('deepseek');
    expect(ui.last('CONVERT_PAPER').data.copyOnly).toBe(true);
    expect(ui.strip.querySelector('.card').dataset.tone).toBe('good');
    expect(ui.strip.getElementById('ask').inert).toBe(false);
  });
  test('正文可能不完整：先说，不急着打开', async () => {
    const ui = await open({ reply: paper({ incomplete: true }) });
    await ui.click(ui.strip.querySelector('[data-ask="trust"]'));
    expect(ui.strip.querySelector('.card').dataset.tone).toBe('warn');
    expect(ui.types()).not.toContain('openAiSite');
    await ui.click(ui.strip.querySelector('.does button'));
    expect(ui.types()).toContain('openAiSite');
  });
  test('没取到正文：说原因，不打开网站，能重试', async () => {
    const ui = await open({ reply: (m) => (m.type === 'CONVERT_PAPER' ? { success: false, error: 'x', errorCode: 'NETWORK' } : {}) });
    await ui.click(ui.strip.querySelector('[data-ask="core"]'));
    expect(ui.strip.querySelector('.card').dataset.tone).toBe('bad');
    expect(ui.types()).not.toContain('openAiSite');
    await ui.click(ui.strip.querySelector('.does button'));
    expect(ui.types().filter((x) => x === 'CONVERT_PAPER')).toHaveLength(2);
  });
  test('没有 HTML 版，也读不了 PDF（Firefox）：没有正文可问，这一排收起来', async () => {
    const ui = await open({ reply: (m) => (m.type === 'CHECK_AR5IV' ? { success: true, available: false } : {}) });
    expect(ui.strip.getElementById('ask').hidden).toBe(true);
  });
  describe('没有 HTML 版，但能读 PDF', () => {
    const check = (m, rest) => (m.type === 'CHECK_AR5IV' ? { success: true, available: false, readable: true } : rest);
    const failed = (pdfError) => (m) => check(m, { CONVERT_PAPER: { success: true, data: { success: false, errorCode: 'NO_HTML', pdfError, title: 'T' } }, openAiSite: { ok: true } }[m.type] || {});
    const ask = (ui) => ui.click(ui.strip.querySelector('[data-ask="core"]'));
    test('问题还在；复制后先说来历，再一下打开，也能连 PDF 一起', async () => {
      const ui = await open({ reply: (m) => check(m, paper({ fromPdf: { pages: 12, read: 12 } })(m)) });
      expect(ui.strip.getElementById('ask').hidden).toBe(false);
      expect(ui.strip.querySelector('.about').textContent).toBe(zh.content_pdf_readable);
      await ask(ui);
      const card = ui.strip.querySelector('.card');
      expect(card.dataset.tone).toBe('good');
      expect(card.textContent).toMatch(/问题和 PDF 文字已复制.*共 12 页/);
      expect([...card.querySelectorAll('.does button')].map((b) => [b.textContent, b.className])).toEqual([['打开 DeepSeek', 'main'], ['打开 DeepSeek 和 PDF', '']]);
      await ui.click(card.querySelector('.does .main'));
      expect(ui.last('openAiSite').files).toBeUndefined();
    });
    test('保存：Markdown 还是主按钮；存好后说来历，下一步是解析 PDF', async () => {
      const ui = await open({ reply: (m) => check(m, m.type === 'CONVERT_PAPER' ? { success: true, data: { success: true, filename: 'T.md', fromPdf: { pages: 12, read: 12 } } } : {}) });
      expect(ui.strip.querySelector('.act.main').id).toBe('markdown');
      await ui.click(ui.strip.getElementById('markdown'));
      const card = ui.strip.querySelector('.card');
      expect(card.dataset.tone).toBe('good');
      expect(card.textContent).toMatch(/已保存 PDF 里的文字.*T\.md.*共 12 页/);
      expect(card.querySelector('.does').textContent).toContain(zh.pdf_text_parse.replace('{provider}', 'PaddleOCR'));
    });
    test.each([['pdf_no_text', zh.pdf_scan_parse, 1], ['pdf_network', '没连上 arXiv', 2]])('保存时 PDF 没读出来（%s）：说原因', async (code, why, times) => {
      const ui = await open({ reply: failed(code) });
      await ui.click(ui.strip.getElementById('markdown'));
      expect(ui.strip.querySelector('.card').textContent).toContain(why);
      await ui.click(ui.strip.querySelector('.does .main'));
      expect(ui.types().filter((x) => x === 'CONVERT_PAPER')).toHaveLength(times);
    });
    test('只读了前几页，照实说', async () => {
      const ui = await open({ reply: (m) => check(m, paper({ fromPdf: { pages: 900, read: 300 } })(m)) });
      await ask(ui);
      expect(ui.strip.querySelector('.card').textContent).toContain('只读了前 300 页（共 900 页）');
    });
    test('扫描版：说原因，把 PDF 交给 AI，复制的是问题和标题', async () => {
      const ui = await open({ reply: failed('pdf_no_text') });
      await ask(ui);
      expect(ui.strip.querySelector('.card').textContent).toContain('扫描版');
      await ui.click(ui.strip.querySelector('.does .main'));
      expect(ui.last('openAiSite').files).toEqual(['https://arxiv.org/pdf/2401.00001']);
      expect(copied()).toMatch(/核心思路[\s\S]*# T\n\nhttps:\/\/arxiv\.org\/abs\/2401\.00001/);
      expect(ui.types().filter((x) => x === 'CONVERT_PAPER')).toHaveLength(1);
    });
    test('断线：主按钮是重试', async () => {
      const ui = await open({ reply: failed('pdf_network') });
      await ask(ui);
      await ui.click(ui.strip.querySelector('.does .main'));
      expect(ui.types().filter((x) => x === 'CONVERT_PAPER')).toHaveLength(2);
    });
    test('读到第几页写在卡片上，「取消」一直在；取消后后台也停', async () => {
      const ui = await open({ reply: (m) => (m.type === 'CONVERT_PAPER' ? new Promise(() => {}) : check(m, {})) });
      await ask(ui);
      await ui.tell({ type: 'CONVERSION_PROGRESS', data: { stage: 'pages', done: 3, total: 12 } });
      expect(ui.strip.querySelector('.card').textContent).toMatch(/读 PDF 3\/12 页.*DeepSeek/);
      await ui.click(ui.strip.querySelector('.card .cancel'));
      expect(ui.strip.querySelector('.card').textContent).toContain('已取消');
      expect(ui.types()).toContain('STOP_COPY');
    });
  });
  test('在弹窗里换了网站，页面上跟着换', async () => {
    const ui = await open({ reply: paper() });
    await ui.changed('local', 'askSite', 'kimi');
    expect(ui.strip.getElementById('ask-site').textContent).toBe('Kimi');
  });
});

test('打开「打开论文时询问」：问一声，确认才导出', async () => {
  const ui = await open({ sync: { autoConvert: true } });
  expect(ui.types()).not.toContain('CONVERT_PAPER');
  await ui.click(ui.strip.querySelector('.does .main'));
  expect(ui.types()).toContain('CONVERT_PAPER');
});

describe('同一篇已经在解析', () => {
  const open2 = (forced) => open({ reply: (m) => ({ CONVERT_PAPER: { duplicate: true, existingTask: { status: 'processing' } }, START_MINERU_TASK_FORCE: forced })[m.type] || {} });
  const [YES, NO] = ['.does button.main', '.does button:not(.main)'];
  test('再建一个：成功后清掉角标', async () => {
    const ui = await open2({ success: true, provider: 'mineru' });
    await ui.click(ui.strip.getElementById('markdown'));
    expect(ui.types()).not.toContain('START_MINERU_TASK_FORCE');
    await ui.click(ui.strip.querySelector(YES));
    expect(ui.last('SHORTCUT_RESULT')).toEqual({ type: 'SHORTCUT_RESULT', clear: true });
    expect(ui.strip.querySelector('.card').textContent).toContain('MinerU');
  });
  test('提交失败：角标换成失败', async () => {
    const ui = await open2({ success: false, error: 'x' });
    await ui.click(ui.strip.getElementById('markdown'));
    await ui.click(ui.strip.querySelector(YES));
    expect(ui.last('SHORTCUT_RESULT')).toEqual({ type: 'SHORTCUT_RESULT', ok: false });
  });
  test('算了：收起，清掉角标，不提交', async () => {
    const ui = await open2({ success: true });
    await ui.click(ui.strip.getElementById('markdown'));
    await ui.click(ui.strip.querySelector(NO));
    expect(ui.strip.querySelector('.card').hidden).toBe(true);
    expect(ui.types()).not.toContain('START_MINERU_TASK_FORCE');
    expect(ui.last('SHORTCUT_RESULT').clear).toBe(true);
  });
});

test('PDF 下了几分钟还没完：先说还在下，后台来消息后换成结果；自己取消的不算失败', async () => {
  const ui = await open({ reply: (m) => (m.type === 'DOWNLOAD_PDF' ? { success: true, data: { pending: true, downloadId: 7 } } : {}) });
  const card = ui.strip.querySelector('.card');
  await ui.click(ui.strip.getElementById('pdf'));
  expect(card.dataset.tone).toBe('info');
  expect(await ui.tell({ type: 'PDF_DOWNLOAD_SETTLED', data: { ok: true, downloadId: 8, filename: 'other.pdf' } })).toMatchObject({ handled: false });
  expect(await ui.tell({ type: 'PDF_DOWNLOAD_SETTLED', data: { ok: false, success: false, downloadFailure: 'canceled', downloadId: 7 } })).toMatchObject({ handled: true });
  expect(card.dataset.tone).toBe('info');
  expect(card.textContent).toContain(zh.content_progress_canceled);
});

describe('PDF 页', () => {
  const pdf = (options) => open({ url: 'https://arxiv.org/pdf/2401.00001', html: PLAIN, ...options });
  test('只有右下角的按钮；设置里关掉就不出现', async () => {
    const ui = await pdf();
    expect(ui.strip).toBeUndefined();
    expect(ui.corner.querySelector('.spot').hidden).toBe(false);
    expect((await pdf({ sync: { showPdfFab: false } })).corner.querySelector('.spot').hidden).toBe(true);
  });
  test('隐藏：记进设置，当场能恢复', async () => {
    const ui = await pdf();
    await ui.click([...ui.corner.querySelectorAll('.more button')].at(-1));
    expect(chrome.storage.sync.data.showPdfFab).toBe(false);
    await ui.click(ui.corner.querySelector('.does button'));
    expect(chrome.storage.sync.data.showPdfFab).toBe(true);
    expect(ui.corner.querySelector('.spot').hidden).toBe(false);
  });
});

test('断网：不发请求，给重试', async () => {
  const ui = await open();
  navigator.onLine = false;
  await ui.click(ui.strip.getElementById('markdown'));
  expect(ui.types()).not.toContain('CONVERT_PAPER');
  expect(ui.strip.querySelector('.card').dataset.tone).toBe('bad');
});

test('英文页面的按钮里没有中文', async () => {
  const ui = await open({ sync: { language: 'en' } });
  expect(ui.strip.querySelector('.strip').textContent).not.toMatch(/[\u4e00-\u9fff]/);
});

test('这一排不看选中的文字，也就不提「只问一段」', async () => {
  const ui = await open();
  expect(ui.strip.querySelector('#ask')).not.toBeNull();
  expect(ui.strip.querySelector('.ask-tip').hidden).toBe(true);
  expect(ui.strip.querySelector('.ask-tip').textContent).toBe('');
});
