// 网页上的按钮和提示卡：每种结果说什么、给什么按钮、什么时候自己收起、怎么告诉读屏和后台
import { translations } from '../src/config/locales';
import { openPage } from './helpers/page';

const zh = translations.zh;
let ui; let card; let page;

function open(lang = 'zh') {
  jest.resetModules();
  page = openPage('<!doctype html><html><body></body></html>');
  ui = require('../src/content/progress-ui');
  const { createCard } = require('../src/utils/page-ui');
  card = createCard({ lang });
  page.document.body.append(card.root, card.live);
  card.root.matches = () => false;
  ui.setProgressText(lang);
  ui.setCardFinder(() => card);
}
const shown = () => !card.root.hidden;
const text = () => (shown() ? card.root.textContent : '');
const tone = () => card.root.dataset.tone;
const button = (name) => [...card.root.querySelectorAll('.does button')].find((b) => b.textContent === name);
const press = (el) => el.dispatchEvent(new page.window.Event('click', { bubbles: true }));
const sent = () => chrome.runtime.sendMessage.mock.calls.map(([m]) => m);
const fire = (type) => card.root.dispatchEvent(new page.window.Event(type, { bubbles: true }));

beforeEach(() => { jest.useFakeTimers(); open(); });
afterEach(() => jest.useRealTimers());

