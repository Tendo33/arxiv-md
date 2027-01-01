import { API } from '@config/constants';

/** arXiv 的论文页：摘要页、PDF、HTML 版；第 1 组是哪一种，第 2 组是编号（带版本号） */
export const PAPER_PAGE = /^https:\/\/arxiv\.org\/(abs|pdf|html)\/([^?#]+?)(?:\.pdf)?\/?(?:[?#].*)?$/i;

/** 摘要页的编号在 arXiv 上查不到：标题是「[2612.99999] Article not found」 */
export const isMissingPaper = (title) => /^\s*(?:\[[^\]]*\]\s*)?Article not found\s*$/i.test(title || '');

/** 这一页对应的 PDF，保留网址里的版本号；不是论文页就是空串 */
export function pdfAddress(url) {
  const id = PAPER_PAGE.exec(url || '')?.[2];
  return id ? `${API.ARXIV_PDF}/${id}` : '';
}
