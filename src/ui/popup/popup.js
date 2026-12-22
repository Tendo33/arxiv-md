// Popup v2（Round 3 C-2）：当前页上下文 + 三个导出动作 + 最近 MinerU 任务

import { keyHereMessage, renderKeyHint, setHintText } from './key-hint';
import { ctxBadgeState } from './ctx-badge';
import logger from '@utils/logger';
import storage from '@utils/storage';
import { translations } from '@config/locales';
import { showConfirm } from './confirm-dialog';
import { refocusTask } from './task-focus';
import { renderTaskRows, setTaskListLanguage, alignRowNotes } from './task-list';
import { bindListScroll, fitListToHalfRow, refitOnResize } from './list-scroll';
import { pageContext, recentTasks } from './page-context';
import { renderShortcutGuide } from './shortcut-guide';
import { providerLabel } from '@config/pdf-providers';
import { svg } from '@utils/dom';
import { applyThemePreference, estimateMarkdownStats, formatTokenCount } from '@core/export-options';
import { buildArxivBibtex, chooseBibtex } from '../../content/bibtex';
import { STATUS_ICONS, splitStatusEmoji } from '../shared/status-icons';
import { statusCardErrorText, isNoMarkdown } from '../../content/status-error';
import { mcpStatusText } from '@utils/mcp-panel';
import { buildObsidianNewUri } from '@utils/obsidian-uri';
import { unlockFolder } from '@utils/folder-store';
import { watchJob } from '@utils/export-jobs';
import { bindDiagnostics } from '@utils/diagnostics';
import { createRecentList } from '@utils/recent-exports';
import { needsSettings, saveButtonText, saveErrorText, saveTarget, saveText, wantsImages } from '@utils/save-panel';

let currentTasks = [];
let currentLang = 'en';
let reloadTimer = null;
let ctx = { supported: false };
let tabId = null;
let tabUrl = '';
let showAll = false;
let busy = false;
let lastMode = 'markdown';
let active = { id: 'paddleocr', hasKey: false };
// 保存按钮的去处：folder 笔记文件夹 / mcp 本地服务 / obsidian 链接；kind 为空时不显示
let target = { kind: '', name: '' };
let savedChoice; // 用户自己设过「图片存到本地」没有
let ownRequest = false; // 正在等本弹窗发起的导出：结果由它自己显示，不看后台任务
const JOB_SHOWN_MS = 10 * 60 * 1000;
let obsidianTarget = { vault: '', folder: '' };
// 上一次失败的动作：主按钮变成「重试」并重跑它；开始任何新动作时清掉
let retryAction = null;

// 正在显示的失败，供「复制诊断信息」用；startedAt 是最近一次动作的开始时间
let failure = {};
let startedAt = 0;

const $ = (id) => document.getElementById(id);
const t = () => translations[currentLang];

// 弹窗最高 600px：有失败提示或解析任务时少列几条
const recentList = createRecentList({ root: $('recentExports'), lang: () => currentLang, rows: () => (ctx.state === 'err' ? 1 : currentTasks.length ? 2 : 3) });
const relabelDiagnostics = ['errDiag', 'noHtmlDiag'].map((id) => bindDiagnostics($(id), () => currentLang, () => ({ app: 'arxiv-md', page: ctx.kind, ...failure })));


document.addEventListener('DOMContentLoaded', init);

