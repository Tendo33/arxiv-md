// 弹窗从打开到出结果的整条路：认页面、保存、复制、存进 Obsidian、失败后的下一步、PDF
import { translations } from '../src/config/locales';
import { flush, openPage, src } from './helpers/page';

const zh = translations.zh;

async function open({ reply = () => ({ ok: true, filename: 'a.md' }), facts = {}, ...options } = {}) {
  jest.resetModules();
  const sendMessage = jest.fn(async (_id, message) => (message.type === 'PAGE_FACTS' ? facts : reply(message)));
  const page = openPage(src('ui/popup/popup.html'), { ...options, chrome: { ...options.chrome, tabs: { sendMessage, ...options.chrome?.tabs } } });
  require('../src/ui/popup/popup.js');
  await flush();
  return { ...page, sendMessage, asked: () => sendMessage.mock.calls.map(([, m]) => m).filter((m) => m.type === 'TRIGGER_CONVERSION') };
}
const label = (ui) => ui.$('save').querySelector('.label').textContent;

test('论文页：标题、编号和一个主按钮；次要操作都在', async () => {
  const ui = await open();
  expect(ui.text('note')).toContain('arXiv:2401.00001');
  expect(label(ui)).toMatch(/导出 Markdown/);
  for (const id of ['copy', 'preview', 'bibtex', 'pdf', 'parse', 'batch', 'images', 'obsidian', 'settings']) expect(ui.$(id)).toBeTruthy();
  expect(ui.$('save').querySelector('kbd').textContent).toContain('Alt+Shift+M');
});

test('作者已撤回：打开就说，结果里不再重复；别的页面在结果里说', async () => {
  const withdrawn = { reason: 'Withdrawn by the author' };
  const abs = await open({ facts: { withdrawn }, reply: () => ({ ok: true, markdown: '# A', withdrawn }) });
  expect(abs.text('notice')).toContain('作者已撤回这篇论文');
  expect(abs.text('notice')).toContain('「Withdrawn by the author」'); // 为什么，当场就说
  await abs.click('copy');
  expect(abs.text('problem')).toBe(null);
  const pdf = await open({ chrome: { tabs: { query: async () => [{ id: 1, url: 'https://arxiv.org/pdf/2401.00001', title: '2401.00001', status: 'complete' }], sendMessage: async () => ({ ok: true, markdown: '# A', withdrawn }) } } });
  expect(pdf.text('notice')).toBe(null);
  await pdf.click('copy');
  expect(pdf.text('problem')).toContain('这篇论文已被作者撤回');
});

test('编号不存在：说清楚，不给保存', async () => {
  const ui = await open({ chrome: { tabs: { query: async () => [{ id: 1, url: 'https://arxiv.org/abs/2612.99999', title: '[2612.99999] Article not found', status: 'complete' }] } } });
  expect(ui.text('note')).toContain('arXiv 上没有这篇论文');
  expect(ui.$('search').href).toBe('https://arxiv.org/search/');
  expect(ui.$('shortcut').hidden).toBe(true); // 没有东西可存，不说右键菜单也能存
  expect(ui.text('save')).toBe(null);
});

test('保存：一次点击，结果就在按钮的位置，带文件名', async () => {
  const ui = await open();
  await ui.click('save');
  expect(ui.asked()).toEqual([expect.objectContaining({ mode: 'markdown', reply: true })]);
  expect(ui.text('outcome')).toContain('已保存');
  expect(ui.text('outcome')).toContain('a.md');
  expect(ui.$('again')).toBeTruthy();
});

test('文件名多了 (1)：说明是因为已有同名文件；年份不算', async () => {
  const said = async (filename) => { const ui = await open({ reply: () => ({ ok: true, filename }) }); await ui.click('save'); return ui.text('outcome'); };
  expect(await said('A paper (2024) (1).md')).toContain('文件夹里已有同名文件，所以这份加了 (1)。');
  expect(await said('A paper (2024).md')).not.toContain('同名');
});

