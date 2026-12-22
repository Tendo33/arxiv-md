// batch6：converter 系统通知走 locales（zh/en）；不再出现 MinerU 旧名；失败通知不透出原始 error.message
jest.mock('@background/deliver', () => ({ __esModule: true, deliverNote: jest.fn(async ({ filename }) => ({ target: 'download', path: filename, images: 0, imagesFailed: 0 })) }));
jest.mock('@utils/storage', () => ({
  __esModule: true,
  default: {
    getConversionMode: jest.fn(async () => 'fast'), getPdfParseReadiness: jest.fn(async function () { return { ready: !!(await this.getMinerUToken()), provider: 'mineru' }; }), getMinerUToken: jest.fn(async () => 'tok'),
    getIncludeMetadata: jest.fn(async () => true), incrementConversion: jest.fn(async () => {}),
    getLanguage: jest.fn(async () => 'zh'),
  },
}));
jest.mock('@core/converter/ar5iv-converter', () => ({ __esModule: true, default: { convert: jest.fn() } }));
jest.mock('@utils/chrome-downloads', () => ({
  __esModule: true, generateFilename: jest.fn(() => 'p.pdf'), downloadFile: jest.fn(async () => {}), showNotification: jest.fn(),
  downloadFailureKind: jest.requireActual('@utils/chrome-downloads').downloadFailureKind,
}));
import storage from '@utils/storage';
import ar5iv from '@core/converter/ar5iv-converter';
import { downloadFile, showNotification } from '@utils/chrome-downloads';
import converter from '@core/converter';
import { translations } from '@config/locales';

const paper = { arxivId: '2401.00001', title: 'T' };
const last = () => showNotification.mock.calls[showNotification.mock.calls.length - 1];
const RAW = 'net::ERR_SECRET_DETAIL https://x/y?token=abc';

beforeEach(() => { jest.clearAllMocks(); });

describe.each([['zh'], ['en']])('语言 %s', (lang) => {
  const t = translations[lang];
  beforeEach(() => storage.getLanguage.mockResolvedValue(lang));

  test('转换完成', async () => {
    ar5iv.convert.mockResolvedValue({ markdown: '# x\n\nbody', metadata: { source: 'ar5iv' } });
    await converter.convert(paper);
    expect(last()[0]).toBe(t.notify_done_title);
    expect(last()[1]).toContain('ar5iv');
  });
  test('没有状态卡的页面：失败时用通知说明原因，不透出原始错误；有状态卡时不重复通知', async () => {
    ar5iv.convert.mockRejectedValue(Object.assign(new Error(RAW), { code: 'NO_HTML' }));
    await converter.convert(paper);
    expect(showNotification).not.toHaveBeenCalled();
    await converter.convert({ ...paper, notifyFailure: true });
    expect(last()).toEqual([t.notify_no_html_title, t.notify_no_html_body, 'basic']);
    expect(downloadFile).not.toHaveBeenCalled();
  });
  test('直接下载 PDF 成功 / 失败', async () => {
    await converter.downloadPdf(paper);
    expect(last()[0]).toBe(t.notify_pdf_saved_title);
    downloadFile.mockRejectedValueOnce(new Error(RAW));
    const r = await converter.downloadPdf(paper);
    expect(last()).toEqual([t.notify_download_failed_title, t.notify_download_failed_body, 'basic']);
    expect(r.error).toBe(RAW); // 返回值保留细节供调用方日志
  });
  test('PDF 解析任务已提交（不再用 MinerU 旧名）', async () => {
    // content script 分支（background 分支动态 import @background，jest 下不可解析；由下方源码检查兜底）
    global.chrome = { runtime: { sendMessage: (msg, cb) => cb({ success: true, taskId: 't1' }) }, storage: { local: { get: async (k) => ({ [k]: 1 }) } } };
    await converter._convertWithMinerU(paper);
    await new Promise((r) => setTimeout(r, 0));
    expect(last()[0]).toBe(t.notify_task_submitted_title);
    expect(last()[1]).toContain('T');
    delete global.chrome;
  });
});

test('converter 源码不再硬编码通知文案', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/core/converter/index.js'), 'utf8');
  expect(src).not.toMatch(/MinerU 任务已提交|转换完成|已保存为 PDF|PDF 已保存/);
  expect(src).not.toMatch(/showNotification\([^)]*error\.message/s);
});

test('所有通知不含原始错误和 MinerU 字样；zh/en key 对齐', () => {
  for (const lang of ['zh', 'en']) {
    const keys = Object.keys(translations[lang]).filter((k) => /^notify_(done|task_submitted|no_html|source_busy|offline|convert_failed|pdf_saved|download_failed)_/.test(k));
    expect(keys).toEqual(Object.keys(translations.en).filter((k) => keys.includes(k)));
    expect(keys.length).toBeGreaterThan(20);
    keys.forEach((k) => expect(translations[lang][k]).not.toMatch(/MinerU/));
  }
  for (const c of showNotification.mock.calls) expect(c.join(' ')).not.toContain('ERR_SECRET');
});
