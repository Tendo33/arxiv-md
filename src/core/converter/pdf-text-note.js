import { buildFrontMatter } from '@core/export-options';
import { buildArxivBibtex } from '@core/bibtex';
import { withdrawnLine } from '@core/withdrawn';

const letters = (text) => text.toLowerCase().replace(/[^\p{L}]/gu, '');
/** 正文开头已经有摘要了 */
const hasAbstract = (markdown, abstract) => letters(markdown.slice(0, 8000)).includes(letters(abstract).slice(0, 40));

/** 从 PDF 文字层拼成的论文：开头写明来历，AI 看到残缺的公式时知道原因 */
export function pdfTextNote({ markdown, pages, read }, { paperInfo, pdfUrl, includeMetadata, exportOptions = {} }) {
  const { arxivId, title = '', authors = [], year, abstract = '', categories, withdrawn } = paperInfo;
  const names = Array.isArray(authors) ? authors : [authors].filter(Boolean);
  const head = includeMetadata ? buildFrontMatter({ title, arxivId, source: 'pdf-text', authors: names, year, url: paperInfo.url || `https://arxiv.org/abs/${arxivId}`, categories, withdrawn }, exportOptions) : '';
  const about = [
    `# ${title || `arXiv:${arxivId}`}`,
    withdrawn && withdrawnLine(withdrawn, arxivId),
    names.length && `**Authors:** ${names.join(', ')}`,
    `> **PDF text layer / PDF 文字层** — this paper has no HTML version, so the text comes from its PDF${read < pages ? ` (first ${read} of ${pages} pages)` : ''}: formulas, tables and figures may be incomplete. Tables are rebuilt from where the words stand; a formula is put together from where its symbols stand, marked [Formula, PDF p. N]. Check both on that page. Of a figure only the caption and the words in it are here, without the numbers along its axes; the page next to its name shows the picture. PDF: <${pdfUrl}>`,
    abstract && !hasAbstract(markdown, abstract) && `## Abstract\n\n${abstract.trim()}`,
  ].filter(Boolean);
  const bibtex = exportOptions.appendBibtex ? `\n\n## BibTeX\n\n\`\`\`bibtex\n${buildArxivBibtex({ arxivId, title, authors: names, year }).trim()}\n\`\`\`` : '';
  return `${head}${about.join('\n\n')}\n\n${markdown.trim()}${bibtex}\n`;
}