async function init() {
  await initLanguage();
  $('settingsBtn').addEventListener('click', () => openSettings());
  $('mcpPill')?.addEventListener('click', () => openSettings('advanced'));
  $('obsidianPill')?.addEventListener('click', () => {
    const btn = $('obsidianPill');
    if (!btn) return;
    const next = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', next ? 'true' : 'false');
    if (chrome.storage?.sync?.set) {
      chrome.storage.sync.set({ frontMatterStyle: next ? 'obsidian' : 'standard' });
    }
  });
  $('imagesPill')?.addEventListener('click', () => {
    savedChoice = !wantsImages(savedChoice, target);
    renderImagesPill();
    chrome.storage.sync.set({ saveImages: savedChoice });
  });
  if (chrome.storage?.sync?.get) {
    chrome.storage.sync.get({ themePreference: 'auto', frontMatterStyle: 'standard', saveImages: null }, (s) => {
      savedChoice = s?.saveImages;
      renderImagesPill();
      applyThemePreference(s?.themePreference);
      const btn = $('obsidianPill');
      if (btn) btn.setAttribute('aria-pressed', s?.frontMatterStyle === 'obsidian' ? 'true' : 'false');
    });
  }
  $('keySettingsBtn').addEventListener('click', () => openSettings('pdf'));
  $('clearCompletedBtn').addEventListener('click', clearCompleted);
  $('recentAll').addEventListener('click', () => { showAll = !showAll; renderRecent(); });
  $('refreshBtn').addEventListener('click', () => {
    if (tabId != null) Promise.resolve(chrome.tabs.reload(tabId)).catch(() => {});
    window.close();
  });
  $('exportBtn').addEventListener('click', () => runPrimary('exportBtn', () => runExport('markdown')));
  $('copyBtn').addEventListener('click', runCopy);
  $('quickBibtex')?.addEventListener('click', runCopyBibtex);
  $('mineruBtn').addEventListener('click', () => runExport('mineru'));
  $('pdfBtn').addEventListener('click', () => runExport('pdf'));
  $('vaultBtn')?.addEventListener('click', () => runPrimary('vaultBtn', runSave));
  $('saveSettingsBtn').addEventListener('click', () => openSettings('save'));
  $('batchBtn').addEventListener('click', () => { chrome.tabs.create({ url: chrome.runtime.getURL('batch.html') }); window.close(); });
  $('footerVersion').textContent = `v${chrome.runtime.getManifest().version}`;
  bindTaskActions();
  loadShortcut();
  const targetReady = loadMcpStatus();

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id ?? null;
    tabUrl = tab?.url || '';
    ctx = pageContext(tab);
  } catch (error) {
    logger.warn('tabs.query failed:', error);
  }
  await loadActiveProvider();
  renderContext();
  await targetReady; // 先知道主按钮是哪个，再显示正在跑的导出
  if (ctx.supported) watchJob(tabUrl, renderJob);
  await loadTasks();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.mineruTasks) scheduleLoadTasks();
    if (area === 'local' && (changes.mcpEnabled || changes.mcpPort || changes.mcpToken)) loadMcpStatus();
    if (area === 'sync' && changes.language) initLanguage();
    if (area === 'sync' && changes.themePreference) applyThemePreference(changes.themePreference.newValue);
    if (area === 'sync' && changes.frontMatterStyle && $('obsidianPill')) {
      $('obsidianPill').setAttribute('aria-pressed', changes.frontMatterStyle.newValue === 'obsidian' ? 'true' : 'false');
    }
    if ((area === 'sync' && changes.pdfProvider) || (area === 'local' && changes.providerKeys)) loadActiveProvider();
    if (area === 'sync' && (changes.obsidianVault || changes.obsidianFolder)) loadMcpStatus();
  });
}

// 快捷键没注册上（被浏览器/其他扩展占用）时显示「去设置」引导
let shortcutCmds = null;
async function loadShortcut() {
  if (!chrome.commands?.getAll) return;
  try {
    shortcutCmds = await chrome.commands.getAll();
    renderShortcut();
  } catch (error) {
    logger.warn('commands.getAll failed:', error);
  }
}

function renderShortcut() {
  if (!shortcutCmds) return;
  renderShortcutGuide(document, shortcutCmds, navigator.userAgent, t(), (url) => {
    Promise.resolve(chrome.tabs.create({ url })).catch(() => {});
  });
}

/** R4-15：按钮旁小字显示当前后端 */
async function loadActiveProvider() {
  try { active = await storage.getActivePdfProvider(); } catch (error) { logger.warn('provider lookup failed:', error); }
  renderBackend();
}

function renderBackend() {
  const el = $('backendLabel');
  const suffix = (t().popup_backend || '({provider})').replace('{provider}', providerLabel(active.id));
  if (el) el.textContent = suffix;
  const btn = $('mineruBtn');
  if (btn) btn.title = `${t().popup_btn_mineru || 'PDF parsing'} ${suffix}`;
  // 复审 P2-A：后端随 sync 过来了，但 Key 不同步 → 打开弹窗就提示在本设备重新填写
  renderKeyHint(document, active, t(), providerLabel(active.id), currentLang); // R09
}

