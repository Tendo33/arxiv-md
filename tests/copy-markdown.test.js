// 复制 Markdown（与 zhihu-md / journal-md 弹窗对齐）：只取 HTML 正文，不落盘、不降级 PDF
jest.mock('@background/deliver', () => ({ __esModule: true, deliverNote: jest.fn(async ({ filename }) => ({ target: 'download', path: filename, images: 0, imagesFailed: 0 })) }));
jest.mock('@utils/storage', () => ({
  __esModule: true,
  default: {
    getConversionMode: jest.fn(),
    getPdfParseReadiness: jest.fn(async () => ({ ready: true, provider: 'paddleocr' })),
    getMinerUToken: jest.fn(async () => 'tok'),
    getIncludeMetadata: jest.fn(async () => true),
    incrementConversion: jest.fn(async () => {}),
  },
}));
jest.mock('@core/converter/ar5iv-converter', () => ({ __esModule: true, default: { convert: jest.fn() } }));
jest.mock('@utils/chrome-downloads', () => ({
  __esModule: true, generateFilename: jest.fn(() => 'p.md'), downloadFile: jest.fn(async () => {}), showNotification: jest.fn(),
}));
import { deliverNote } from '@background/deliver';
import fs from 'fs';
import path from 'path';
import storage from '@utils/storage';
import ar5iv from '@core/converter/ar5iv-converter';
import { downloadFile } from '@utils/chrome-downloads';
import converter from '@core/converter';
import { translations } from '../src/config/locales';

const paper = (extra = {}) => ({ arxivId: '2401.00001', title: 'T', ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  converter._convertWithMinerU = jest.fn(async () => ({ success: true, tier: 'mineru' }));
  storage.getConversionMode.mockResolvedValue('always');
});

describe('copyOnly：只复制，不下载', () => {
  test('HTML 版可用 → 返回 markdown，不写文件、不计入导出次数、不提交 PDF 解析', async () => {
    ar5iv.convert.mockResolvedValue({ markdown: '# x\n\nbody', title: 'T', metadata: { source: 'ar5iv' } });
    const r = await converter.convert(paper({ copyOnly: true }));
    expect(r.success).toBe(true);
    expect(r.markdown).toBe('# x\n\nbody');
    expect(deliverNote).not.toHaveBeenCalled();
    expect(storage.incrementConversion).not.toHaveBeenCalled();
    expect(converter._convertWithMinerU).not.toHaveBeenCalled();
    expect(downloadFile).not.toHaveBeenCalled();
  });

  test('没有 HTML 版 → 明确告知无法复制，不偷偷下载 PDF', async () => {
    ar5iv.convert.mockRejectedValue(Object.assign(new Error('404'), { code: 'NO_HTML' }));
    const r = await converter.convert(paper({ copyOnly: true }));
    expect(r.success).toBe(false);
    expect(r.errorCode).toBe('NO_HTML');
    expect(downloadFile).not.toHaveBeenCalled();
    expect(deliverNote).not.toHaveBeenCalled();
  });

  test('正文可能不完整 → 复制结果带上完整性信息，弹窗能和导出一样提示', async () => {
    ar5iv.convert.mockResolvedValue({
      markdown: '# x\n\nbody text',
      title: 'T',
      metadata: { source: 'ar5iv' },
      integrity: { complete: false, source: { headings: 10 }, exported: { headings: 4 } },
    });
    const r = await converter.convert(paper({ copyOnly: true }));
    expect(r.success).toBe(true);
    expect(r.incomplete).toBe(true);
    expect(r.integrity).toEqual({ expectedSections: 10, exportedSections: 4 });
  });
});

describe('popup 入口', () => {
  const html = fs.readFileSync(path.join(__dirname, '../src/ui/popup/popup.html'), 'utf8');

  test('弹窗里有「复制 Markdown」按钮，和导出、PDF 解析并列', () => {
    expect(html).toMatch(/id="copyBtn"/);
    expect(html).toMatch(/id="copyBtn"[^>]*data-i18n="popup_btn_copy"|data-i18n="popup_btn_copy"/);
  });

  test('中英文案齐全，英文里没有中文', () => {
    for (const k of ['popup_btn_copy', 'popup_copying', 'popup_copied', 'popup_copy_failed', 'popup_copy_failed_hint']) {
      expect(translations.zh[k]).toBeTruthy();
      expect(translations.en[k]).toBeTruthy();
      expect(translations.en[k]).not.toMatch(/[一-鿿]/);
    }
  });
});
