// 从一段文字里找出 arXiv 论文编号：每行一个、网址、参考文献都行
import { REGEX } from '@config/constants';

const ARCHIVES = 'astro-ph|cond-mat|gr-qc|hep-ex|hep-lat|hep-ph|hep-th|math-ph|nlin|nucl-ex|nucl-th|physics|quant-ph|math|cs|q-bio|q-fin|stat|acc-phys|adap-org|alg-geom|ao-sci|atom-ph|bayes-an|chao-dyn|chem-ph|cmp-lg|comp-gas|dg-ga|funct-an|mtrl-th|patt-sol|plasm-ph|q-alg|solv-int|supr-con';
// 前后不能再接数字，避免把 DOI、页码里的一段认成编号；月份只能是 01–12
const ID = new RegExp(`(?<!\\d)(?<!\\d\\.)(\\d{2}(?:0[1-9]|1[0-2])\\.\\d{4,5}(?:v\\d+)?)(?![\\d])|\\b((?:${ARCHIVES})(?:\\.[A-Z]{2})?/\\d{7}(?:v\\d+)?)(?!\\d)`, 'gi');

/** 从 URL 或纯 ID 文本中提取 arXiv 论文 ID */
export function extractArxivId(text) {
  if (typeof text !== 'string') return null;
  const normalized = text.trim();
  const match = normalized.match(REGEX.ARXIV_ID);
  if (match) return match[1];
  const bare = normalized.match(/^((?:\d{4}\.\d{4,5}|[a-z-]+\/[0-9]{7})(?:v\d+)?)$/i);
  return bare ? bare[1] : null;
}

/** @returns {{ ids: string[], unknownLines: number }} 去重后的编号；一个编号都没有的非空行数 */
export function findArxivIds(text) {
  const ids = [];
  let unknownLines = 0;
  for (const line of String(text || '').split(/\r?\n/)) {
    const found = [...line.matchAll(ID)].map((m) => m[1] || m[2]);
    if (!found.length && line.trim()) unknownLines += 1;
    for (const id of found) if (!ids.includes(id)) ids.push(id);
  }
  return { ids, unknownLines };
}
