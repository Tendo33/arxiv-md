// 批量导出页：收集论文、显示后台队列。转换和保存都在后台，关掉页面不影响
import { translations } from '@config/locales';
import { applyThemePreference } from '@core/export-options';
import { findArxivIds } from '@core/arxiv-ids';
import { BATCH_KEY, MAX_BATCH } from '@config/constants';
import { svg } from '@utils/dom';
import { unlockFolder } from '@utils/folder-store';
import { saveErrorText, saveTarget, saveText } from '@utils/save-panel';
import storage from '@utils/storage';
import { paperListUrl, readPaperList } from '@core/paper-list';
import { pageContext } from '../popup/page-context';

const $ = (id) => document.getElementById(id);
const CLOSE_ICON = ['svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true' }, [['path', { d: 'M6 6l12 12M18 6 6 18' }]]];
const PAGE_ERROR = { NO_HTML: 'batch_err_no_html', EMPTY_HTML: 'batch_err_no_html', SOURCE_BUSY: 'batch_err_busy' };
const PAUSE_TEXT = { NETWORK_OFFLINE: 'batch_paused_offline', SOURCE_BUSY: 'batch_paused_busy' };

let lang = 'en';
let target = { kind: '', name: '' };
let openPapers = [];
let picks = []; // 从列表页读到的论文
let revealQueue = false; // 刚从列表里加了论文：队列一画出来就滚过去
let batch = { status: 'idle', items: [] };

const t = (key, vars = {}) => Object.entries(vars).reduce((text, [name, value]) => text.replace(`{${name}}`, value), translations[lang][key]);
const send = (op, extra = {}) => chrome.runtime.sendMessage({ type: 'BATCH', op, ...extra }).catch(() => {});

/** 权限要在点击里恢复；没恢复就让后台停在第一篇并说明原因 */
async function saveKind() {
  if (target.locked) target.locked = !(await unlockFolder().catch(() => false));
  return target.kind || 'download';
}

function renderForm() {
  const { ids, unknownLines } = findArxivIds($('ids').value);
  const pasted = splitByRoom(ids.map((id) => ({ id })));
  const tabs = splitByRoom(openPapers);
  $('add').disabled = !pasted.fit.length;
  $('add').textContent = ids.length ? t('batch_add', { n: pasted.fit.length }) : t('batch_add_none');
  $('found').textContent = [
    (pasted.rest.length || tabs.rest.length) && t('batch_limit', { n: MAX_BATCH }),
    unknownLines && t('batch_unknown', { n: unknownLines }),
  ].filter(Boolean).join(lang === 'zh' ? '，' : '. ');
  $('tabs').classList.toggle('hidden', !openPapers.length);
  $('tabs').disabled = !tabs.fit.length;
  $('tabs').textContent = t('batch_tabs', { n: tabs.fit.length });
  $('targetText').textContent = target.kind ? t('batch_target_named', { name: target.name }) : t('batch_target_download');
  $('chooseFolder').classList.toggle('hidden', Boolean(target.kind));
}

function itemNote(item) {
  if (item.state === 'failed') return t(PAGE_ERROR[item.code] || 'batch_err_other');
  if (item.state !== 'done') return '';
  return [item.path, item.incomplete && t('batch_incomplete'), item.imagesFailed && saveText(lang)('imagesFailed', { failed: item.imagesFailed })].filter(Boolean).join(' · ');
}

function itemRow(item) {
  const li = document.createElement('li');
  const badge = document.createElement('span');
  badge.className = `badge ${{ waiting: 'idle', running: 'run', failed: 'err', done: item.incomplete ? 'warn' : 'ok' }[item.state]}`;
  badge.textContent = t(`batch_${item.state}`);
  const what = document.createElement('div');
  what.className = 'what';
  const link = document.createElement('a');
  link.href = `https://arxiv.org/abs/${item.id}`;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = item.title || `arXiv:${item.id}`;
  what.append(link);
  const note = itemNote(item);
  if (note) {
    const small = document.createElement('span');
    small.className = 'note';
    small.textContent = note;
    what.append(small);
  }
  li.append(badge, what);
  if (item.state !== 'running') {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-ghost remove';
    remove.title = t('batch_remove', { id: item.id });
    remove.setAttribute('aria-label', remove.title);
    remove.append(svg(document, CLOSE_ICON));
    remove.addEventListener('click', () => send('remove', { id: item.id }));
    li.append(remove);
  }
  return li;
}

