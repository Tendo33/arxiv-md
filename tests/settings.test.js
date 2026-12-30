// 设置页：改了就存、存在哪、各种提示，以及 PDF 服务和 Key
import { translations } from '../src/config/locales';
import { flush, openPage, src } from './helpers/page';

const zh = translations.zh;

const later = () => new Promise((r) => { setTimeout(r, 20); });

async function open({ hash = '', ...options } = {}) {
  jest.resetModules();
  const page = openPage(src('ui/settings/settings.html'), { url: `https://ext.test/settings.html${hash}`, ...options });
  require('../src/ui/settings/settings.js');
  for (let i = 0; i < 50 && !page.$('row-language'); i++) await new Promise((r) => { setTimeout(r, 5); });
  await flush();
  const { document, window, $ } = page;
  const change = async (el, value) => {
    if (typeof value === 'boolean') el.checked = value; else if (el.type === 'radio') el.checked = true; else el.value = value;
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
    await flush();
  };
  const type = (id, value, inputType = 'insertText') => { $(id).value = value; $(id).dispatchEvent(Object.assign(new window.Event('input', { bubbles: true }), { inputType })); };
  const radio = (name, value) => document.querySelector(`input[name="${name}"][value="${value}"]`);
  const active = () => [...document.querySelectorAll('[data-panel]')].filter((p) => !p.hidden).map((p) => p.dataset.panel);
  const leave = async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new window.Event('visibilitychange'));
    await flush();
  };
  return { ...page, change, type, radio, active, leave, sync: chrome.storage.sync.data, local: chrome.storage.local.data };
}

test('没有保存按钮：开关、选项、文字改了就存，并在旁边说已保存', async () => {
  const ui = await open();
  await ui.change(ui.$('showNotifications'), false);
  await ui.change(ui.radio('conversionMode', 'always'));
  await ui.change(ui.$('customTags'), 'reading, AI');
  expect(ui.sync).toMatchObject({ showNotifications: false, conversionMode: 'always', customTags: 'reading, AI' });
  expect(ui.text('save-state')).toContain('已保存');
});

test('存不进去：说没有保存，不说已保存', async () => {
  const ui = await open();
  chrome.storage.sync.set = async () => { throw new Error('quota'); };
  await ui.change(ui.$('autoConvert'), true);
  expect(ui.$('save-state').className).toContain('bad');
  expect(ui.text('save-state')).not.toContain('已保存');
});

test.each(['obsidianVault', 'customTags'])('光标还在 #%s 里就关掉标签页，也会存', async (id) => {
  const ui = await open();
  ui.type(id, 'My Notes');
  await ui.leave();
  expect(ui.sync[id]).toBe('My Notes');
});

test('文件名模板：边打边看例子，写错了说明原因、不存', async () => {
  const ui = await open();
  ui.type('filenameTemplate', '{id} {title}');
  expect(ui.text('preview-filenameTemplate')).toMatch(/1706\.03762 Attention/);
  await ui.change(ui.$('filenameTemplate'), 'a/b');
  expect(ui.sync.filenameTemplate).not.toBe('a/b');
  expect(ui.text('note-filenameTemplate')).toBeTruthy();
  await chrome.storage.sync.set({ themePreference: 'dark' }); // 别处改了设置，填错的内容和原因还在
  await flush();
  expect(ui.$('filenameTemplate').value).toBe('a/b');
  expect(ui.text('note-filenameTemplate')).toBeTruthy();
});

describe('打开哪一栏', () => {
  test('设置还没读完时点了别的栏，读完后留在那一栏', async () => {
    const ui = await open();
    await ui.click(ui.document.querySelector('[data-tab="pdf"]'));
    expect(ui.active()).toEqual(['pdf']);
  });
  test('链接指到某一项，就打开它所在的栏', async () => {
    const ui = await open({ hash: '#reset-settings' });
    expect(ui.active()).toEqual([ui.$('reset-settings').closest('[data-panel]').dataset.panel]);
    expect(ui.active()).toEqual(['advanced']);
    expect((await open({ hash: '#pdf' })).active()).toEqual(['pdf']);
  });
});

