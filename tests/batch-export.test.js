// 批量里没有 HTML 版的论文：读 PDF 里的文字；读不出来时，是这一篇的事还是整批的事
jest.mock('@core/paper-export', () => ({ __esModule: true, exportArxivPaper: jest.fn() }));
jest.mock('@background/deliver', () => ({ __esModule: true, deliverNote: jest.fn(async ({ filename }) => ({ path: filename })) }));
jest.mock('@utils/storage', () => ({ __esModule: true, default: { getExportOptions: async () => ({}), getIncludeMetadata: async () => true, incrementConversion: async () => {} } }));
jest.mock('@background/batch-queue', () => ({ __esModule: true, ...jest.requireActual('@background/batch-queue'), throttledFetch: (work) => work })); // 请求之间的间隔不真等
import { exportArxivPaper } from '@core/paper-export';
import { deliverNote } from '@background/deliver';
import { exportBatchPaper } from '@background/batch-export';
import { BatchStop } from '@background/batch-queue';

const info = { arxivId: '2401.00001', title: 'T' };
const failed = (code, extra) => Object.assign(new Error('x'), { code }, extra);
const pdf = (readPdf, canReadPdf = true) => ({ canReadPdf, readPdf: jest.fn(readPdf) });
const run = (reader) => exportBatchPaper('2401.00001', 'download', reader);

beforeEach(() => {
  deliverNote.mockClear();
  exportArxivPaper.mockRejectedValue(failed('NO_HTML', { paperInfo: info }));
});

test('存下 PDF 里的文字，并记下来历', async () => {
  const reader = pdf(async () => ({ filename: 'T.md', markdown: 'text', fromPdf: { pages: 3, read: 3 } }));
  expect(await run(reader)).toMatchObject({ title: 'T', path: 'T.md', fromPdf: true });
  expect(reader.readPdf.mock.calls[0][0]).toBe(info);
  expect(deliverNote.mock.calls[0][0]).toMatchObject({ markdown: 'text', filename: 'T.md' });
});

test('扫描版只记在这一篇上；arXiv 忙就等一等再来；断线停下整批', async () => {
  const outcome = (code) => run(pdf(async () => { throw failed(code); })).catch((e) => [e.code, e instanceof BatchStop]);
  expect(await outcome('pdf_no_text')).toEqual(['pdf_no_text', false]);
  expect(await outcome('pdf_missing')).toEqual(['pdf_missing', false]);
  expect(await outcome('pdf_http')).toEqual(['SOURCE_BUSY', false]);
  expect(await outcome('pdf_network')).toEqual(['NETWORK_OFFLINE', true]);
  expect(deliverNote).not.toHaveBeenCalled();
});

test('有 HTML 版、arXiv 限流，或浏览器读不了 PDF：不读', async () => {
  const reader = pdf(async () => { throw new Error('读了'); });
  exportArxivPaper.mockRejectedValueOnce(failed('SOURCE_BUSY'));
  await expect(run(reader)).rejects.toMatchObject({ code: 'SOURCE_BUSY' });
  exportArxivPaper.mockResolvedValueOnce({ title: 'T', filename: 'T.md', content: `# T\n\n${'Body text. '.repeat(80)}`, source: 'html' });
  expect(await run(reader)).toMatchObject({ path: 'T.md', fromPdf: false });
  const firefox = pdf(reader.readPdf, false);
  await expect(run(firefox)).rejects.toMatchObject({ code: 'NO_HTML' });
  expect(reader.readPdf).not.toHaveBeenCalled();
});