test('图片没下全：说清楚，不当成完全成功', async () => {
  const ui = await open({ reply: () => ({ ok: true, filename: 'a.md', imagesFailed: 2 }) });
  await ui.click('save');
  expect(ui.$('outcome').className).toContain('is-warn');
  expect(ui.text('outcome')).toContain('2');
  expect(ui.text('again')).toBe('重新取内容，另存一份'); // 再按一次能补上的才这么说
});

test('正文少了几节：保存时照实说，给出 PDF；提问时可以连 PDF 一起打开', async () => {
  const create = jest.fn(async () => {});
  const ui = await open({ reply: () => ({ ok: true, filename: 'a.md', markdown: '# 论文正文', incomplete: true }), chrome: { tabs: { create } } });
  await ui.click('save');
  expect(ui.$('outcome').className).toContain('is-warn');
  expect(ui.text('outcome')).toContain('可能少了几节');
  expect(ui.text('again')).toBe('再存一份（不覆盖）'); // HTML 版本身缺的，再取也一样
  expect(ui.$('open-pdf').href).toMatch(/^https:\/\/arxiv\.org\/pdf\/\d/);
  await ui.click(ui.document.querySelector('[data-ask="core"]'));
  expect(create).not.toHaveBeenCalled();
  await ui.click('open-files');
  expect(create.mock.calls.map(([x]) => [x.url.replace(/\d.*/, ''), x.active !== false])).toEqual([['https://arxiv.org/pdf/', false], ['https://chat.deepseek.com/', true]]);
});

