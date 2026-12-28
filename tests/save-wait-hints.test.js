/** 等用户在保存窗口里选位置时说清楚；窗口开了很久也不算失败，不给「重试」 */
import { parseHTML } from 'linkedom';
import { onNextOutcome, setProgressText, showNotSavedYet, updateProgressUI } from '../src/content/progress-ui';
import { ctxBadgeState } from '../src/ui/popup/ctx-badge';
import { translations } from '../src/config/locales';

const mockDownload = jest.fn();
jest.mock('@utils/chrome-downloads', () => ({ __esModule: true, downloadBlob: (...a) => mockDownload(...a) }));
import { deliverNote } from '@background/deliver';

beforeEach(() => {
  const { document, window } = parseHTML(`<!doctype html><html><body>
    <div class="arxiv-md-progress"><div class="progress-row">
    <span class="progress-text"></span><span class="progress-percent"></span></div>
    <div class="progress-detail"></div></div></body></html>`);
  Object.assign(global, { document, window });
  global.chrome = { storage: { sync: { get: async () => ({}) } }, runtime: { sendMessage: jest.fn(async () => {}) } };
  setProgressText(translations.zh);
});

test('保存窗口开着：后台报告 saving，页面写「请在保存窗口里选择位置…」', async () => {
  const stages = [];
  mockDownload.mockImplementation(async (blob, filename, { onWaiting }) => { onWaiting(); return 1; });
  await deliverNote({ markdown: '# T', filename: 'T.md', target: 'download', onProgress: (p) => stages.push(p) });
  expect(stages).toEqual([{ stage: 'saving' }]);
  updateProgressUI({ stage: 'checking' });
  updateProgressUI(stages[0]);
  expect(document.querySelector('.progress-text').textContent).toBe('请在保存窗口里选择位置…');
});

test('满 4 分钟：标题是「还没有保存完」，只有「关闭」，快捷键徽标不报错', () => {
  let outcome;
  onNextOutcome((x) => { outcome = x; });
  showNotSavedYet();
  const box = document.querySelector('.arxiv-md-progress');
  expect(box.querySelector('.progress-text').textContent).toBe('还没有保存完');
  expect(box.querySelector('.progress-detail').textContent).toContain('不用重新导出');
  expect(box.classList.contains('error')).toBe(false);
  expect(box.getAttribute('role')).toBe('status');
  expect([...box.querySelectorAll('button')].map((b) => b.textContent)).toEqual([translations.zh.content_btn_close]);
  expect(outcome).toMatchObject({ ok: false, errorCode: 'download_pending' });
  expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'SHORTCUT_RESULT', clear: true });
  expect(ctxBadgeState({ state: 'waiting' }, translations.zh)).toEqual(['wait', '等待保存']);
});
