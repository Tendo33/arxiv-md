// 批量导出页：收集论文、显示后台队列。转换和保存都在后台，关掉页面不影响
import { translations } from '@config/locales';
import { isHopeless } from '@core/pdf-text';
import { applyThemePreference } from '@core/export-options';
import { findArxivIds } from '@core/arxiv-ids';
import { BATCH_KEY, MAX_BATCH } from '@config/constants';
import { readSaved, unlockFolder } from '@utils/folder-store';
import { saveErrorText, saveTarget, saveText } from '@utils/save-panel';
import storage from '@utils/storage';
import { h, icon, setText } from '@utils/ui-dom';
import { paperListUrl, readPaperList } from '@core/paper-list';
import { pageContext } from '../popup/page-context';

const $ = (id) => document.getElementById(id);
const PAGE_ERROR = { NO_HTML: 'batch_err_no_html', EMPTY_HTML: 'batch_err_no_html', SOURCE_BUSY: 'batch_err_busy', pdf_no_text: 'batch_err_scan', pdf_missing: 'batch_err_missing', pdf_too_large: 'batch_err_large', pdf_parse: 'batch_err_damaged', pdf_not_pdf: 'batch_err_not_pdf' };
const readsPdf = Boolean(chrome.offscreen); // 没有 HTML 版的，后台能改读 PDF 里的文字；Firefox 不能
const PAUSE_TEXT = { NETWORK_OFFLINE: 'batch_paused_offline', SOURCE_BUSY: 'batch_paused_busy' };

let lang = 'en';
let target = { kind: '', name: '' };
let openPapers = [];
let picks = []; // 从列表页读到的论文
let revealQueue = false; // 刚从列表里加了论文：队列一画出来就滚过去
let batch = { status: 'idle', items: [] };
const files = new Map(); // 下载编号 → 文件还在不在；浏览器没有记录的不在里面，那样点不开
const gone = new Set(); // 笔记文件夹里点开时才发现不在了的

const t = (key, vars = {}) => Object.entries(vars).reduce((text, [name, value]) => text.replace(`{${name}}`, value), translations[lang][key]);
const send = (op, extra = {}) => chrome.runtime.sendMessage({ type: 'BATCH', op, ...extra }).catch(() => {});

const isSaved = (id) => batch.items.some((x) => x.id === id && x.state === 'done');
const isGone = (item) => (item.downloadId == null ? gone.has(item.path) : files.get(item.downloadId) === false);

/** 存好的文件还在不在。浏览器被问到时才去看磁盘，看完再用事件告诉我们 */
async function checkFiles() {
  const ids = batch.items.filter((x) => x.state === 'done' && x.downloadId != null).map((x) => x.downloadId);
  if (!ids.length || !chrome.downloads?.show) return;
  const before = JSON.stringify([...files]);
  for (const id of ids) {
    const [item] = await chrome.downloads.search({ id }).catch(() => []);
    if (item) files.set(id, item.exists !== false); else files.delete(id);
  }
  if (JSON.stringify([...files]) !== before) renderQueue();
}