function renderQueue() {
  const { items, status, reason, folder } = batch;
  $('queue').classList.toggle('hidden', !items.length);
  const count = (state) => items.filter((x) => x.state === state).length;
  const [done, failed, waiting, running] = ['done', 'failed', 'waiting', 'running'].map(count);
  $('summary').textContent = t(failed ? 'batch_summary_failed' : 'batch_summary', { done, total: items.length, failed });
  $('bar').style.width = `${items.length ? Math.round(((done + failed) / items.length) * 100) : 0}%`;
  $('bar').parentElement.setAttribute('aria-valuemax', items.length);
  $('bar').parentElement.setAttribute('aria-valuenow', done + failed);

  const stopping = status === 'paused' && running > 0;
  $('pause').classList.toggle('hidden', !(status === 'running' && waiting) && !stopping);
  $('pause').disabled = stopping;
  $('pause').textContent = t(stopping ? 'batch_pausing' : 'batch_pause');
  $('continue').classList.toggle('hidden', status !== 'paused' || stopping || !waiting);
  $('retry').classList.toggle('hidden', !failed || status === 'running' || waiting > 0);
  $('clear').classList.toggle('hidden', status === 'running' || running > 0);

  const why = status === 'paused' && reason !== 'user' && (PAUSE_TEXT[reason] ? t(PAUSE_TEXT[reason]) : saveErrorText(lang, reason, folder));
  $('paused').classList.toggle('hidden', !why);
  if (why) [$('pausedTitle').textContent, $('pausedHint').textContent] = why.map((s) => s.replace(saveText(lang)('retry'), t('batch_continue')));
  const hadFocus = $('list').contains(document.activeElement);
  $('list').replaceChildren(...items.map(itemRow));
  if (hadFocus) $('list').focus(); // 行会整个重画，焦点别掉回页首
}

async function loadTarget() {
  const mcpStatus = (await chrome.runtime.sendMessage({ type: 'mcpGetStatus' }).catch(() => null))?.status;
  target = await saveTarget({ mcpStatus });
  renderForm();
}

/** 只看得到 arxiv.org 的标签页：这是扩展已有的站点权限 */
async function loadTabs() {
  const tabs = await chrome.tabs.query({ url: 'https://arxiv.org/*' });
  const papers = tabs.map((tab) => pageContext(tab)).filter((x) => x.supported).map(({ arxivId, title }) => ({ id: arxivId, title: title.startsWith('arXiv:') ? '' : title }));
  openPapers = papers.filter((paper, i) => papers.findIndex((x) => x.id === paper.id) === i);
  renderForm();
}

const picked = () => {
  const ids = new Set([...$('pickList').querySelectorAll(':checked')].map((x) => x.value));
  return picks.filter((paper) => ids.has(paper.id));
};

/** 队列里没做完的也占名额 */
const queueRoom = () => Math.max(0, MAX_BATCH - batch.items.filter((x) => x.state !== 'done').length);

/** 按剩余名额分成装得下和装不下的。已经占着名额的（等待、失败）重新加入不再占；做完的会重新排队，要占 */
function splitByRoom(papers) {
  const holding = new Set(batch.items.filter((x) => x.state !== 'done').map((x) => x.id));
  let room = queueRoom();
  const [fit, rest] = [[], []];
  for (const paper of papers) (holding.has(paper.id) || room-- > 0 ? fit : rest).push(paper);
  return { fit, rest };
}

/** 全选只勾列表上标了 HTML 版、还没进队列也没导出过的 */
const selectable = () => [...$('pickList').querySelectorAll('input:not(:disabled):not([data-no-html]):not([data-done])')];

/** 已经在队列里的不用再勾 */
function markQueued() {
  const states = new Map(batch.items.map((x) => [x.id, x.state]));
  for (const box of $('pickList').querySelectorAll('input')) {
    const state = states.get(box.value);
    box.disabled = state === 'waiting' || state === 'running';
    box.toggleAttribute('data-done', state === 'done');
    if (box.disabled) box.checked = false;
    box.parentElement.querySelector('.by').textContent = box.disabled ? t('batch_pick_queued') : [state === 'done' && t('batch_pick_done'), box.dataset.by].filter(Boolean).join(' · ');
  }
}

function renderPickCount() {
  markQueued();
  const n = picked().length;
  const available = selectable().length;
  const room = queueRoom();
  const usable = Math.min(available, room); // 一批装不下整页时，全选勾前面这些
  const over = splitByRoom(picked()).rest.length > 0;
  $('pickAdd').disabled = !n || over;
  $('pickAdd').textContent = n ? t(over ? 'batch_pick_over' : 'batch_pick_add', { n, max: room }) : t('batch_pick_none');
  $('pickAll').disabled = !usable;
  $('pickAll').checked = usable > 0 && n >= usable;
  $('pickAll').indeterminate = n > 0 && !$('pickAll').checked;
  $('pickAllText').textContent = t(available > room ? 'batch_pick_first' : 'batch_pick_all', { n: usable, total: picks.length, max: MAX_BATCH });
}