function scheduleLoadTasks() {
  if (reloadTimer) clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => { reloadTimer = null; loadTasks(); }, 120);
}

async function initLanguage() {
  updateLanguage(await storage.getLanguage());
}

function updateLanguage(lang) {
  currentLang = translations[lang] ? lang : 'en';
  setTaskListLanguage(currentLang);
  const tr = t();
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (tr[key]) el.textContent = tr[key];
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (tr[key]) el.title = tr[key];
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (tr[key]) el.setAttribute('aria-label', tr[key]);
  });
  renderBackend();
  renderContext();
  renderRecent();
  renderShortcut();
  renderVaultBtn();
  renderImagesPill();
  relabelDiagnostics.forEach((relabel) => relabel());
}

function primaryId() {
  return target.kind ? 'vaultBtn' : 'exportBtn';
}

function runPrimary(id, action) {
  const retry = id === primaryId() ? retryAction : null;
  return (retry || action)();
}

/** 失败后主按钮显示「重试」；没有可重试的动作时恢复原来的名字 */
function renderPrimary() {
  const tr = t();
  const exportLabel = $('exportBtn')?.querySelector('.label');
  if (exportLabel) exportLabel.textContent = tr.popup_btn_export;
  renderVaultLabel();
  const label = $(primaryId())?.querySelector('.label');
  if (retryAction && label) label.textContent = tr.err_action_retry;
}

function setBadge(cls, text) {
  const b = $('ctxBadge');
  b.className = `badge ${cls}`;
  b.textContent = text;
}

function renderContext() {
  recentList.render().catch(() => {});
  const tr = t();
  const supported = ctx.supported;
  $('ctxCard').classList.toggle('hidden', !supported);
  $('unsupported').classList.toggle('hidden', supported);
  $('quickBar')?.classList.toggle('hidden', !supported);
  const disabled = !supported || ctx.loading || busy;
  ['exportBtn', 'copyBtn', 'mineruBtn', 'pdfBtn', 'vaultBtn'].forEach((id) => {
    const el = $(id);
    if (el) el.disabled = disabled;
  });
  $('alertInfo').classList.toggle('hidden', !(supported && ctx.loading));
  if (!supported) return;
  $('ctxTitle').textContent = ctx.title;
  $('ctxTitle').title = ctx.title;
  $('ctxMeta').textContent = `arXiv:${ctx.arxivId}`;
  const [cls, text] = ctxBadgeState({ busy, loading: ctx.loading, state: ctx.state, kind: ctx.kind }, tr);
  setBadge(cls, text);
}

function setBusy(on) {
  busy = on;
  const btn = $({ markdown: 'exportBtn', mineru: 'mineruBtn', pdf: 'pdfBtn', save: 'vaultBtn' }[lastMode]);
  const spinning = on && Boolean(btn.querySelector('.spinner'));
  for (const id of ['exportBtn', 'vaultBtn']) {
    const on = spinning && btn.id === id;
    $(id)?.querySelector('.spinner').classList.toggle('hidden', !on);
    $(id)?.querySelector('.btn-icon').classList.toggle('hidden', on);
  }
  btn.setAttribute('aria-busy', on ? 'true' : 'false');
  $('ctxProg').classList.toggle('hidden', !on);
  renderContext();
  if (on) showProgress(null);
}

/** 图片有总数，徽标里写「正在下载图片 3/9」；其余阶段没有真实进度，只走不确定动画 */
function showProgress(progress) {
  const counted = progress?.stage === 'images' && progress.total;
  if (counted) setBadge('run', saveText(currentLang)('images_progress', progress));
  $('ctxProgText').textContent = t().popup_converting;
  $('ctxProgBar').style.width = counted ? `${Math.round((progress.done / progress.total) * 100)}%` : '';
  $('ctxProgBar').parentElement.classList.toggle('indeterminate', !counted);
}

