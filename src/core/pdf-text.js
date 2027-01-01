// 论文没有网页版、改用 PDF 里的文字时，弹窗、页面和预览页怎么说。

/** 正文缺了什么 */
/** 论文已被作者撤回：笔记里写了，界面上也说一声。shown：弹窗打开时已经说过 */
export const withdrawnNotes = ({ withdrawn }, t, shown = false) => (withdrawn && !shown ? [t.withdrawn_saved] : []);

export function lackingText({ incomplete, fromPdf }, t) {
  if (fromPdf) return [t[fromPdf.read < fromPdf.pages ? 'pdf_text_part' : 'pdf_text_note'].replace('{pages}', fromPdf.pages).replace('{read}', fromPdf.read)];
  return incomplete ? [t.popup_copied_incomplete] : [];
}

/** 缺的那些在 PDF 里；什么也不缺时没有。PDF 里的文字已经能拿去问，附上 PDF 只是更全 */
export function fixFor({ incomplete, fromPdf }, address, t, asking = false) {
  if (!fromPdf && !incomplete) return undefined;
  return { what: 'pdf', urls: [address], ...(fromPdf ? { enough: true, title: asking ? t.pdf_text_asking : t.pdf_text_title } : {}) };
}

/** 再点一次也许就好了 */
export const isTransient = (code) => ['pdf_network', 'pdf_timeout', 'pdf_http'].includes(code);

/** 批量里失败的一篇：论文本身没有能读的正文，重试多少次都一样。其余的（没响应、给错了东西、原因不明）值得再试 */
export const isHopeless = (code) => ['NO_HTML', 'EMPTY_HTML', 'pdf_missing', 'pdf_no_text', 'pdf_too_large', 'pdf_parse'].includes(code);

/** PDF 没读出来的原因 */
export const pdfFailText = (code, t) => t[`pdf_err_${code}`] || t.pdf_err_pdf_parse;

/** 同上，再说明旁边的「从 PDF 解析」对扫描版管不管用 */
export function pdfParseText(code, t) {
  const why = pdfFailText(code, t);
  return code === 'pdf_no_text' ? `${why}${why.endsWith('。') ? '' : ' '}${t.pdf_scan_parse}` : why;
}

/** 正文读不出来、PDF 由用户拖给 AI 时，和问题一起复制的内容 */
export const bareNote = ({ title, url }) => `# ${title}\n\n${url}\n`;
