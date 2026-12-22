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
  __esModule: true, generateFilename: jest.fn(() => 'p.md'), downloadFile: jest.fn(async () => {}), showNotification: jest.fn(),
}));
import storage from '@utils/storage';
import ar5iv from '@core/converter/ar5iv-converter';
import { downloadFile } from '@utils/chrome-downloads';
import converter from '@core/converter';

const paper = (extra = {}) => ({ arxivId: '2401.00001', title: 'T', ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  converter._convertWithMinerU = jest.fn(async () => ({ success: true, tier: 'mineru' }));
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