/** 后台登记的导出：本弹窗打开之前发起的，也能看到进度和结果 */
function renderJob(job) {
  if (job.state === 'running') {
    if (!ownRequest && !busy) {
      hideAlerts();
      lastMode = job.action === 'pdf' ? 'pdf' : target.kind === 'folder' || target.kind === 'mcp' ? 'save' : 'markdown';
      setBusy(true);
    }
    if (busy) showProgress(job.progress);
    return;
  }
  if (ownRequest) return;
  if (busy) setBusy(false);
  if (Date.now() - job.finishedAt > JOB_SHOWN_MS) return;
  if (job.state === 'done') showSaved(job.result);
  else {
    const res = { errorCode: job.error.code, folder: job.error.folder, downloadFailure: job.error.downloadFailure, error: job.error.message };
    showFailure({ ...res, error: statusCardErrorText(res, t()) }, job.action === 'pdf' ? () => runExport('pdf') : runPrimarySave, '', { route: job.action, ms: job.finishedAt - job.startedAt });
  }
  renderContext();
}

function showSaved(result = {}) {
  const parts = [result.filename || ''];
  if (result.imagesFailed) parts.push(saveText(currentLang)('imagesFailed', { failed: result.imagesFailed }));
  showOk(parts.join(' · '));
}

const runPrimarySave = () => (target.kind ? runSave() : runExport('markdown'));

function hideAlerts() {
  $('alertOk').classList.add('hidden');
  $('alertOk').removeAttribute('title');
  $('alertErr').classList.add('hidden');
  $('alertNoHtml').classList.add('hidden');
  setNoHtml(false);
  retryAction = null;
  renderPrimary();
}

function setNoHtml(on) {
  $('acts').classList.toggle('no-html', on);
  $('mineruBtn').classList.toggle('btn-primary', on);
  $('mineruBtn').classList.toggle('btn-secondary', !on);
}

/** 没有 HTML 版：说明没有 Markdown，按钮区只留「PDF 解析」和「下载 PDF」 */
function showNoHtml(text) {
  hideAlerts();
  ctx.state = 'nohtml';
  $('noHtmlText').textContent = text;
  setNoHtml(true);
  $('alertNoHtml').classList.remove('hidden');
}

/** 三个导出动作共用：把失败结果变成提示和「重试」 */
function showFailure(res, retry, fallbackTitle, { route = lastMode, ms = Date.now() - startedAt } = {}) {
  const tr = t();
  failure = { code: res?.errorCode || (res?.unreachable ? 'unreachable' : 'failed'), route, ms };
  const saving = saveErrorText(currentLang, res?.errorCode, res?.folder);
  if (saving) {
    showErr(saving[0], saving[1], needsSettings(res.errorCode) ? null : retry);
    // 权限要在能弹询问框的页面里恢复；弹窗弹不出来时，设置页是退路
    $('saveSettingsBtn').classList.toggle('hidden', !(needsSettings(res.errorCode) || res.errorCode === 'folder_locked'));
    return;
  }
  if (isNoMarkdown(res)) {
    showNoHtml(res.error);
  } else if (res?.unreachable) {
    showErr(res.error, '');
    showRefresh(true);
  } else {
    showErr(res?.error || fallbackTitle, tr.popup_err_generic_hint, retry);
  }
}

// 设计验收 B1：PDF 解析只是「已提交」，不能显示「已完成 / 已保存」；title 缺省时是「已保存」
function showOk(text, title = null, state = 'ok') {
  hideAlerts();
  ctx.state = state;
  $('okTitle').textContent = title || t().popup_saved;
  $('okFile').textContent = text || '';
  // 设计建议 S-2：已提交≠已完成，用时钟图标和蓝色信息色，不用绿色 ✓
  const pending = state === 'submitted';
  $('alertOk').classList.toggle('pending', pending);
  $('okIconDone').classList.toggle('hidden', pending);
  $('okIconPending').classList.toggle('hidden', !pending);
  $('alertOk').classList.remove('hidden');
}

function showNeedKey(title, hint) {
  hideAlerts();
  $('keyHereTitle').textContent = title;
  setHintText($('keyHereHint'), hint, currentLang); // R09：zh 按短语 .nw 分段
  $('alertKey').classList.remove('hidden');
}

function showErr(title, hint, retry = null) {
  hideAlerts();
  retryAction = retry;
  renderPrimary();
  ctx.state = 'err';
  showRefresh(false);
  $('saveSettingsBtn').classList.add('hidden');
  $('errTitle').textContent = title;
  $('errHint').textContent = hint ? ` ${hint}` : '';
  $('alertErr').classList.remove('hidden');
}