function pickRow(paper) {
  const li = document.createElement('li');
  const label = document.createElement('label');
  const box = Object.assign(document.createElement('input'), { type: 'checkbox', value: paper.id });
  const name = Object.assign(document.createElement('span'), { className: 'name', textContent: paper.title });
  const by = Object.assign(document.createElement('span'), { className: 'by' });
  box.dataset.by = [paper.noHtml && t('batch_pick_no_html'), paper.id, paper.authors].filter(Boolean).join(' · ');
  if (paper.noHtml) box.dataset.noHtml = '';
  label.append(box, name, by);
  li.append(label);
  return li;
}

/** 弹窗在列表页、搜索页点「挑选论文」打开本页：把那一页重新取一次，列出来勾选 */
async function loadPicks(url) {
  $('pick').classList.remove('hidden');
  $('pickRetry').classList.add('hidden');
  $('pickStatus').textContent = t('batch_pick_loading');
  try {
    const response = await fetch(url, { credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    picks = readPaperList(new DOMParser().parseFromString(await response.text(), 'text/html'));
  } catch {
    $('pickStatus').textContent = t('batch_pick_failed');
    $('pickRetry').classList.remove('hidden');
    return;
  }
  $('pickStatus').textContent = picks.length ? '' : t('batch_pick_empty');
  $('pickList').replaceChildren(...picks.map(pickRow));
  for (const id of ['pickList', 'pickFoot', 'pickAllRow']) $(id).classList.toggle('hidden', !picks.length);
  renderPickCount();
}

function bindPicker(url) {
  $('pickRetry').addEventListener('click', () => loadPicks(url));
  $('pickList').addEventListener('change', renderPickCount);
  $('pickAll').addEventListener('change', () => {
    const on = $('pickAll').checked;
    const room = queueRoom();
    if (!on) for (const box of $('pickList').querySelectorAll(':checked')) box.checked = false;
    selectable().forEach((box, i) => { box.checked = on && i < room; });
    renderPickCount();
  });
  $('pick').addEventListener('submit', async (event) => {
    event.preventDefault();
    const papers = picked().map(({ id, title }) => ({ id, title }));
    if (!papers.length) return;
    revealQueue = true;
    await send('add', { papers, target: await saveKind() });
    for (const box of $('pickList').querySelectorAll(':checked')) box.checked = false;
    renderPickCount();
  });
  return loadPicks(url);
}

async function init() {
  lang = translations[await storage.getLanguage()] ? await storage.getLanguage() : 'en';
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  $('ids').placeholder = t('batch_placeholder');
  chrome.storage.sync.get({ themePreference: 'auto' }, (s) => applyThemePreference(s.themePreference));

  $('ids').addEventListener('input', renderForm);
  $('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const { ids } = findArxivIds($('ids').value);
    if (!ids.length) return;
    const { fit, rest } = splitByRoom(ids.map((id) => ({ id }))); // 一批装不下的留在输入框里，下一批接着加
    if (!fit.length) return;
    const kind = await saveKind();
    $('ids').value = rest.map((paper) => paper.id).join('\n');
    renderForm();
    await send('add', { papers: fit, target: kind });
  });
  $('tabs').addEventListener('click', async () => send('add', { papers: splitByRoom(openPapers).fit, target: await saveKind() }));
  $('chooseFolder').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('settings.html#save') }));
  $('pause').addEventListener('click', () => send('pause'));
  $('continue').addEventListener('click', async () => send('start', { target: await saveKind() }));
  $('retry').addEventListener('click', async () => send('retry', { target: await saveKind() }));
  $('clear').addEventListener('click', () => send('clear'));

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[BATCH_KEY]) return;
    batch = { ...batch, ...changes[BATCH_KEY].newValue };
    renderQueue();
    renderForm();
    if (picks.length) renderPickCount();
    if (!revealQueue || !batch.items.length) return;
    revealQueue = false;
    $('queue').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  window.addEventListener('focus', () => { loadTarget(); loadTabs(); }); // 从设置页选完文件夹、又开了论文之后回来
  batch = { ...batch, ...(await chrome.storage.local.get(BATCH_KEY))[BATCH_KEY] };
  renderQueue();
  renderForm();
  const from = paperListUrl(new URLSearchParams(location.search).get('from'));
  await Promise.all([loadTarget(), loadTabs(), from && bindPicker(from)]);
}

init();
