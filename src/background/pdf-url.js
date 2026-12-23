function isPublicHttpsUrl(raw) {
  if (typeof raw !== 'string' || !raw) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (!h || h === 'localhost' || h.endsWith('.localhost') || h === '0.0.0.0' || h === '[::1]') return false;
    if (/^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    return true;
  } catch {
    return false;
  }
}

// 任务要发给解析后端的 PDF 地址（只接受公网 https:// 地址；缺失或非法协议/内网地址时按 arXiv ID 拼）
export function pdfUrlOf(task) {
  const p = task.paperInfo || {};
  if (isPublicHttpsUrl(p.pdfUrl)) {
    return p.pdfUrl;
  }
  return `https://arxiv.org/pdf/${p.arxivId}.pdf`;
}
