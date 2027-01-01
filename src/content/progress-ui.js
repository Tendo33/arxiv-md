// 一次导出在页面上怎么说：进行中、存好了、没存成。看得见摘要页那排按钮时写在它们下面，否则写在右下角按钮旁的卡片里。
import { isTransient, lackingText, pdfParseText, withdrawnNotes } from '@core/pdf-text';
import { sizeText } from '@core/paper-loads';
import { pdfAddress } from '@core/pdf-address';
import { translations } from '@config/locales';
import { providerLabel } from '@config/pdf-providers';
import { saveErrorText, saveText } from '@utils/save-panel';
import { writeClipboard } from '@utils/clipboard';
import { sentence } from '@utils/ui-dom';

let lang = 'en';
let t = translations.en;
let provider = providerLabel();
/** 现在该写在哪张卡片上；null 表示页面上什么都没有 */
let findCard = () => null;
let waiters = [];
/** 还在后台下载的 PDF：{ id, card }；晚些时候后台会说它成了没有 */
let pending = null;

export function setProgressText(next) { lang = next; t = translations[next] || translations.en; }
export function setProgressProvider(id) { provider = providerLabel(id); }
export function setCardFinder(find) { findCard = find; }

/** 弹窗发起的转换要拿到结果，一次性回调 */
export function onNextOutcome(callback) { waiters.push(callback); }
export function notifyOutcome(outcome) {
  const list = waiters;
  waiters = [];
  list.forEach((callback) => { try { callback(outcome); } catch { /* 弹窗已关闭 */ } });
}

/** 让后台把快捷键角标从「…」换成「×」，或直接清掉；不是快捷键发起的，后台会忽略 */
export const reportShortcutFailure = () => sendShortcutResult({ ok: false });
export const reportShortcutClear = () => sendShortcutResult({ clear: true });
function sendShortcutResult(extra) {
  try { chrome.runtime.sendMessage({ type: 'SHORTCUT_RESULT', ...extra })?.catch?.(() => {}); } catch { /* 扩展已重载 */ }
}

export function say(state) {
  const card = findCard();
  if (pending && pending.card !== card) pending.card?.hide(); // 那句「还在下载」写在另一张卡片上
  pending = null;
  card?.show(state);
}
const busy = () => findCard()?.state?.tone === 'working';

export function clearProgressState() { pending?.card?.hide(); pending = null; findCard()?.hide(); }

export function showWorking(title = t.content_progress_processing, cancel = null) { say({ tone: 'working', title, cancel }); }

/** 用户点了取消：转换、复制都立刻停下，什么也没写 */
export function showStopped(copying = false) {
  say({ tone: 'info', title: saveText(lang)(copying ? 'canceledCopy' : 'canceled') });
  if (!copying) reportShortcutClear();
}

/** 后台推来的进度。结果已经出来了，晚到的进度不能把它盖回「进行中」 */
export function updateProgressUI(progress) {
  if (!busy()) return;
  const stage = progress.stage === 'images' || progress.stage === 'saving' ? saveText(lang)(`${progress.stage}_progress`, progress) : {
    checking: t.content_progress_checking, downloading: progress.done ? t.paper_loading.replace('{size}', sizeText(progress)) : t.content_progress_downloading, submitting: t.content_progress_submitting,
    pages: t.pdf_page.replace('{done}', progress.done).replace('{total}', progress.total), processing: t.content_progress_parsing, extracting: t.content_progress_extracting, completed: t.content_progress_completed,
  }[progress.stage] || t.content_progress_processing;
  // 卡片上原有的话和「取消」都留着：提问时那是另一处放上去的
  const { state } = findCard();
  say({ ...state, title: stage.replaceAll('{provider}', provider), cancel: progress.stage === 'saving' ? null : state.cancel, rest: progress.rest || (progress.stage === 'downloading' && progress.tier !== 'html'), progress: undefined, ...(isDeterminate(progress) ? { progress: progress.stage === 'pages' ? progress.done / progress.total : progress.progress / 100 } : {}) });
}

/** 只有知道总大小的下载才画进度条，其余阶段的百分比是估的 */
export function isDeterminate(progress) {
  if (progress?.stage === 'pages') return true;
  return progress?.stage === 'downloading' && progress.bytesKnown === true && Number.isFinite(progress.progress);
}

const copyAction = (markdown) => ({ label: t.content_btn_copy_md, run: async () => ((await writeClipboard(markdown)) ? t.content_copy_done : t.content_copy_failed) });