test('问 AI：点一个问题就复制好并打开网站；没有 HTML 版时不给这个入口', async () => {
  const create = jest.fn(async () => {});
  const tabs = { create };
  let ui = await open({ reply: () => ({ ok: true, markdown: '# 论文正文' }), chrome: { tabs } });
  const ask = () => ui.click(ui.document.querySelector('[data-ask="core"]'));
  await ask();
  expect(navigator.clipboard.writeText.mock.calls.at(-1)[0]).toMatch(/^用我能听懂的话.*\n\n---\n\n# 论文正文/);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://chat.deepseek.com/' }));
  ui = await open({ reply: () => ({ ok: false, errorCode: 'no_markdown', error: '没有' }), chrome: { tabs } });
  await ask();
  expect(create).toHaveBeenCalledTimes(1);
  expect(ui.text('problem')).toBeTruthy();
});

describe('没有 HTML 版，读 PDF 里的文字', () => {
  const asking = (reply) => { const create = jest.fn(async () => {}); return open({ reply, chrome: { tabs: { create } } }).then(async (ui) => { await ui.click(ui.document.querySelector('[data-ask="core"]')); return { ui, urls: () => create.mock.calls.map(([x]) => x.url) }; }); };
  const text = { ok: true, filename: 'a.md', markdown: '# 论文正文', fromPdf: { pages: 12, read: 12 } };
  test('提问：先说来历，一下打开；PDF 是附加的', async () => {
    const { ui, urls } = await asking(() => text);
    expect(ui.text('problem')).toMatch(/问题和 PDF 文字已复制.*共 12 页/);
    expect(ui.$('open-files').textContent).toBe('打开 DeepSeek 和 PDF');
    expect(ui.$('open-ai').className).toContain('btn');
    await ui.click('open-ai');
    expect(urls()).toEqual(['https://chat.deepseek.com/']);
  });
  test('复制：成功，也说来历', async () => {
    const ui = await open({ reply: () => text });
    await ui.click('copy');
    expect(ui.text('problem')).toMatch(/已复制 PDF 里的文字/);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('# 论文正文');
  });
  test('保存：成功，说来历，可以改走解析', async () => {
    const ui = await open({ reply: () => ({ ok: true, filename: 'a.md', fromPdf: { pages: 900, read: 300 } }) });
    await ui.click('save');
    expect(ui.text('problem') + ui.text('outcome')).toMatch(/已保存 PDF 里的文字.*a\.md.*前 300 页（共 900 页）/);
    expect(ui.$('parse-instead').textContent).toBe(zh.pdf_text_parse.replace('{provider}', 'PaddleOCR'));
  });
  test('保存时断线：主按钮是重试，再点就再读一次', async () => {
    const ui = await open({ reply: () => ({ ok: false, errorCode: 'NO_HTML', error: 'x', pdfError: 'pdf_network', title: 'T' }) });
    await ui.click('save');
    expect(ui.text('problem')).toContain('没连上 arXiv');
    expect(label(ui)).toBe('重试');
    await ui.click('save');
    expect(ui.asked()).toHaveLength(2);
  });
  test('PDF 也没读出来：交给 AI；断线时先重试', async () => {
    const fail = (pdfError) => () => ({ ok: false, errorCode: 'NO_HTML', error: 'x', pdfError, title: 'T' });
    const { ui, urls } = await asking(fail('pdf_no_text'));
    expect(ui.text('problem')).toContain('扫描版');
    expect(label(ui)).toBe('打开 DeepSeek 和 PDF');
    await ui.click('save');
    expect(urls()).toEqual(['https://arxiv.org/pdf/2401.00001', 'https://chat.deepseek.com/']);
    const off = await asking(fail('pdf_network'));
    expect(label(off.ui)).toBe('重试');
    expect(off.ui.$('pdf-hand').textContent).toBe('打开 DeepSeek 和 PDF');
  });
  test('只复制时没读出来：还是给解析和下载', async () => {
    const ui = await open({ reply: () => ({ ok: false, errorCode: 'NO_HTML', error: 'x', pdfError: 'pdf_no_text', title: 'T' }) });
    await ui.click('copy');
    expect(label(ui)).toBe('用 PaddleOCR 转换 PDF');
    expect(ui.$('pdf-instead')).toBeTruthy();
    expect(ui.text('problem')).toContain(zh.pdf_scan_parse);
  });
});

test('几篇一起问，有一篇不完整：写明几篇里有几篇，下面的按钮只管本页', async () => {
  const all = [['abs/2401.00001', 1], ['abs/1706.03762', 2]].map(([p, id]) => ({ id, url: `https://arxiv.org/${p}`, title: `[x] Paper ${id}`, status: 'complete' }));
  const sendMessage = jest.fn(async (id) => (id === 2 ? { ok: false, errorCode: 'NO_HTML', error: 'x', pdfError: 'pdf_no_text', title: 'Paper 2' } : { ok: true, markdown: '# Paper 1' }));
  const ui = await open({ chrome: { tabs: { sendMessage, query: async ({ active }) => (active ? all.slice(0, 1) : all), get: async (id) => all.find((x) => x.id === id), create: jest.fn(async () => {}) } } });
  ui.$('together').checked = true;
  ui.$('together').dispatchEvent(new ui.window.Event('change'));
  await ui.click(ui.document.querySelector('[data-ask="compare"]'));
  await flush();
  expect(ui.text('problem')).toContain('已复制，但 2 篇里有 1 篇不完整');
  expect(['save', 'copy', 'preview'].map((id) => ui.$(id).textContent)).toEqual(['只导出本页', '只复制本页', '挑本页章节']);
});

test('连同打开的论文一起问：摘要页、PDF 和不同版本算同一篇，合成一份', async () => {
  const all = [['abs/2401.00001', 1], ['pdf/2401.00001v2', 2], ['html/1706.03762v7', 3], ['abs/1706.03762', 4], ['list/cs.AI/new', 5]].map(([p, id]) => ({ id, url: `https://arxiv.org/${p}`, title: `[x] Paper ${id}`, status: 'complete' }));
  const sendMessage = jest.fn(async (id) => ({ ok: true, markdown: `# Paper ${id}` }));
  const ui = await open({ chrome: { tabs: { sendMessage, query: async ({ active }) => (active ? all.slice(0, 1) : all), get: async (id) => all.find((x) => x.id === id), create: jest.fn(async () => {}) } } });
  expect(ui.text('ask')).toContain('带上另一个标签页：');
  ui.$('together').checked = true;
  ui.$('together').dispatchEvent(new ui.window.Event('change'));
  await ui.click(ui.document.querySelector('[data-ask="compare"]'));
  await flush();
  expect(navigator.clipboard.writeText.mock.calls.at(-1)[0].match(/^=====.*$/gm)).toEqual(['===== 第 1 篇，共 2 篇：Paper 1 =====', '===== 第 2 篇，共 2 篇：Paper 3 =====']);
});

describe('一起问的另一篇没有网页版', () => {
  const together = async (second) => {
    const all = ['2401.00001', '1706.03762'].map((id, i) => ({ id: i + 1, url: `https://arxiv.org/abs/${id}`, title: `[x] Paper ${i + 1}`, status: 'complete' }));
    const sendMessage = jest.fn(async (id) => (id === 1 ? { ok: true, markdown: '# Paper 1' } : second));
    const ui = await open({ chrome: { tabs: { sendMessage, query: async ({ active }) => (active ? all.slice(0, 1) : all), get: async (id) => all.find((x) => x.id === id), create: jest.fn(async () => {}) } } });
    ui.$('together').checked = true;
    ui.$('together').dispatchEvent(new ui.window.Event('change'));
    await ui.click(ui.document.querySelector('[data-ask="compare"]'));
    await flush();
    return { ui, copied: navigator.clipboard.writeText.mock.calls.at(-1)?.[0] };
  };
  test('用的是 PDF 里的文字：不说成不完整，点一下就去问', async () => {
    const { ui, copied } = await together({ ok: true, markdown: '# Paper 2', fromPdf: { pages: 12, read: 12 } });
    expect(copied).toContain('# Paper 2');
    expect(ui.text('problem')).toMatch(/问题和 2 篇的文字已复制，粘贴就能问.*共 12 页/);
  });
  test('PDF 也没读出来：留下题目，说原因，PDF 一起交给 AI；断线先重取', async () => {
    const lost = (pdfError) => together({ ok: false, errorCode: 'NO_HTML', error: 'x', pdfError, title: 'Second' });
    let { ui, copied } = await lost('pdf_no_text');
    expect(copied).toMatch(/# Second\n\nhttps:\/\/arxiv\.org\/abs\/1706\.03762/);
    expect(ui.text('problem')).toMatch(/已复制，但 2 篇里有 1 篇不完整.*扫描版/);
    expect(ui.$('problem').querySelector('.btn').textContent).toBe('打开 DeepSeek 和 PDF');
    ({ ui } = await lost('pdf_network'));
    expect(ui.$('problem').querySelector('.btn').textContent).toBe('重新取内容，再复制');
  });
});

test('复制：写进剪贴板，按钮上告诉多少字；BibTeX 断网时用页面信息拼', async () => {
  const ui = await open({ reply: () => ({ ok: true, markdown: '# 论文正文' }) });
  await ui.click('copy');
  const { writeText } = navigator.clipboard;
  expect(writeText).toHaveBeenLastCalledWith('# 论文正文');
  expect(ui.text('copy')).toMatch(/已复制 · 约 [\d.]+ (万)?字/);
  global.fetch = async () => { throw new Error('offline'); };
  await ui.click('more');
  await ui.click('bibtex');
  expect(writeText.mock.calls.at(-1)[0]).toContain('@misc{arxiv240100001');
  expect(ui.text('bibtex')).toBe(zh.popup_quick_bibtex_copied);
});

test('复制时剪贴板被拒：再点只重写剪贴板，不重新转换', async () => {
  const ui = await open({ reply: () => ({ ok: true, markdown: '# 正文' }) });
  navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  await ui.click('copy');
  expect(ui.text('problem') || ui.text('outcome')).toContain('没有复制成功');
  let copied = '';
  navigator.clipboard.writeText = async (text) => { copied = text; };
  await ui.click('copy');
  expect(copied).toBe('# 正文');
  expect(ui.asked()).toHaveLength(1);
});

test('填了 Obsidian 库名：经剪贴板新建笔记；正文不完整时提示', async () => {
  const ui = await open({ sync: { obsidianVault: 'Research' }, reply: () => ({ ok: true, markdown: '# 正文', filename: 'Paper.md', incomplete: true }) });
  await ui.click('save');
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith('# 正文');
  expect(chrome.tabs.update.mock.calls[0][1].url).toBe('obsidian://new?vault=Research&file=Paper&clipboard');
  expect(ui.text('outcome')).toContain(zh.popup_copied_incomplete);
});

describe('失败', () => {
  test('主按钮变成「重试」，重跑同一件事；成功后换成结果', async () => {
    let fail = true;
    const ui = await open({ reply: () => (fail ? { ok: false, error: '断网' } : { ok: true, filename: 'a.md' }) });
    await ui.click('save');
    expect(label(ui)).toBe('重试');
    expect(ui.text('problem')).toBeTruthy();
    fail = false;
    await ui.click('save');
    expect(ui.text('outcome')).toContain('a.md');
    expect(ui.asked().map((m) => m.mode)).toEqual(['markdown', 'markdown']);
  });

  test('转换 PDF 旁边写明什么时候用；没填密钥时先说要申请', async () => {
    const beside = (ui) => ui.$('parse').nextSibling.textContent;
    expect(beside(await open())).toBe(zh.popup_parse_when_key.replace('{provider}', 'PaddleOCR'));
    const ui = await open({ sync: { pdfProvider: 'mineru' }, local: { providerKeys: { mineru: 'fixture' } } });
    expect([ui.$('parse').textContent, beside(ui)]).toEqual(['识别 PDF，公式更全', zh.popup_parse_when.replace('{provider}', 'MinerU')]);
  });

  test('没有 HTML 版：不说失败，主按钮换成解析 PDF，旁边能下载 PDF', async () => {
    const ui = await open({ reply: () => ({ ok: false, error: '没有 HTML', errorCode: 'NO_HTML' }) });
    await ui.click('save');
    expect(label(ui)).toBe('用 PaddleOCR 转换 PDF');
    expect(ui.$('problem').className).not.toContain('is-bad');
    await ui.click('pdf-instead');
    expect(ui.asked().at(-1).mode).toBe('pdf');
  });

  test('页面连不上：给「刷新页面」，点了就刷新', async () => {
    const ui = await open({ reply: () => { throw new Error('Receiving end does not exist'); } });
    await ui.click('save');
    expect(ui.text('problem')).toContain(zh.popup_unreachable);
    await ui.click('refresh');
    expect(chrome.tabs.reload).toHaveBeenCalled();
  });

  test('页面连不上时复制：再点一次照样能重试，不会没反应', async () => {
    const ui = await open({ reply: () => { throw new Error('Receiving end does not exist'); } });
    await ui.click('copy');
    await ui.click('copy');
    expect(ui.asked()).toHaveLength(2);
    expect(ui.text('problem')).toContain(zh.popup_unreachable);
  });

  test('页面说了具体原因：照原话说，不换成笼统的「导出失败」', async () => {
    const ui = await open({ reply: () => ({ ok: false, error: zh.content_error_extension_reloaded }) });
    await ui.click('pdf');
    expect(ui.text('problem').replace(/\s/g, '')).toContain(zh.content_error_extension_reloaded.slice(0, 5));
  });

  test.each([['自己取消保存', { errorCode: 'download_canceled', error: '已取消' }, '已取消'], ['已经有解析任务', { errorCode: 'duplicate', error: '这篇论文已经有任务' }, zh.popup_duplicate_hint]])('%s：不当成失败', async (_name, reply, said) => {
    const ui = await open({ reply: () => ({ ok: false, ...reply }) });
    await ui.click('save');
    expect(ui.$('problem').className).toContain('is-info');
    expect(ui.text('problem')).toContain(said);
  });

  test('解析 PDF 没有 Key：带去设置，不发请求', async () => {
    const ui = await open();
    await ui.click('parse');
    expect(ui.asked()).toHaveLength(0);
    expect(ui.text('problem')).toContain('PaddleOCR');
    expect(label(ui)).toBe(zh.popup_add_key);
    await ui.click('save');
    expect(chrome.tabs.create.mock.calls[0][0].url).toContain('settings.html#pdf');
  });

  test('换了电脑、Key 没同步过来：说明要在这台重新填', async () => {
    const ui = await open({ sync: { pdfProvider: 'paddleocr' } });
    await ui.click('parse');
    expect(ui.text('problem')).toContain(zh.popup_key_here_title.replace('{provider}', 'PaddleOCR'));
  });
});

test('提交 PDF 解析：说「已提交」，不说「已保存」', async () => {
  const ui = await open({ sync: { pdfProvider: 'paddleocr' }, local: { providerKeys: { paddleocr: 'fixture' } }, reply: () => ({ ok: true, submitted: true }) });
  await ui.click('parse');
  expect(ui.asked()[0].mode).toBe('mineru');
  expect(ui.text('outcome')).toContain(zh.content_progress_submitted);
  expect(ui.text('outcome')).not.toContain('已保存');
});

test('解析任务读得比弹窗快也照常列出来', async () => {
  const tasks = [{ id: 'k', status: 'processing', progress: 42, paperInfo: { title: 'Mamba' }, createdAt: 1 }];
  const ui = await open({ chrome: { runtime: { sendMessage: async () => ({ success: true, tasks }) } } });
  expect(ui.text('tasks')).toContain('Mamba');
  expect(ui.text('tasks')).toContain('42%');
});

test('列表页：换成从这一页里挑', async () => {
  const ui = await open({ url: 'https://arxiv.org/list/cs.CL/recent' });
  expect(ui.$('save')?.closest('[hidden]') || !ui.$('save')).toBeTruthy();
  await ui.click('pick');
  expect(chrome.tabs.create.mock.calls[0][0].url).toContain('batch.html?from=');
});

test('不支持的页面：说明能在哪用，给粘贴编号的入口', async () => {
  const ui = await open({ url: 'https://example.com/' });
  expect(ui.document.body.textContent).toContain(zh.popup_unsupported_title);
  await ui.click('batch-paste');
  expect(chrome.tabs.create.mock.calls[0][0].url).toContain('batch.html');
});

describe('快捷键', () => {
  test.each([['Chrome/130', 'chrome://extensions/shortcuts'], ['Chrome/130 Edg/130', 'edge://extensions/shortcuts']])('%s 没设时可以去设', async (userAgent, url) => {
    const ui = await open({ userAgent, chrome: { commands: { getAll: async () => [{ name: 'convert-current-paper', shortcut: '' }] } } });
    await ui.click('set-shortcut');
    expect(chrome.tabs.create.mock.calls[0][0].url).toBe(url);
    expect(ui.$('save').querySelector('kbd').textContent).toBe('');
  });
  test('命令缺失也算没设；Firefox 打不开那个页面，只说明在哪设', async () => {
    const ui = await open({ userAgent: 'Mozilla/5.0 Firefox/142.0', chrome: { commands: { getAll: async () => [] } } });
    expect(ui.$('set-shortcut')).toBeNull();
    expect(ui.document.body.textContent).toContain('附加组件管理器');
  });
});

test('英文界面里没有中文', async () => {
  const ui = await open({ sync: { language: 'en' }, chrome: { tabs: { query: async () => [{ id: 1, url: 'https://arxiv.org/abs/2401.00001', title: 'T' }] } } });
  await ui.click('save');
  expect(ui.document.body.textContent).not.toMatch(/[\u4e00-\u9fff]/);
});

describe('论文正在下载', () => {
  const load = (done, total = 2e6, at = Date.now()) => ({ '2401.00001': { done, total, at } });
  const width = (ui) => ui.$('save').querySelector('.fill').style.scale;
  const pending = () => { let done; const got = new Promise((r) => { done = r; }); return { reply: () => got, done }; };

  test('还没点时写在编号后面，下完就收起；别的论文和早就停掉的不算', async () => {
    const ui = await open();
    expect(ui.text('waiting')).toBe(null);
    await ui.changed('session', 'paperLoads', load(0, 0));
    expect(ui.text('waiting')).toBe('正在等 arXiv 回应…');
    await ui.changed('session', 'paperLoads', load(8e5));
    expect(ui.text('waiting')).toBe('正在备好正文 0.8 / 2.0 MB'); // nothing was clicked yet
    for (const other of [{}, { 9: load(1)['2401.00001'] }, load(8e5, 2e6, Date.now() - 2e5)]) {
      await ui.changed('session', 'paperLoads', other);
      expect(ui.text('waiting')).toBe(null);
    }
  });

  test('点了保存：主按钮写明下载了多少，进度条跟着走，编号后面不重复写', async () => {
    const slow = pending();
    const ui = await open(slow);
    await ui.changed('session', 'paperLoads', load(5e5));
    await ui.click('save');
    expect(label(ui)).toBe('正在下载 0.5 / 2.0 MB');
    expect(width(ui)).toBe('0.25 1');
    expect(ui.text('where')).toBe('可以关掉这个小窗，会继续存取消');
    expect(ui.text('waiting')).toBe(null);
    await ui.changed('session', 'paperLoads', {});
    expect(label(ui)).toBe('正在转换…');
    slow.done({ ok: true, filename: 'a.md' });
    await flush();
    expect(ui.text('outcome')).toContain('已保存');
  });

  test('复制、提问能取消：按钮马上能用，晚到的正文不进剪贴板', async () => {
    for (const [start, stop, where] of [['copy', 'copy-cancel', 'problem'], ['[data-ask="core"]', 'ask-cancel', 'ask']]) {
      const slow = pending();
      const ui = await open(slow);
      const writes = navigator.clipboard.writeText.mock.calls.length;
      await ui.click(ui.$(start) || ui.document.querySelector(start));
      await ui.click(stop);
      expect(ui.text(where)).toContain('已取消，没有复制');
      expect(ui.$('save').hasAttribute('aria-disabled')).toBe(false);
      expect(label(ui)).toBe('导出 Markdown');
      expect(ui.sendMessage.mock.calls.at(-1)[1]).toMatchObject({ type: 'stopReading', read: ui.asked()[0].read });
      slow.done({ ok: true, markdown: '# 晚了' });
      await flush();
      expect(navigator.clipboard.writeText.mock.calls.length).toBe(writes);
      expect(ui.$(stop)?.hidden ?? true).toBe(true);
    }
  });

  test('保存能取消：告诉论文页，结果写成已取消，主按钮回到原样', async () => {
    const slow = pending();
    const ui = await open(slow);
    await ui.click('save');
    await ui.click('cancel');
    expect(ui.sendMessage.mock.calls.at(-1)[1]).toEqual({ type: 'cancelExport' });
    slow.done({ ok: false, errorCode: 'canceled' });
    await flush();
    expect(ui.text('problem')).toContain('已取消，没有保存');
    expect(ui.$('problem').className).toContain('is-info');
    expect(label(ui)).toBe('导出 Markdown');
  });

  test('不知道总大小时只写已下载多少，不画假的比例', async () => {
    const ui = await open(pending());
    await ui.click('save');
    await ui.changed('session', 'paperLoads', load(640000, 0));
    expect(label(ui)).toBe('正在下载 640 KB');
    expect(width(ui)).toBeFalsy();
  });

  test('复制写在复制按钮上，提问写在问题上面；存 PDF 不受影响', async () => {
    let ui = await open(pending());
    await ui.click('copy');
    await ui.changed('session', 'paperLoads', load(5e5));
    expect(ui.text('copy')).toBe('复制中 0.5/2.0 MB');
    expect(ui.$('copy').getAttribute('aria-busy')).toBe('true');
    expect(ui.$('preview').hasAttribute('aria-busy')).toBe(false);
    expect(ui.text('where')).toBe('关掉这个小窗会停下');
    ui = await open(pending());
    await ui.click(ui.document.querySelector('[data-ask="core"]'));
    await ui.changed('session', 'paperLoads', load(5e5));
    expect(ui.document.querySelector('.ask-hint').textContent).toBe('下载 0.5/2.0 MB。关掉这个小窗会停下，问题会留着');
    expect(ui.document.querySelector('.ask-after').hidden).toBe(false);
    expect(ui.$('where').inert).toBe(true); // 说的是导出，现在不能点
    const rows = [...ui.document.querySelectorAll('[data-ask]')];
    expect(rows.map((x) => x.classList.contains('is-asked'))).toEqual([true, false, false]);
    expect(rows[0].textContent).toBe('讲清思路下载 0.5/2.0 MB');
    expect(rows[1].textContent).toBe('结论可靠吗逐条看证据、弱点和局限');
    expect(rows.map((x) => x.querySelector('.spinner').hidden)).toEqual([false, true, true]);
    ui = await open(pending());
    await ui.click('pdf');
    await ui.changed('session', 'paperLoads', load(5e5));
    expect(label(ui)).toBe(zh.content_progress_downloading);
  });
});
