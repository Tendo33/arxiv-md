// 设置页里和 PDF 服务有关的两个动作：试一下 Key、重新装网络规则。都不申请权限，也不提交解析任务。
import { STORAGE_KEYS, TASK_STATUS } from '@config/constants';
import { shortErrorText } from '../popup/task-error-text';

/** 与 background/paddle-origin-rule.js 的 PADDLE_ORIGIN_RULE_ID 相同（测试会核对）；设置页只读规则，不写 */
export const UI_PADDLE_RULE_ID = 4001;
export const REINIT_CHECK_TIMEOUT_MS = 1500;

export const PROVIDERS = ['paddleocr', 'mineru'];
export const KEY_LINKS = {
  paddleocr: 'https://aistudio.baidu.com/account/accessToken',
  mineru: 'https://mineru.net/apiManage/token',
};

const fmt = (s, vars) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
const hostOf = (provider) => ((provider.hosts || [])[0] || '').replace(/^https?:\/\//, '').replace(/\/\*$/, '');

/** PaddleOCR 是 GET 随机 jobId，不提交任务、不扣额度 */
export async function testKey(provider, token, tr) {
  if (!token) return { ok: false, text: tr.token_empty_error };
  const r = provider.testConnection ? await provider.testConnection({ token }, {}) : { ok: true };
  if (r.ok) return { ok: true, text: tr.token_api_valid };
  const e = r.error || {};
  if (e.code === 'AUTH_INVALID') return { ok: false, text: tr.token_api_invalid };
  // 带 code 的错误 message 是 "paddleocr: PROVIDER_FAILED" 这类原始码，只进日志，不给用户看
  const reason = shortErrorText({ code: e.code, reason: e.reason, host: hostOf(provider) }, tr) || (e.code ? '' : e.message) || tr.err_short_failed_plain;
  return { ok: false, text: fmt(tr[`err_${e.code}`] || tr.token_test_error, { provider: provider.label, host: hostOf(provider), reason }) };
}

async function ruleReady(dnr) {
  if (!dnr?.getDynamicRules) return false;
  const timeout = new Promise((resolve) => { setTimeout(() => resolve(null), REINIT_CHECK_TIMEOUT_MS); });
  const rules = await Promise.race([Promise.resolve(dnr.getDynamicRules()), timeout]).catch(() => null);
  return Array.isArray(rules) && rules.some((rule) => rule?.id === UI_PADDLE_RULE_ID);
}

/** 等着重新装规则的任务（带 dnrReinitWaitSince）本身就在等重载，不算「在跑」，否则两边互等 */
async function runningTasks(local) {
  const list = (await local?.get(STORAGE_KEYS.TASKS).catch(() => null))?.[STORAGE_KEYS.TASKS];
  return (Array.isArray(list) ? list : []).filter((x) => x && (x.status === TASK_STATUS.PROCESSING || (x.status === TASK_STATUS.PENDING && x.dnrReinitWaitSince == null))).length;
}

/** 「网络规则未就绪」的恢复：规则已在就不重载，有任务在跑也不重载，否则重新载入扩展让后台重装规则 */
export async function reinit(tr, { runtime = chrome.runtime, local = chrome.storage.local, dnr = chrome.declarativeNetRequest } = {}) {
  const n = await runningTasks(local);
  if (n > 0) return { ok: false, text: n === 1 ? tr.pdf_reinit_busy_one : fmt(tr.pdf_reinit_busy, { n }) };
  if (await ruleReady(dnr)) return { ok: true, text: tr.pdf_reinit_ready };
  runtime.reload();
  return { ok: true, text: '' };
}
