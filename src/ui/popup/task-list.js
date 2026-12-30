// 弹窗里的 PDF 解析任务：一行一个，平时最多 3 个；失败的写出原因
import logger from '@utils/logger';
import { translations } from '@config/locales';
import { TASK_STATUS } from '@config/constants';
import { providerLabel } from '@config/pdf-providers';
import { formatTimeAgo } from '@utils/time-ago';
import { ask, h, icon } from '@utils/ui-dom';
import { recentTasks } from './page-context';
import { taskErrorText, taskErrorTitle } from './task-error-text';

const SHOWN = 3;
const WORKING = [TASK_STATUS.PENDING, TASK_STATUS.PROCESSING];
// 1.2.2 前留下的 awaiting_* 任务：点重试直接解析
const NEEDS_RETRY = [TASK_STATUS.FAILED, TASK_STATUS.AWAITING_CONSENT, TASK_STATUS.AWAITING_DISCLOSURE];

/** @param {{ retry: Function, remove: Function }} on */
export function createTaskRow(task, lang, on) {
  const t = translations[lang];
  const { id, status, progress, paperInfo = {}, createdAt, zipUrl } = task;
  const title = paperInfo.title || paperInfo.arxivId || '';
  const state = {
    [TASK_STATUS.PENDING]: t.popup_status_pending,
    [TASK_STATUS.PROCESSING]: `${t.popup_status_processing} ${Number(progress) || 0}%`,
    [TASK_STATUS.COMPLETED]: formatTimeAgo(createdAt, lang, t.popup_time_just_now, Date.now(), 'narrow'),
    [TASK_STATUS.FAILED]: t.popup_status_failed,
  }[status] || t.popup_status_needs_retry;
  const failed = status === TASK_STATUS.FAILED;
  // 失败原因按错误码说白话；认不出的原文只放 title
  const why = failed ? taskErrorText(task, t) : status === TASK_STATUS.PENDING && task.dnrReinitWaitSince != null ? t.popup_note_dnr_wait : '';
  return h('li', { 'data-task-id': id, 'data-status': status },
    h('span', { class: 'name', title: task.filename ? `${title}\n${t.content_result_saved.replace('{filename}', task.filename)}` : title, text: title }),
    h('div', { class: 'row' },
      h('small', { class: failed && 'bad', title: providerLabel(task.provider), text: state }),
      status === TASK_STATUS.COMPLETED && zipUrl && h('button', { class: 'link', 'data-action': 'download', text: t.popup_action_download, onclick: () => chrome.downloads.download({ url: zipUrl }) }),
      NEEDS_RETRY.includes(status) && h('button', { class: 'link', 'data-action': 'retry', text: t.popup_action_retry, onclick: () => on.retry(id) })),
    h('button', { class: 'icon-btn', 'data-action': 'delete', title: t.popup_action_delete, 'aria-label': `${t.popup_action_delete} ${title}`, onclick: () => on.remove(id) }, icon('close', 14)),
    why && h('small', { class: 'why', title: failed ? taskErrorTitle(task, why) : null, role: failed ? null : 'status', text: why }));
}

/** @returns {Element} 自己读任务、跟着后台更新；没有任务时隐藏 */
export function createTaskList({ lang, onResize = () => {} }) {
  const t = translations[lang];
  const root = h('section', { id: 'tasks', class: 'list', hidden: true });
  const said = h('p', { class: 'sr-only', role: 'status' });
  let tasks = [];
  let all = false;

  async function call(message, failText, okText = '') {
    const res = await chrome.runtime.sendMessage(message).catch((error) => { logger.error(`${message.type} failed:`, error); });
    said.textContent = res?.success ? okText : failText;
    if (!res?.success) note(failText);
    await load();
  }
  let noteText = '';
  function note(text) { noteText = text; }

  const on = {
    retry: (taskId) => call({ type: 'RETRY_TASK', taskId }, t.popup_toast_retry_failed, t.popup_toast_retry_success),
    async remove(taskId) {
      if (await ask({ title: t.popup_confirm_delete, yes: t.popup_btn_confirm, no: t.popup_btn_cancel })) await call({ type: 'DELETE_TASK', taskId }, t.popup_toast_delete_failed, t.popup_toast_delete_success);
    },
    async clear() {
      if (await ask({ title: t.popup_confirm_clear, yes: t.popup_btn_confirm, no: t.popup_btn_cancel })) await call({ type: 'CLEAR_COMPLETED_TASKS' }, t.popup_toast_clear_failed, '');
    },
  };

  function draw() {
    root.hidden = !tasks.length;
    const focused = root.contains(document.activeElement) ? { id: document.activeElement.closest('li')?.dataset.taskId, action: document.activeElement.dataset.action } : null;
    const rows = [];
    for (const task of recentTasks(tasks, all ? Infinity : SHOWN)) {
      try { rows.push(createTaskRow(task, lang, on)); } catch (error) { logger.warn('Skip broken task:', task?.id, error); } // 坏一条不影响其余
    }
    const over = tasks.length > SHOWN;
    const finished = all && tasks.some((x) => !WORKING.includes(x.status));
    root.replaceChildren(
      h('div', { class: 'list-top' }, h('h2', { text: t.popup_recent }), h('span', { class: 'row' },
        finished && h('button', { id: 'tasks-clear', class: 'link link-quiet', text: t.popup_btn_clear_completed, onclick: on.clear }),
        over && h('button', { id: 'tasks-all', class: 'link link-quiet', 'aria-expanded': String(all), text: all ? t.popup_recent_less : t.popup_recent_all.replace('{n}', tasks.length), onclick: () => { all = !all; draw(); root.querySelector('#tasks-all')?.focus(); } }))),
      noteText && h('p', { class: 'bad', text: noteText }),
      h('ul', { class: all && over ? 'is-open' : null, tabindex: all && over ? '0' : null, 'aria-label': t.popup_recent }, rows),
      said,
    );
    noteText = '';
    // 重画会换掉行里的按钮，焦点按任务找回来
    if (focused) (root.querySelector(`[data-task-id="${CSS.escape(focused.id || '')}"] [data-action]`) || root.querySelector('button'))?.focus();
    onResize();
  }

  async function load() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_TASKS' });
      if (!res?.success) throw new Error(res?.error);
      tasks = res.tasks || [];
      draw();
    } catch (error) { logger.error('Failed to load tasks:', error); }
  }

  let timer;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.mineruTasks) return;
    clearTimeout(timer);
    timer = setTimeout(load, 120);
  });
  load();
  return root;
}