describe('进行中', () => {
  beforeEach(() => ui.showWorking());
  const bar = () => card.root.querySelector('[role="progressbar"]');
  test.each([
    { stage: 'submitting', progress: 10 }, { stage: 'processing', progress: 58 }, { stage: 'extracting', progress: 95 },
    { stage: 'downloading', progress: 90 }, { stage: 'downloading', progress: 90, bytesKnown: false }, { stage: 'processing', progress: 58, bytesKnown: true },
    { stage: 'downloading', progress: null, bytesKnown: true },
  ])('百分比是估的就不显示：%o', (progress) => {
    ui.updateProgressUI(progress);
    expect(tone()).toBe('working');
    expect(bar()).toBeNull();
    expect(text()).not.toMatch(/%|\{/);
  });
  test('知道总大小的下载才有进度条', () => {
    ui.updateProgressUI({ stage: 'downloading', progress: 42.4, bytesKnown: true });
    expect(bar().getAttribute('aria-valuenow')).toBe('42');
  });
  test('写的是当前服务的名字', () => {
    ui.setProgressProvider('mineru');
    ui.updateProgressUI({ stage: 'processing' });
    expect(text()).toContain('MinerU');
  });
  test('保存窗口开着：说在等选位置', () => {
    ui.updateProgressUI({ stage: 'saving' });
    expect(text()).toContain('保存窗口');
  });
  test('结果出来以后，晚到的进度盖不回去', () => {
    ui.showResult({ filename: 'a.md' });
    ui.updateProgressUI({ stage: 'processing' });
    expect(tone()).toBe('good');
  });
});

describe('结果', () => {
  test('已保存：文件名，能把正文复制走；带按钮的留到手动关闭', async () => {
    ui.showResult({ filename: 'Paper.md', markdown: '# Body' });
    jest.advanceTimersByTime(60000);
    expect(shown()).toBe(true);
    expect(text()).toContain('Paper.md');
    press(button(zh.content_btn_copy_md));
    await Promise.resolve();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('# Body');
  });
  test('右下角的卡片盖着正文，10 秒后收起，带按钮也一样；不完整的提醒仍然留着', () => {
    card.root.classList.add('floats');
    ui.showResult({ filename: 'Paper.md', markdown: '# Body' });
    jest.advanceTimersByTime(10100);
    expect(shown()).toBe(false);
    ui.showResult({ filename: 'Paper.md', markdown: '# Body', integrity: { expectedSections: 9, exportedSections: 4 } });
    jest.advanceTimersByTime(60000);
    expect(shown()).toBe(true);
  });
  test('不完整：提醒语气，写出差多少，不自己收起', () => {
    ui.showResult({ filename: 'Paper.md', integrity: { expectedSections: 9, exportedSections: 4 } });
    expect(tone()).toBe('warn');
    expect(text()).toMatch(/9.*4/);
    jest.advanceTimersByTime(60000);
    expect(shown()).toBe(true);
  });
  test('提交解析：说已提交和服务名，不说已保存', () => {
    ui.showSubmitted('paddleocr');
    expect(tone()).toBe('info');
    expect(text()).toContain(zh.content_progress_submitted);
    expect(text()).toContain('PaddleOCR');
    expect(text()).not.toContain('已保存');
  });
  test('失败：留着，能重试，角标换成失败', () => {
    const onRetry = jest.fn();
    ui.showError('网络断开了', { onRetry });
    expect(tone()).toBe('bad');
    jest.advanceTimersByTime(60000);
    expect(shown()).toBe(true);
    press(button(zh.err_action_retry));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(sent()).toContainEqual({ type: 'SHORTCUT_RESULT', ok: false });
  });
  test('没有 HTML 版：下载 PDF 或解析 PDF', () => {
    const [onPdf, onParse] = [jest.fn(), jest.fn()];
    ui.showNoMarkdown('没有 HTML 版', { onPdf, onParse });
    expect(tone()).toBe('warn');
    press(button(zh.popup_btn_pdf));
    expect(onPdf).toHaveBeenCalled();
    ui.showNoMarkdown('没有 HTML 版', { onPdf, onParse });
    press(button(zh.popup_btn_mineru));
    expect(onParse).toHaveBeenCalled();
  });
  test('自己取消的下载：平常语气，不是失败', () => {
    ui.showCanceled();
    expect(tone()).toBe('info');
    expect(text()).toContain(zh.content_progress_canceled);
  });
  test('保存窗口开了很久：不给重试（会多导一份），快捷键角标不报错', () => {
    ui.showNotSavedYet();
    expect(text()).toContain('还没有保存完');
    expect(card.root.querySelectorAll('.does button')).toHaveLength(0);
    expect(sent()).toContainEqual({ type: 'SHORTCUT_RESULT', clear: true });
    expect(sent()).not.toContainEqual({ type: 'SHORTCUT_RESULT', ok: false });
  });
  test('PDF 还在下：留着，按下载编号认领后来的结果', () => {
    ui.showPending('还在下载', 7);
    jest.advanceTimersByTime(60000);
    expect(shown()).toBe(true);
    expect(ui.isPendingShown(7)).toBe(true);
    expect(ui.isPendingShown(8)).toBe(false);
    expect(ui.isPendingShown()).toBe(true);
    ui.showWorking();
    expect(ui.isPendingShown(7)).toBe(false);
  });
  test('同一篇已在解析：问一声，再建或算了', () => {
    const [yes, no] = [jest.fn(), jest.fn()];
    ui.askDuplicate('等待中', yes, no);
    expect(text()).toContain('等待中');
    press(button(zh.content_duplicate_yes));
    ui.askDuplicate('等待中', yes, no);
    press(button(zh.popup_btn_cancel));
    expect([yes.mock.calls.length, no.mock.calls.length]).toEqual([1, 1]);
  });
});

describe('自己收起', () => {
  test('成功的 10 秒后收起', () => {
    ui.showSuccess('a.pdf');
    jest.advanceTimersByTime(9900);
    expect(shown()).toBe(true);
    jest.advanceTimersByTime(200);
    expect(shown()).toBe(false);
  });
  test.each([['mouseenter', 'mouseleave'], ['focusin', 'focusout']])('%s 时不收，离开后再计时', (enter, leave) => {
    ui.showSuccess('a.pdf');
    jest.advanceTimersByTime(8000);
    fire(enter);
    jest.advanceTimersByTime(60000);
    expect(shown()).toBe(true);
    fire(leave);
    jest.advanceTimersByTime(10100);
    expect(shown()).toBe(false);
  });
  test('关掉以后，旧的计时不会收起新的卡片', () => {
    ui.showSuccess('a.pdf');
    jest.advanceTimersByTime(9000);
    press(card.root.querySelector('.close'));
    expect(shown()).toBe(false);
    ui.showSuccess('b.pdf');
    jest.advanceTimersByTime(5000);
    expect(text()).toContain('b.pdf');
  });
});

test('读屏：结果念出来，每次只念新的一句', () => {
  ui.showSuccess('a.pdf');
  jest.advanceTimersByTime(200);
  expect(card.live.textContent).toContain('a.pdf');
  expect(card.live.getAttribute('aria-live') || card.live.getAttribute('role')).toBeTruthy();
});

test('弹窗等的结果只给一次', () => {
  const got = jest.fn();
  ui.onNextOutcome(got);
  ui.showSuccess('a.pdf');
  ui.showSuccess('b.pdf');
  expect(got).toHaveBeenCalledTimes(1);
  expect(got.mock.calls[0][0].ok).toBe(true);
});

test('文件名只取最后一段', () => {
  expect(ui.savedName({ data: { filename: '/Users/me/Papers/a.md' } })).toBe('a.md');
  expect(ui.savedName({ filename: 'C:\\Papers\\a.md' })).toBe('a.md');
  expect(ui.savedName({})).toBe('');
});

test('下载论文：卡片写明大小，转圈和进度条不重画，读屏只念一次', () => {
  ui.showWorking();
  const at = (done) => ui.updateProgressUI({ stage: 'downloading', done, total: 2e6, bytesKnown: true, progress: done / 2e4 });
  at(5e5);
  const [mark, meter, said] = [card.root.querySelector('.mark'), card.root.querySelector('.meter'), card.live.textContent];
  expect(text()).toContain('正在下载 0.5 / 2.0 MB');
  at(1.5e6);
  expect(text()).toContain('正在下载 1.5 / 2.0 MB');
  expect(card.root.querySelector('.mark')).toBe(mark);
  expect(card.root.querySelector('.meter')).toBe(meter);
  expect(meter.getAttribute('aria-valuenow')).toBe('75');
  expect(card.live.textContent).toBe(said);
});