describe('PDF 服务和 Key', () => {
  test('两个服务；换服务直接存，Key 跟着换', async () => {
    const ui = await open({ sync: { pdfProvider: 'paddleocr' }, local: { providerKeys: { paddleocr: 'p-key', mineru: 'm-key' } } });
    expect([...ui.document.querySelectorAll('input[name="pdfProvider"]')].map((x) => x.value)).toEqual(['paddleocr', 'mineru']);
    expect(ui.radio('pdfProvider', 'paddleocr').checked).toBe(true);
    expect(ui.$('providerKey').value).toBe('p-key');
    await ui.change(ui.radio('pdfProvider', 'mineru'));
    expect(ui.sync.pdfProvider).toBe('mineru');
    expect(ui.$('providerKey').value).toBe('m-key');
    expect(ui.$('row-providerKey').textContent).toContain('MinerU');
    expect(ui.$('reinit')).toBeNull(); // 网络规则只和 PaddleOCR 有关
  });
  test('没选过：默认 PaddleOCR；老用户只填过 MinerU 的 Key，就还是 MinerU', async () => {
    expect((await open()).radio('pdfProvider', 'paddleocr').checked).toBe(true);
    expect((await open({ local: { providerKeys: { mineru: 'k' } } })).radio('pdfProvider', 'mineru').checked).toBe(true);
  });
  test('Key 只存在本机、去掉空格；粘贴进来马上存；平时看不见', async () => {
    const ui = await open();
    expect(ui.$('providerKey').getAttribute('type')).toBe('password');
    await ui.change(ui.$('providerKey'), '  fixture-paddle  ');
    expect(ui.local.providerKeys).toEqual({ paddleocr: 'fixture-paddle' });
    expect(JSON.stringify(ui.sync)).not.toContain('fixture');
    ui.type('providerKey', 'pasted-key-1', 'insertFromPaste');
    await flush();
    expect(ui.local.providerKeys).toEqual({ paddleocr: 'pasted-key-1' });
  });
  test('别的设备上选过服务，这台没有 Key：说要在这台重新填', async () => {
    const hint = zh.pdf_key_here.replaceAll('{provider}', 'PaddleOCR');
    expect((await open({ sync: { pdfProvider: 'paddleocr' } })).$('row-providerKey').textContent).toContain(hint);
    expect((await open()).$('row-providerKey').textContent).not.toContain(hint);
    expect((await open({ sync: { pdfProvider: 'paddleocr' }, local: { providerKeys: { paddleocr: 'k' } } })).$('row-providerKey').textContent).not.toContain(hint);
  });
  test('测试连接：没填不发请求；空的 403 说和 Key 无关，不把状态码给用户看', async () => {
    const ui = await open();
    global.fetch = jest.fn(async () => ({ ok: false, status: 403, headers: { get: () => null }, text: async () => '', json: async () => { throw new Error('empty'); } }));
    await ui.click('test-providerKey');
    await later();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(ui.$('note-providerKey').textContent).toBe(zh.token_empty_error);
    ui.type('providerKey', 'fixture-key');
    await ui.click('test-providerKey');
    await later();
    expect(global.fetch.mock.calls[0][1].method).toBe('GET');
    expect(ui.$('note-providerKey').textContent).toMatch(/与 Key 或额度无关/);
    expect(ui.$('note-providerKey').textContent).not.toMatch(/403|PROVIDER|\{/);
  });
  test('取 Key、两家的隐私说明都在新标签页打开', async () => {
    const ui = await open();
    const links = [...ui.document.querySelectorAll('[data-panel="pdf"] a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://aistudio.baidu.com/account/accessToken', 'https://www.baidu.com/duty/yinsiquan.html', 'https://sso.openxlab.org.cn/protocol/privacy']);
    for (const a of links) { expect(a.getAttribute('target')).toBe('_blank'); expect(a.getAttribute('rel')).toContain('noopener'); }
  });
  test('整页都不碰 chrome.permissions，也没有本地服务地址', async () => {
    const touched = jest.fn();
    const ui = await open({ chrome: { permissions: new Proxy({}, { get: (_t, key) => { touched(key); return async () => false; } }) } });
    await ui.change(ui.radio('pdfProvider', 'mineru'));
    expect(touched).not.toHaveBeenCalled();
    expect(ui.document.querySelector('[data-panel="pdf"]').textContent).not.toMatch(/localhost|127\.0\.0\.1/);
  });
});

test('恢复默认：先问，不删保存去处、Key、配对密钥和导出记录', async () => {
  const keep = { providerKeys: { paddleocr: 'k' }, recentExports: [{ title: 'T' }], mcpToken: 'x' };
  const ui = await open({ sync: { filenameTemplate: '{id}', themePreference: 'dark', obsidianVault: 'Notes' }, local: { ...keep } });
  await ui.click('reset-settings');
  expect(ui.sync.filenameTemplate).toBe('{id}');
  await ui.click(ui.document.querySelector('dialog .btn-main'));
  await flush();
  expect(ui.sync.filenameTemplate).toBeUndefined();
  expect(ui.sync.obsidianVault).toBe('Notes');
  expect(ui.local).toMatchObject(keep);
});

test('关于：使用统计和版本号都从真实数据来', async () => {
  const ui = await open({ local: { statistics: { totalConversions: 12, ar5ivSuccess: 9, mineruSuccess: 2, pdfFallback: 1 } }, sync: { statistics: { totalConversions: 12, ar5ivSuccess: 9, mineruSuccess: 2, pdfFallback: 1 } } });
  expect(ui.$('totalConversions').textContent).toBe('12');
  expect(ui.document.querySelector('[data-panel="about"]').textContent).toContain('v1.0');
});

test.each(['zh', 'en'])('%s 界面没有漏掉的文字', async (language) => {
  const ui = await open({ sync: { language } });
  const texts = [...ui.document.querySelectorAll('h2, h3, .label, .words p, .note, button:not(.code), .lead')].map((x) => [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(''));
  expect(texts.join('\n')).not.toMatch(/undefined|null|NaN/);
  if (language === 'en') expect(texts.filter((x) => x !== '中文').join('\n')).not.toMatch(/[\u4e00-\u9fff]/);
});
