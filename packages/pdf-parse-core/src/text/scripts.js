// 上标、下标：PDF 里只是小一号、高一点或低一点的字，直接连起来 R 的 e 次就成了「Re」、10 的负三次成了「10−3」。
// 按字号和基线认出来，写成 <sup>、<sub>（和网页版导出一致）；单独成行的公式里写成 ^、_。

import { shownOnly } from './symbols.js';

const SMALL = 0.8;
const NEARLY = 0.9; // JMIR 表格里的注释字母只小一点（0.82–0.88），但抬得很高
const MARK = /^\s*(?:[a-z](?:\s*,\s*[a-z])*,?|[−–-]?\d{1,2})\s*$/;
const inked = (s) => s.replace(/\s/g, '');
const PLAIN = /^[\s.,;:'’′*∗†‡§¶#°◦™®©"”“()[\]]*$/; // 星号、撇号、度数本来就在上面，不用标
const PRIME = /^[\s'’′*∗†‡§¶#°◦™®©"”“]*$/; // 公式里的括号、逗号也分上下标
const OPEN = /^\s*[([]$/;
const ORDINAL = /^(st|nd|rd|th)$/;

const tagged = (kind, text) => `<${kind}>${text}</${kind}>`;
const caret = (kind, text) => `${kind === 'sup' ? '^' : '_'}${/^[^\s]$/u.test(text) ? text : `{${text}}`}`;

/** 去掉标记，只留字：给判断「是不是数字、是不是以小写开头」用 */
export const unmarked = (text) => text.replace(/<\/?su[bp]>/g, '');

/**
 * 一行里从左到右的片段 → 文字
 * @param {{ str: string, x: number, y: number, w: number, size: number }[]} parts
 * @param {{ size: number, y: number, formula?: boolean }} line 这一行大多数字的字号和基线
 */
export function scripted(parts, { size, y, formula = false }) {
  const raised = (p) => { const up = (p.y - y) / size; return up >= 0.3 && up < 0.6; };
  const note = (p) => p.size >= size * SMALL && p.size < size * NEARLY && MARK.test(p.str) && raised(p);
  const small = (p) => p.size < size * SMALL || note(p);
  // 只有一对大括号、没有字的碎片：它的基线不是文字的基线，比不出高低
  const comparable = parts.some((p) => !small(p) && /[\p{L}\p{N}∑∏∫]/u.test(p.str));
  const kindOf = (p, before) => {
    if (!small(p) || !comparable) return '';
    if ((formula ? PRIME : PLAIN).test(p.str)) return (!formula && before) || ''; // 「k d,i」里的逗号跟着前后的下标走
    const up = (p.y - y) / size;
    return up >= 0.2 && up < 0.8 ? 'sup' : up <= -0.06 && up > -0.5 ? 'sub' : '';
  };
  const groups = [];
  let at = null;
  for (const [i, p] of parts.entries()) {
    if (!p.str) continue;
    const gap = at === null ? 0 : p.x - at;
    const last = groups.at(-1);
    // pdf.js 在上标前后补的窄空格，不是真空格
    if (!p.str.trim()) { if (last) { last.blank = true; last.space ||= (p.w || 0) > size * 0.15; at = p.x + (p.w || 0); } continue; }
    let kind = kindOf(p, last?.kind);
    // 「[12]」整个在上面：左括号跟着后面的数字走
    if (!kind && small(p) && OPEN.test(p.str)) { const next = parts.slice(i + 1).find((o) => o.str?.trim()); if (next && Math.abs(next.y - p.y) < size * 0.1) kind = kindOf(next, ''); }
    if (kind && ORDINAL.test(p.str.trim()) && /\d$/.test(last?.text || '')) kind = '';
    const script = kind || (last?.note ? '' : last?.kind); // 注释字母后面的空格是真空格：「LSM c 67.5」
    const space = at !== null && (last.space || (last.blank && !script) || /\s$/.test(last.text) || /^\s/.test(p.str) || gap > (script ? size * 0.22 : p.size * 0.15));
    if (last && last.kind === kind) last.text += (space ? ' ' : '') + p.str; else groups.push({ kind, text: p.str, before: Boolean(last) && space });
    Object.assign(groups.at(-1), { space: false, blank: false, note: note(p) });
    at = p.x + (p.w || 0);
  }
  return shownOnly(groups.map((g) => {
    const text = g.text.replace(/\s+/g, ' ').trim();
    return (g.before ? ' ' : '') + (g.kind && inked(text) ? (formula ? caret : tagged)(g.kind, text) : text);
  }).join('')).replace(/\s+/g, ' ').trim();
}