/** 下载的在文件夹里指给用户看；笔记文件夹里的浏览器指不出来，直接打开看 */
async function openSaved(item) {
  if (item.downloadId != null) { chrome.downloads.show(item.downloadId); return; }
  const file = await readSaved(item.path).catch(() => null);
  if (!file) { gone.add(item.path); renderQueue(); return; }
  const url = URL.createObjectURL(new Blob([file], { type: 'text/plain;charset=utf-8' }));
  window.open(url);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** 权限要在点击里恢复；没恢复就让后台停在第一篇并说明原因 */
async function saveKind() {
  if (target.locked) target.locked = !(await unlockFolder().catch(() => false));
  return target.kind || 'download';
}

function renderForm() {
  const { ids, unknownLines } = findArxivIds($('ids').value);
  const pasted = splitByRoom(ids.map((id) => ({ id })));
  const tabs = splitByRoom(openPapers.filter((paper) => !isSaved(paper.id)));
  const again = pasted.fit.filter((paper) => isSaved(paper.id)).length;
  $('add').disabled = !pasted.fit.length;
  $('add').textContent = ids.length ? t('batch_add', { n: pasted.fit.length }) : t('batch_add_none');
  $('found').textContent = [
    (pasted.rest.length || tabs.rest.length) && t('batch_limit', { n: MAX_BATCH }),
    unknownLines && t('batch_unknown', { n: unknownLines }),
    again && t('batch_again', { n: again }),
  ].filter(Boolean).join(lang === 'zh' ? '，' : '. ');
  $('skip').classList.toggle('hidden', !again);
  $('tabs').classList.toggle('hidden', !tabs.fit.length && !tabs.rest.length);
  $('tabs').disabled = !tabs.fit.length;
  $('tabs').textContent = t('batch_tabs', { n: tabs.fit.length });
  $('targetText').textContent = target.kind ? t('batch_target_named', { name: target.name }) : t('batch_target_download');
  $('chooseFolder').classList.toggle('hidden', Boolean(target.kind));
}

/** 存到了哪：能点开的是按钮 */
function itemFile(item) {
  const name = item.path;
  if (item.state !== 'done' || !name) return null;
  if (isGone(item)) return h('span', { class: 'at gone' }, t('batch_gone', { name }), ' ', h('button', { class: 'link', text: t('batch_save_again'), onclick: async () => send('add', { papers: [{ id: item.id, title: item.title }], target: await saveKind() }) }));
  const shows = item.downloadId != null && files.has(item.downloadId);
  if (!shows && item.target !== 'folder') return h('span', { class: 'at', text: name });
  const label = t(shows ? 'batch_show' : 'batch_open_file', { name });
  return h('button', { class: 'file', title: label, 'aria-label': label, onclick: () => openSaved(item) }, icon(shows ? 'folder' : 'external', 14), h('span', { text: name }));
}

function itemNote(item) {
  if (item.state === 'failed') return t(PAGE_ERROR[item.code] || 'batch_err_other');
  if (item.state !== 'done') return '';
  return [item.fromPdf && t('batch_from_pdf'), item.incomplete && t('batch_incomplete'), item.imagesFailed && saveText(lang)('imagesFailed', { failed: item.imagesFailed })].filter(Boolean).join(' · ');
}

/** 重试没用的一篇：从这里去看 PDF，或去论文页转换 */
function itemWays({ id, state, code }) {
  if (state !== 'failed' || !isHopeless(code)) return null;
  const way = (href, key) => h('a', { href, target: '_blank', rel: 'noreferrer', text: t(key) });
  return h('div', { class: 'ways' }, code !== 'pdf_missing' && way(`https://arxiv.org/pdf/${id}`, 'open_pdf'), way(`https://arxiv.org/abs/${id}`, 'batch_open_paper'));
}

function itemRow(item) {
  const { id, state } = item;
  const partial = Boolean(item.incomplete) || (state === 'done' && isGone(item));
  const mark = { waiting: () => icon('clock', 18), running: () => h('span', { class: 'spinner', 'aria-hidden': 'true' }), failed: () => icon('alert', 18), done: () => icon(partial ? 'alert' : 'check', 18) }[state]();
  mark.classList.add('mark');
  const note = itemNote(item);
  const remove = t('batch_remove', { id });
  return h('li', { 'data-state': state, class: partial && 'is-partial' }, mark,
    h('div', {}, h('a', { href: `https://arxiv.org/abs/${id}`, target: '_blank', rel: 'noreferrer', text: item.title || `arXiv:${id}` }), itemFile(item), h('span', { class: note ? 'note' : 'note sr-only', text: note || t(`batch_${state}`) }), itemWays(item)),
    state !== 'running' && h('button', { class: 'icon-btn remove', title: remove, 'aria-label': remove, onclick: () => send('remove', { id }) }, icon('close', 15)));
}

const lastSaved = () => batch.items.findLast((x) => x.state === 'done' && files.get(x.downloadId));

function renderQueue() {
  const { items, status, reason, folder } = batch;
  $('queue').classList.toggle('is-empty', !items.length);
  const count = (state) => items.filter((x) => x.state === state).length;
  const [done, failed, waiting, running] = ['done', 'failed', 'waiting', 'running'].map(count);
  setText($('summary'), t(!items.length ? 'batch_empty' : failed ? 'batch_summary_failed' : 'batch_summary', { done, total: items.length, failed }));
  const share = (n) => `${items.length ? Math.round((n / items.length) * 100) : 0}%`;
  $('bar').style.width = share(done);
  $('barFailed').style.width = share(failed);
  $('bar').parentElement.setAttribute('aria-valuemax', items.length);
  $('bar').parentElement.setAttribute('aria-valuenow', done + failed);

  const stopping = status === 'paused' && running > 0;
  $('pause').classList.toggle('hidden', !(status === 'running' && waiting) && !stopping);
  $('pause').disabled = stopping;
  $('pause').textContent = t(stopping ? 'batch_pausing' : 'batch_pause');
  $('continue').classList.toggle('hidden', status !== 'paused' || stopping || !waiting);
  const over = status !== 'running' && !waiting;
  const hopeless = items.filter((x) => x.state === 'failed' && isHopeless(x.code)).length;
  $('retry').classList.toggle('hidden', !over || failed === hopeless);
  $('retry').textContent = t('batch_retry_failed', { n: failed - hopeless });
  $('show').classList.toggle('hidden', !over || !lastSaved());
  $('hopeless').classList.toggle('hidden', !over || !hopeless);
  $('hopeless').textContent = t(failed === hopeless ? 'batch_hopeless_all' : 'batch_hopeless', { n: hopeless });
  $('clear').classList.toggle('hidden', status === 'running' || running > 0);

  const why = status === 'paused' && reason !== 'user' && (PAUSE_TEXT[reason] ? t(PAUSE_TEXT[reason]) : saveErrorText(lang, reason, folder));
  $('paused').classList.toggle('hidden', !why);
  if (why) [$('pausedTitle').textContent, $('pausedHint').textContent] = why.map((s) => s.replace(saveText(lang)('retry'), t('batch_continue')));
  const hadFocus = $('list').contains(document.activeElement);
  const shown = over && failed ? [...items].sort((a, b) => (b.state === 'failed') - (a.state === 'failed')) : items; // 做完了，没存成的排在最前
  $('list').replaceChildren(...shown.map(itemRow));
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

/** 全选只勾导得出的（有 HTML 版，或能读 PDF）、还没进队列也没导出过的 */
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
  const by = [paper.noHtml && t(readsPdf ? 'batch_pick_pdf' : 'batch_pick_no_html'), paper.id, paper.authors].filter(Boolean).join(' · ');
  return h('li', {}, h('label', {}, h('input', { type: 'checkbox', value: paper.id, 'data-by': by, 'data-no-html': Boolean(paper.noHtml) && !readsPdf }), h('span', { class: 'name', text: paper.title }), h('span', { class: 'by' })));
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
  $('skip').addEventListener('click', () => {
    $('ids').value = findArxivIds($('ids').value).ids.filter((id) => !isSaved(id)).join('\n');
    renderForm();
    $('ids').focus();
  });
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
  $('show').addEventListener('click', () => openSaved(lastSaved()));
  chrome.downloads?.onChanged?.addListener(({ id, exists }) => { if (exists && files.has(id)) { files.set(id, exists.current); renderQueue(); } });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[BATCH_KEY]) return;
    batch = { ...batch, ...changes[BATCH_KEY].newValue };
    for (const item of batch.items) if (item.state !== 'done') gone.delete(item.path);
    renderQueue();
    renderForm();
    checkFiles();
    if (picks.length) renderPickCount();
    if (!revealQueue || !batch.items.length) return;
    revealQueue = false;
    $('queue').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  window.addEventListener('focus', () => { loadTarget(); loadTabs(); checkFiles(); }); // 从设置页选完文件夹、又开了论文之后回来
  batch = { ...batch, ...(await chrome.storage.local.get(BATCH_KEY))[BATCH_KEY] };
  renderQueue();
  renderForm();
  const from = paperListUrl(new URLSearchParams(location.search).get('from'));
  await Promise.all([loadTarget(), loadTabs(), checkFiles(), from && bindPicker(from)]);
}

init();