/** 设计验收 R3：「无法连接页面」补刷新按钮（与 zhihu 一致） */
function showRefresh(show) {
  $('refreshBtn').classList.toggle('hidden', !show);
}

async function runExport(mode) {
  if (busy || !ctx.supported || tabId == null) return;
  lastMode = mode;
  hideAlerts();
  const tr = t();
  if (mode === 'mineru') {
    await loadActiveProvider();
    if (!active.hasKey) {
      const here = keyHereMessage(active, tr, providerLabel(active.id));
      // 设计建议 A：缺 Key 不是失败，用现有的 info 提示框（#alertKey）加「打开设置」，红框只留给真正的错误
      if (here) showNeedKey(here.title, here.hint);
      else showNeedKey(tr.popup_err_token_title.replace('{provider}', providerLabel(active.id)), tr.popup_err_token_hint);
      ctx.state = 'needkey'; // 设计复核 S1：没有任务失败，卡片用中性的「需要 Key」
      renderContext();
      return;
    }
  }
  // 点的是「导出 Markdown」：选了文件夹也照样下载一份
  const res = await requestExport({ mode, ...(mode === 'markdown' ? { target: 'download' } : {}) });
  if (res && res.ok) {
    if (mode === 'mineru') showOk(tr.popup_saved_bg.replace('{provider}', providerLabel(active.id)), tr.content_progress_submitted, 'submitted');
    else if (res.filename) showSaved(res);
    else showOk(res.message || '');
  } else {
    showFailure(res, () => runExport(mode), tr.content_error_generic);
  }
  renderContext();
}

/** 让页面里的脚本开始导出，等它的结果；弹窗中途关掉不影响导出，结果由 renderJob 补上 */
async function requestExport(message) {
  setBusy(true);
  startedAt = Date.now();
  ownRequest = true;
  let res;
  try {
    res = await chrome.tabs.sendMessage(tabId, { type: 'TRIGGER_CONVERSION', reply: true, ...message });
  } catch (error) {
    logger.warn('TRIGGER_CONVERSION failed:', error);
    res = { ok: false, error: t().popup_err_unreachable, unreachable: true };
  }
  ownRequest = false;
  setBusy(false);
  return res;
}

async function loadTasks() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_TASKS' });
    if (response && response.success) {
      currentTasks = response.tasks || [];
      renderRecent();
    } else {
      logger.error('Failed to load tasks:', response?.error);
    }
  } catch (error) {
    logger.error('Failed to load tasks:', error);
  }
}

function renderRecent() {
  const wrap = $('recent');
  if (!wrap) return;
  const tr = t();
  const empty = !currentTasks.length;
  // 无任务时收起整个任务区（对齐 zhihu-md / journal-md），避免空框常驻占高
  wrap.classList.toggle('hidden', empty);
  if (empty) {
    $('recentEmpty').classList.add('hidden');
    $('taskList').classList.add('hidden');
    $('recentAll').classList.add('hidden');
    $('clearCompletedBtn').classList.add('hidden');
    return;
  }
  $('recentEmpty').classList.add('hidden');
  $('taskList').classList.remove('hidden');
  const list = showAll ? recentTasks(currentTasks, Infinity) : recentTasks(currentTasks, 3);
  // 设计验收 M8：重绘会替换掉行内按钮；焦点原本在任务行里就按 taskId 找回来，不让它掉到 body
  const focused = document.activeElement;
  const keepId = focused && $('taskList').contains(focused) && focused.dataset ? focused.dataset.taskId : null;
  renderTaskRows($('taskList'), list, document);
  if (keepId) refocusTask(document, keepId);
  alignRowNotes($('taskList')); // 设计裁定 R-2：备注左缘 = 标题文字左缘
  fitListToHalfRow($('taskList')); // 设计 D6（AX-10）
  const more = currentTasks.length > 3;
  const all = $('recentAll');
  all.classList.toggle('hidden', !more);
  all.textContent = showAll ? tr.popup_recent_less : tr.popup_recent_all.replace('{n}', currentTasks.length);
  all.setAttribute('aria-expanded', String(showAll));
  const hasDone = currentTasks.some((x) => x.status === 'completed' || x.status === 'failed');
  $('clearCompletedBtn').classList.toggle('hidden', !(showAll && hasDone));
}