/** 存好了；内容明显少于页面时改成提醒。带操作按钮的卡片保留到手动关闭，其他已完成卡片 10 秒后收起；右下角的卡片挡着正文，带按钮也 10 秒后收起 */
export function showResult({ filename = '', markdown = '', integrity = null, imagesFailed = 0, fromPdf = null, withdrawn = null, onParse } = {}) {
  notifyOutcome({ ok: true, filename, markdown, incomplete: !!integrity, imagesFailed, fromPdf, withdrawn });
  const gone = withdrawnNotes({ withdrawn }, t);
  const images = imagesFailed ? saveText(lang)('imagesFailed', { failed: imagesFailed }) : '';
  const actions = markdown ? [copyAction(markdown)] : [];
  if (fromPdf) {
    say({ tone: 'good', title: t.pdf_text_saved, text: filename, more: [...gone, ...lackingText({ fromPdf }, t)].join(' '), actions: [{ label: t.pdf_text_parse.replace('{provider}', provider), run: () => { onParse(); } }, ...actions], stay: !findCard()?.root.classList.contains('floats') });
  } else if (integrity) {
    const text = t.content_result_incomplete.replace('{expected}', integrity.expectedSections).replace('{actual}', integrity.exportedSections);
    say({ tone: 'warn', title: t.content_progress_incomplete, text, more: [...gone, [filename, images].filter(Boolean).join(' · ')].join(' '), actions: [{ label: t.open_pdf, main: true, run: () => { window.open(pdfAddress(window.location.href), '_blank', 'noopener'); } }, ...actions], stay: true });
  } else say({ tone: 'good', title: t.content_progress_completed, text: filename, more: [...gone, images].filter(Boolean).join(' '), actions, stay: actions.length > 0 && !findCard()?.root.classList.contains('floats') });
}

export function showSuccess(filename = '') {
  notifyOutcome({ ok: true, message: filename ? t.content_result_saved.replace('{filename}', filename) : '' });
  say({ tone: 'good', title: t.content_progress_completed, text: filename });
}

/** 后台回的文件名；路径只留最后一段 */
export const savedName = (response) => String(response?.data?.filename || response?.filename || '').split(/[\\/]/).pop();

/** PDF 已经发给解析服务：提交成功不等于完成 */
export function showSubmitted(providerId) {
  notifyOutcome({ ok: true, submitted: true, message: t.content_progress_submitted });
  say({ tone: 'info', title: t.content_progress_submitted, text: t.content_submitted_body.replaceAll('{provider}', providerId ? providerLabel(providerId) : provider) });
}

export function showError(message = t.content_error_generic, { onRetry = null, errorCode = null, action = null } = {}) {
  notifyOutcome({ ok: false, error: message, ...(errorCode ? { errorCode } : {}) });
  const { title, hint } = sentence(message);
  say({ tone: 'bad', title, text: hint, stay: true, actions: [action && { ...action, main: true }, onRetry && { label: t.err_action_retry, run: () => { onRetry(); }, main: !action }].filter(Boolean) });
  reportShortcutFailure();
}

/** 没有 HTML 版，或它没有正文：让用户选下载 PDF 还是解析 PDF */
export function showNoMarkdown(message, { errorCode = 'NO_HTML', pdfError, title, onPdf, onParse, onRetry } = {}) {
  notifyOutcome({ ok: false, error: message, errorCode, ...(pdfError ? { pdfError, title } : {}) });
  const again = isTransient(pdfError); // 断线、超时：PDF 这会儿也下不了
  const said = pdfError ? sentence(message) : { title: t.content_progress_no_markdown, hint: message };
  say({ tone: 'warn', title: said.title, text: pdfError ? pdfParseText(pdfError, t) : said.hint, stay: true, actions: [again && { label: t.err_action_retry, run: () => { onRetry(); }, main: true }, { label: t.popup_btn_pdf, run: () => { onPdf(); }, main: !again }, { label: t.popup_btn_mineru.replace('{provider}', provider), run: () => { onParse(); } }].filter(Boolean) });
  reportShortcutFailure();
}

/** 用户自己取消的下载，不算失败 */
export function showCanceled(message = t.content_error_download_canceled) {
  notifyOutcome({ ok: false, error: message, errorCode: 'download_canceled' });
  say({ tone: 'info', title: t.content_progress_canceled, text: message });
  reportShortcutFailure();
}

/** 保存窗口开了很久还没选位置：不给「重试」，否则会多导一份 */
export function showNotSavedYet() {
  const [title, text] = saveErrorText(lang, 'download_pending');
  notifyOutcome({ ok: false, error: `${title}${lang === 'zh' ? '。' : '. '}${text}`, errorCode: 'download_pending' });
  say({ tone: 'info', title, text, stay: true });
  reportShortcutClear();
}

/** 几分钟后 PDF 还在下载：留着，等后台来说结果 */
export function showPending(message, downloadId = null) {
  notifyOutcome({ ok: true, pending: true, message: message || '' });
  say({ tone: 'info', title: t.content_progress_still_downloading, text: message, stay: true });
  pending = { id: downloadId, card: findCard() };
}
export function isPendingShown(downloadId = null) {
  return Boolean(pending?.card?.state && (downloadId == null || pending.id == null || String(pending.id) === String(downloadId)));
}

/** 同一篇已经有解析任务：问一声再建 */
export function askDuplicate(status, onYes, onNo) {
  const [ask, text] = t.content_confirm_duplicate;
  const title = ask.replace('{status}', status);
  // 弹窗不等这个回答：告诉它去页面上选
  notifyOutcome({ ok: false, errorCode: 'duplicate', error: title });
  say({ tone: 'info', title, text, stay: true, actions: [{ label: t.content_duplicate_yes, run: () => { onYes(); }, main: true }, { label: t.popup_btn_cancel, run: () => { onNo(); } }] });
}
