// 状态图标：单色内联 SVG（currentColor），取代 ✅ ❌ ⏳ 文本 emoji；popup 提示条与设置页 Key 状态行共用，画法同 save-status.js。
const ATTRS = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };

export const STATUS_ICONS = {
  success: ['svg', ATTRS, [['polyline', { points: '20 6 9 17 4 12' }]]],
  error: ['svg', ATTRS, [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 8v5M12 16v.5' }]]],
  testing: ['svg', ATTRS, [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5l3 2' }]]],
};

const EMOJI_KIND = { '✅': 'success', '❌': 'error', '⏳': 'testing' };

/**
 * 拆出文案开头的状态 emoji（locales 里保留，系统通知还要用）：界面里改画 SVG，文字不再带 emoji。
 * @returns {{kind: 'success'|'error'|'testing'|null, text: string}}
 */
export function splitStatusEmoji(message) {
  const s = String(message);
  const m = s.match(/^(✅|❌|⏳)\s*/u);
  return m ? { kind: EMOJI_KIND[m[1]], text: s.slice(m[0].length) } : { kind: null, text: s };
}
