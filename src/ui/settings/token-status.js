// 设置页 Key 状态行：单色内联 SVG（currentColor，同 save-status.js）+ 文字，不用 emoji。
// 颜色由 .token-status.success / .error / .testing 决定，显示/隐藏也只靠这些类，不再写 inline style.display。
import { svg } from '@utils/dom';
import { STATUS_ICONS, splitStatusEmoji } from '../shared/status-icons';

const statusEl = (doc) => doc.getElementById('tokenStatus');

/**
 * @param {'success'|'error'|'testing'} kind
 * @param {{tested?: boolean}} opts tested=true 表示这是连接测试的结果，失焦时的格式检查不得覆盖它
 */
export function showTokenStatus(doc, kind, text, { tested = false } = {}) {
  const el = statusEl(doc);
  el.className = `token-status ${kind}`;
  if (tested) el.setAttribute('data-tested', '');
  else el.removeAttribute('data-tested');
  el.replaceChildren(svg(doc, STATUS_ICONS[kind]), doc.createTextNode(splitStatusEmoji(text).text));
  return el;
}

export function clearTokenStatus(doc) {
  const el = statusEl(doc);
  el.className = 'token-status';
  el.removeAttribute('data-tested');
  el.replaceChildren();
}

export function hasTestedResult(doc) {
  return statusEl(doc).hasAttribute('data-tested');
}
