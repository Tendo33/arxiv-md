// C-2 补测：forceMineru 路由不改变「无 Token」时的 ar5iv / PDF 原路径
jest.mock('@background/deliver', () => ({ __esModule: true, deliverNote: jest.fn(async ({ filename }) => ({ target: 'download', path: filename, images: 0, imagesFailed: 0 })) }));
jest.mock('@utils/storage', () => ({
  __esModule: true,
  default: {
    getConversionMode: jest.fn(), getPdfParseReadiness: jest.fn(async function () { return { ready: !!(await this.getMinerUToken()), provider: 'mineru' }; }), getMinerUToken: jest.fn(), getIncludeMetadata: jest.fn(async () => true),
    incrementConversion: jest.fn(async () => {}),
  },
}));
jest.mock('@core/converter/ar5iv-converter', () => ({ __esModule: true, default: { convert: jest.fn() } }));
jest.mock('@utils/chrome-downloads', () => ({
  __esModule: true, downloadFile: jest.fn(async () => {}), showNotification: jest.fn(),
}));
import storage from '@utils/storage';
import ar5iv from '@core/converter/ar5iv-converter';
import { downloadFile, showNotification } from '@utils/chrome-downloads';
import { deliverNote } from '@background/deliver';
import converter from '@core/converter';

const paper = (extra = {}) => ({ arxivId: '2401.00001', title: 'T', ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  converter._convertWithMinerU = jest.fn(async () => ({ success: true, tier: 'mineru' }));
});

describe('没有网页版时保存、提问或复制：读 PDF 里的文字', () => {
  const text = { markdown: '## 1 Introduction\n\nBody', pages: 3, read: 3 };
  const reader = { available: jest.fn(() => true), read: jest.fn(async () => text) };
  const copy = (extra) => converter.convert(paper({ copyOnly: true, authors: ['A. Author'], abstract: 'We show a thing.', ...extra }));
  beforeEach(() => { storage.getConversionMode.mockResolvedValue('fast'); storage.getMinerUToken.mockResolvedValue(null); converter.setPdfReader(reader); ar5iv.convert.mockRejectedValue(Object.assign(new Error('x'), { code: 'NO_HTML' })); });
  afterEach(() => converter.setPdfReader(null));
  test('带上题录、来历说明和摘要；不下载、不解析', async () => {
    const r = await copy();
    expect(r).toMatchObject({ success: true, fromPdf: { pages: 3, read: 3 } });
    expect(r.markdown).toMatch(/^---\n[\s\S]*source: pdf-text[\s\S]*# T\n[\s\S]*A\. Author[\s\S]*PDF text layer[\s\S]*## Abstract\n\nWe show a thing\.\n\n## 1 Introduction/);
    expect(reader.read.mock.calls[0][0]).toBe('https://arxiv.org/pdf/2401.00001.pdf');
    expect(downloadFile).not.toHaveBeenCalled();
  });
  test('正文里已经有摘要时不重复；只读了前几页要写明', async () => {
    reader.read.mockResolvedValueOnce({ markdown: 'Abstract— We show a  thing. More', pages: 900, read: 300 });
    const { markdown } = await copy();
    expect(markdown).not.toContain('## Abstract');
    expect(markdown).toContain('first 300 of 900 pages');
  });
  test('保存：同一份文字存成 Markdown 文件，结果里写明来自 PDF', async () => {
    const r = await converter.convert(paper());
    expect(r).toMatchObject({ success: true, fromPdf: { pages: 3, read: 3 } });
    expect(deliverNote).toHaveBeenCalledTimes(1);
    expect(deliverNote.mock.calls[0][0]).toMatchObject({ filename: expect.stringMatching(/\.md$/), markdown: expect.stringContaining('PDF text layer') });
    expect(downloadFile).not.toHaveBeenCalled();
    expect(showNotification.mock.calls.flat().join(' ')).toMatch(/PDF 里的文字|text of the PDF/);
  });
  test('保存时没读出来或中途取消：一个文件也不存', async () => {
    reader.read.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'pdf_no_text' }));
    expect(await converter.convert(paper())).toMatchObject({ success: false, errorCode: 'NO_HTML', pdfError: 'pdf_no_text' });
    reader.read.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'canceled' }));
    await expect(converter.convert(paper())).rejects.toMatchObject({ code: 'canceled' });
    expect(deliverNote).not.toHaveBeenCalled();
  });
  test('限流时、读不了 PDF 的浏览器里都不读', async () => {
    reader.available.mockReturnValueOnce(false);
    expect(await converter.convert(paper())).toMatchObject({ success: false, errorCode: 'NO_HTML' });
    reader.available.mockReturnValueOnce(false);
    expect(await copy()).toMatchObject({ success: false, errorCode: 'NO_HTML' });
    ar5iv.convert.mockRejectedValue(Object.assign(new Error('x'), { code: 'SOURCE_BUSY' }));
    expect(await copy()).toMatchObject({ success: false, errorCode: 'SOURCE_BUSY' });
    expect(reader.read).not.toHaveBeenCalled();
  });
  test('没读出来：带上原因；取消往外抛', async () => {
    reader.read.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'pdf_no_text' }));
    expect(await copy()).toMatchObject({ success: false, errorCode: 'NO_HTML', pdfError: 'pdf_no_text', title: 'T' });
    reader.read.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'canceled' }));
    await expect(copy()).rejects.toMatchObject({ code: 'canceled' });
  });
});