function bindTaskActions() {
  bindListScroll($('taskList'), window);
  refitOnResize($('statusZone'), $('taskList'), window); // 必须改 6：showNeedKey/hideAlerts 后重算
  $('taskList').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, taskId, url } = btn.dataset;
    if (action === 'download') handleDownload(url);
    else if (action === 'retry') await handleRetry(taskId);
    else if (action === 'delete') await handleDelete(taskId);
  });
}

function handleDownload(url) {
  chrome.downloads.download({ url }, () => {
    if (chrome.runtime.lastError) logger.error('Download failed:', chrome.runtime.lastError);
  });
}

async function taskCall(message, okKey, failKey, extra) {
  try {
    const response = await chrome.runtime.sendMessage(message);
    if (response && response.success) {
      showToast(extra ? t()[okKey].replace('{n}', response.cleared) : t()[okKey]);
      await loadTasks();
    } else showToast(t()[failKey]);
  } catch (error) {
    logger.error(`${message.type} failed:`, error);
    showToast(t()[failKey]);
  }
}

async function handleRetry(taskId) {
  await taskCall({ type: 'RETRY_TASK', taskId }, 'popup_toast_retry_success', 'popup_toast_retry_failed');
}

async function handleDelete(taskId) {
  if (!(await showConfirm(t().popup_confirm_delete))) return;
  await taskCall({ type: 'DELETE_TASK', taskId }, 'popup_toast_delete_success', 'popup_toast_delete_failed');
}

async function clearCompleted() {
  if (!(await showConfirm(t().popup_confirm_clear))) return;
  await taskCall({ type: 'CLEAR_COMPLETED_TASKS' }, 'popup_toast_clear_success', 'popup_toast_clear_failed', true);
}

/** 复制 Markdown：只取 HTML 版正文，不落盘；与 zhihu-md / journal-md 弹窗里的「复制 Markdown」对齐 */
async function runCopy() {
  if (busy || !ctx.supported || tabId == null) return;
  busy = true;
  startedAt = Date.now();
  hideAlerts();
  const tr = t();
  const btn = $('copyBtn');
  const label = btn.querySelector('.label');
  const spinner = btn.querySelector('.spinner');
  const icon = btn.querySelector('.btn-icon');
  const restore = () => {
    busy = false;
    btn.removeAttribute('aria-busy');
    spinner.classList.add('hidden');
    icon?.classList.remove('hidden');
    label.textContent = tr.popup_btn_copy || 'Copy Markdown';
    renderContext();
  };
  btn.setAttribute('aria-busy', 'true');
  spinner.classList.remove('hidden');
  icon?.classList.add('hidden');
  label.textContent = tr.popup_copying || 'Copying…';
  renderContext();
  let res;
  try {
    res = await chrome.tabs.sendMessage(tabId, { type: 'TRIGGER_CONVERSION', mode: 'copy', reply: true });
  } catch (error) {
    logger.warn('copy conversion failed:', error);
    res = { ok: false, error: tr.popup_err_unreachable, unreachable: true };
  }
  restore();
  if (res && res.ok && typeof res.markdown === 'string' && res.markdown) {
    await writeCopied(res);
    return;
  }
  // 复制失败时标题要说「复制失败」，而不是通用的「导出失败」
  showFailure(res?.errorCode || res?.unreachable ? res : null, runCopy, tr.popup_copy_failed, { route: 'copy' });
  renderContext();
}

/** 正文已经拿到，只差写剪贴板；被浏览器拒绝时「重试」只重写剪贴板，不重新转换 */
async function writeCopied(res) {
  const tr = t();
  try {
    await navigator.clipboard.writeText(res.markdown);
    const tokenStr = formatTokenCount(estimateMarkdownStats(res.markdown).estimatedTokens);
    showOk(res.incomplete ? `${tr.popup_copied_incomplete} · ${tokenStr}` : tokenStr, tr.popup_copied);
  } catch (error) {
    logger.warn('clipboard write failed:', error);
    failure = { code: 'clipboard', route: 'copy', ms: Date.now() - startedAt };
    showErr(tr.popup_copy_failed, tr.popup_copy_failed_hint, () => writeCopied(res));
  }
  renderContext();
}

