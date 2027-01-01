/**
 * 作者撤回的论文：从 arXiv 的备注（或很早以前写在摘要里的话）认出来，笔记开头写明。不依赖 DOM，后台、页面和 to-md-mcp 都用。
 * 撤回以后 arXiv 只留旧版正文，不说一声的话，用户和 AI 都会当成还有效的论文来读。
 */
const SAID = /^\W*(?:(?:this|the|our)\s+(?:paper|article|submission|manuscript|work|preprint|version|note|arxiv\s+\w+)\s+(?:has\s+been|have\s+been|was|is(?:\s+being)?)\s+(?:temporarily\s+)?)?withdrawn\b(?!\s+(?:paper|submission|version)s?\b)/i;
const MAX_REASON = 400;

const oneLine = (text) => String(text || '').replace(/\s+/g, ' ').trim();

/** @returns {{ reason: string }|null} 每段话都不是在说撤回时为 null */
export function withdrawnFrom(...texts) {
  const said = texts.map(oneLine).find((text) => SAID.test(text));
  return said ? { reason: said.length > MAX_REASON ? `${said.slice(0, MAX_REASON - 1)}…` : said } : null;
}

/** 写在标题下面的那一行 */
export function withdrawnLine({ reason = '' } = {}, arxivId = '') {
  const why = reason.replace(/[\\`*_[\]<>$]/g, '\\$&');
  const end = /[.!?…]$/.test(why) ? '' : '.';
  const id = String(arxivId).replace(/v\d+$/i, '');
  return `> **Withdrawn / 已撤回** — this paper was withdrawn from arXiv, so its claims may not stand. The text below is an earlier version.${why ? ` Note on arXiv: “${why}${end}”` : ''}${id ? ` <https://arxiv.org/abs/${id}>` : ''}`;
}

/** 把那一行放在一级标题后面；没有标题就放在最前面 */
export function markWithdrawn(markdown, withdrawn, arxivId) {
  if (!withdrawn) return markdown;
  const line = withdrawnLine(withdrawn, arxivId);
  const title = /^\s*# [^\n]+\n/.exec(markdown);
  return title ? `${title[0]}\n${line}\n${markdown.slice(title[0].length)}` : `${line}\n\n${markdown}`;
}