describe('无 Key 的标准导出', () => {
  beforeEach(() => { storage.getConversionMode.mockResolvedValue('fast'); storage.getMinerUToken.mockResolvedValue(null); });
  test('ar5iv 成功 → 仍走 Tier 1，不碰 MinerU', async () => {
    ar5iv.convert.mockResolvedValue({ markdown: '# x\n\nbody', title: 'T', metadata: { source: 'ar5iv' } });
    const r = await converter.convert(paper());
    expect(r.success).toBe(true);
    expect(r.markdown).toBe('# x\n\nbody');
    expect(converter._convertWithMinerU).not.toHaveBeenCalled();
    expect(downloadFile).not.toHaveBeenCalled();
  });
  test.each(['NO_HTML', 'EMPTY_HTML', 'SOURCE_BUSY'])('转换失败 %s → 原样返回原因，不下载 PDF、不提交解析', async (code) => {
    ar5iv.convert.mockRejectedValue(Object.assign(new Error('x'), { code }));
    const r = await converter.convert(paper());
    expect(r).toMatchObject({ success: false, errorCode: code });
    expect(downloadFile).not.toHaveBeenCalled();
    expect(converter._convertWithMinerU).not.toHaveBeenCalled();
  });
  test('点了 PDF 解析但没有 Key → NEED_KEY，不悄悄改走 HTML', async () => {
    const r = await converter.convert(paper({ forceMineru: true }));
    expect(r).toMatchObject({ success: false, errorCode: 'NEED_KEY', provider: 'mineru' });
    expect(ar5iv.convert).not.toHaveBeenCalled();
  });
});

test('ALWAYS_MINERU 但无 Token → 仍走分层策略（原行为）', async () => {
  storage.getConversionMode.mockResolvedValue('always');
  storage.getMinerUToken.mockResolvedValue('');
  ar5iv.convert.mockResolvedValue({ markdown: 'm', metadata: {} });
  await converter.convert(paper());
  expect(converter._convertWithMinerU).not.toHaveBeenCalled();
  expect(ar5iv.convert).toHaveBeenCalled();
});

test('有 Token：fast 模式默认不走 MinerU，forceMineru 才走', async () => {
  storage.getConversionMode.mockResolvedValue('fast');
  storage.getMinerUToken.mockResolvedValue('tok');
  ar5iv.convert.mockResolvedValue({ markdown: 'm', metadata: {} });
  await converter.convert(paper());
  expect(converter._convertWithMinerU).not.toHaveBeenCalled();
  await converter.convert(paper({ forceMineru: true }));
  expect(converter._convertWithMinerU).toHaveBeenCalledTimes(1);
});