async function runCopyBibtex() {
  if (!ctx.supported || !ctx.arxivId) return;
  const btn = $('quickBibtex');
  const label = $('quickBibtexLabel');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  const tr = t();
  const fallback = buildArxivBibtex({ arxivId: ctx.arxivId, title: ctx.title });
  let official = '';
  try {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
    try {
      const resp = await fetch(`https://arxiv.org/bibtex/${encodeURIComponent(ctx.arxivId)}`, {
        ...(controller ? { signal: controller.signal } : {}),
        credentials: 'omit',
      });
      if (resp && resp.ok) official = await resp.text();
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch { /* fall back to locally generated BibTeX */ }
  const bib = chooseBibtex(official, fallback);
  try {
    await navigator.clipboard.writeText(bib);
    btn.classList.add('is-done');
    if (label) label.textContent = tr.popup_quick_bibtex_copied || 'Copied';
    const resetTimer = setTimeout(() => {
      btn.classList.remove('is-done');
      if (label) label.textContent = t().popup_quick_bibtex || 'BibTeX';
    }, 1600);
    if (resetTimer && typeof resetTimer.unref === 'function') resetTimer.unref();
  } catch (error) {
    logger.warn('BibTeX clipboard write failed:', error);
  } finally {
    btn.disabled = false;
  }
}

/** 主按钮：存进笔记文件夹、本地知识库或 Obsidian */
async function runSave() {
  if (target.kind === 'obsidian') return runObsidianSave();
  if (busy || !ctx.supported || tabId == null) return;
  lastMode = 'save';
  hideAlerts();
  // 恢复文件夹权限必须在点击里直接发起
  if (target.locked && !(await unlockFolder().catch(() => false))) {
    showFailure({ errorCode: 'folder_locked', folder: target.name }, runSave);
    renderContext();
    return;
  }
  target.locked = false;
  const res = await requestExport({ mode: 'markdown', target: target.kind });
  if (res?.ok) showSaved(res);
  else showFailure(res, runSave, t().content_error_generic);
  renderContext();
}

/** 存入 Obsidian（无守护进程）：转换 → 写剪贴板 → obsidian://new?clipboard，由 Obsidian 建笔记 */
async function runObsidianSave() {
  if (busy || !ctx.supported || tabId == null) return;
  busy = true;
  startedAt = Date.now();
  hideAlerts();
  const tr = t();
  const btn = $('vaultBtn');
  const spinner = btn?.querySelector('.spinner');
  const icon = btn?.querySelector('.btn-icon');
  btn?.setAttribute('aria-busy', 'true');
  spinner?.classList.remove('hidden');
  icon?.classList.add('hidden');
  renderContext();
  let res;
  try {
    res = await chrome.tabs.sendMessage(tabId, { type: 'TRIGGER_CONVERSION', mode: 'copy', reply: true });
  } catch (error) {
    logger.warn('Obsidian conversion failed:', error);
    res = { ok: false, error: tr.popup_err_unreachable, unreachable: true };
  }
  let sent = null;
  if (res && res.ok && typeof res.markdown === 'string' && res.markdown) {
    const target = buildObsidianNewUri({ ...obsidianTarget, filename: res.filename || ctx.title || ctx.arxivId });
    if (target) {
      try {
        await navigator.clipboard.writeText(res.markdown);
        // 外部协议在当前标签页打开：浏览器只弹「打开 Obsidian？」，不会离开 arXiv 页面
        await chrome.tabs.update(tabId, { url: target.uri });
        sent = target;
      } catch (error) {
        logger.warn('Obsidian handoff failed:', error);
      }
    }
  }
  busy = false;
  btn?.removeAttribute('aria-busy');
  spinner?.classList.add('hidden');
  icon?.classList.remove('hidden');
  if (sent) {
    // 浏览器不告诉扩展 Obsidian 有没有接住链接，所以说「已复制并请求打开」，并给出手动粘贴的退路
    const notePath = `${obsidianTarget.vault}/${sent.path}.md`;
    showOk(res.incomplete ? `${tr.popup_copied_incomplete} · ${notePath}` : notePath, saveText(currentLang)('obsidianSent'));
    $('alertOk').title = saveText(currentLang)('obsidianSentHint');
  } else {
    showFailure(res && !res.ok ? res : { errorCode: 'obsidian' }, runObsidianSave, tr.content_error_generic, { route: 'obsidian' });
  }
  renderContext();
}

function renderVaultBtn() {
  const btn = $('vaultBtn');
  if (!btn) return;
  btn.classList.toggle('hidden', !target.kind);
  btn.title = saveButtonText(currentLang, target).title;
  setVaultFirst(Boolean(target.kind));
  renderPrimary();
}

function renderVaultLabel() {
  const label = $('vaultBtn')?.querySelector('.label');
  if (label) label.textContent = saveButtonText(currentLang, target).label;
}

function renderImagesPill() {
  const pill = $('imagesPill');
  if (!pill) return;
  const text = saveText(currentLang);
  $('imagesPillLabel').textContent = text('withImages');
  pill.title = text('withImagesTitle');
  pill.setAttribute('aria-pressed', String(wantsImages(savedChoice, target)));
}

/** 设了保存去处，它就是主操作，「导出 Markdown」退到第二 */
// 真移动 DOM 而不是 CSS order，让 Tab 与读屏顺序跟视觉一致；位置已对就不动，避免打断焦点
function moveVaultBtn(acts, vaultBtn, first) {
  if (!acts || !vaultBtn) return;
  if (first && acts.firstElementChild !== vaultBtn) acts.prepend(vaultBtn);
  else if (!first && acts.lastElementChild !== vaultBtn) acts.append(vaultBtn);
}

function setVaultFirst(on) {
  const exportBtn = $('exportBtn');
  const vaultBtn = $('vaultBtn');
  const acts = exportBtn?.closest('.acts');
  acts?.classList.toggle('vault-first', on);
  moveVaultBtn(acts, vaultBtn, on);
  exportBtn?.classList.toggle('btn-primary', !on);
  exportBtn?.classList.toggle('btn-secondary', on);
  vaultBtn?.classList.toggle('btn-primary', on);
  vaultBtn?.classList.toggle('btn-secondary', !on);
}

async function loadMcpStatus() {
  const pill = $('mcpPill');
  if (!pill || !chrome.runtime?.sendMessage) return;
  try { obsidianTarget = await storage.getObsidianTarget(); } catch { /* keep previous target */ }
  let mcpStatus = null;
  try {
    const res = await chrome.runtime.sendMessage({ type: 'mcpGetStatus' });
    const st = res?.status?.state || 'disabled';
    pill.dataset.state = st;
    pill.classList.toggle('hidden', st === 'disabled'); // 没开 MCP 的人不需要看到它
    const tip = `MCP · ${mcpStatusText(res?.status, currentLang).title}`;
    pill.title = tip;
    pill.setAttribute('aria-label', tip);
    mcpStatus = res?.status;
  } catch { /* background not ready */ }
  target = await saveTarget({ mcpStatus, obsidianVault: obsidianTarget.vault });
  renderVaultBtn();
  renderImagesPill();
}

function openSettings(tab = '') {
  if (tab && chrome.runtime?.getURL && chrome.tabs?.create) {
    chrome.tabs.create({ url: chrome.runtime.getURL(`settings.html#${tab}`) });
  } else {
    chrome.runtime.openOptionsPage();
  }
  window.close();
}

function showToast(message) {
  // 文案里的 ✅ / ❌ 换成单色 SVG（与设置页保存状态同一套画法）
  const { kind, text } = splitStatusEmoji(message);
  const toast = document.createElement('div');
  toast.className = 'toast';
  if (kind) toast.append(svg(document, STATUS_ICONS[kind]));
  const label = document.createElement('span');
  label.textContent = text;
  toast.append(label);
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.setAttribute('aria-atomic', 'true');
  document.body.appendChild(toast);
  void toast.offsetWidth;
  requestAnimationFrame(() => toast.classList.add('show'));
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 180); }, 2000);
}

// 设计裁定 R-2：宽度变化后标题位置会变（≤340 换行），重新对齐备注
window.addEventListener('resize', () => alignRowNotes(document.getElementById('taskList')));
