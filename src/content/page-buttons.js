// 摘要页投稿记录下面的一排按钮：保存 Markdown、下载 PDF、复制 BibTeX，进度和结果就写在它们下面。
// 放在 Shadow DOM 里；按钮和卡片的样子来自共用的 utils/page-ui.js。
import { copyText } from '@utils/clipboard';
import metadataExtractor from '@core/metadata-extractor';
import logger from '@utils/logger';
import { fetchWithTimeout } from '@utils/fetch-timeout';
import { buildArxivBibtex, chooseBibtex } from '@core/bibtex';
import storage from '@utils/storage';
import { translations } from '@config/locales';
import { providerLabel, PDF_PROVIDER_LABELS } from '@config/pdf-providers';
import { createCard, followTheme, pageStyles } from '@utils/page-ui';
import { h, icon, setText } from '@utils/ui-dom';

const STYLE = `
:host { display: block; margin: 14px 20px 18px; }
.strip { max-width: 560px; }
.buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.act { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 38px; padding: 6px 15px; border: 1px solid transparent; border-radius: 10px; background: var(--fill); color: var(--ink); font-weight: 500; text-align: start; }
.act:hover { background: var(--fill-hover); }
.act.main { background: var(--brand); color: #fff; }
.act.main:hover { background: var(--brand-hover); }
.act:disabled, .act:disabled:is(:hover, .main) { background: var(--fill); color: var(--ink-2); cursor: default; }
.about { margin: 8px 0 0; color: var(--ink-2); font-size: 13px; line-height: 1.55; }
.about:empty { display: none; }
.ask { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 16px; }
.ask[hidden] { display: none; }
.ask > :is(.ask-top, .ask-hint) { flex: 1 0 100%; margin: 0; }
.ask-top > span { margin-left: 4px; }
.ask > :is(.asks, .own) { margin: 0; }
.ask > .own { flex: 1 1 200px; }
.ask[inert] { opacity: 0.5; }
.card { width: auto; margin-top: 12px; background: var(--fill); border-color: transparent; }
@media (prefers-reduced-motion: no-preference) { .act { transition: background-color 120ms, color 120ms; } }
@media (forced-colors: active) { .act { border-color: ButtonText; } }
@media (max-width: 600px) { :host { margin-inline: 12px; } .act { flex: 1 1 auto; min-height: 44px; } }
@media print { :host { display: none; } }
`;

/** @returns {Promise<{ host, card, md, pdf, ask, setAbout }|null>} 不是摘要页，或页面上没有投稿记录时是 null */
export async function mountStrip({ lang, onConvert, ask: asker }) {
  const history = document.querySelector('.submission-history');
  if (!history) {
    logger.warn('Submission history section not found, cannot inject buttons');
    return null;
  }
  const t = translations[lang] || translations.en;
  const mode = await storage.getConversionMode().catch(() => 'fast');
  const provider = await storage.getPdfProvider((id) => Object.hasOwn(PDF_PROVIDER_LABELS, id)).catch(() => undefined);
  const parses = mode === 'always'; // 设置里选了总是解析 PDF：按钮上就说清楚会发给谁

  const about = h('p', { class: 'about', role: 'status' });
  const setAbout = (text) => setText(about, text);
  const md = h('button', { class: 'act main', id: 'markdown', onclick: () => onConvert('markdown') }, icon('save', 17), parses ? t.content_btn_parse.replace('{provider}', providerLabel(provider)) : t.content_btn_markdown);
  const pdf = h('button', { class: 'act', id: 'pdf', title: t.content_btn_pdf_label, text: t.content_btn_pdf, onclick: () => onConvert('pdf') });
  const bibtex = h('button', { class: 'act', id: 'bibtex', text: t.content_btn_bibtex, onclick: () => copyBibtex(bibtex, t) });
  const ask = asker.box(lang).root;
  const card = createCard({ lang });

  const host = h('arxiv-md-strip', { id: 'arxiv-md-strip' });
  host.attachShadow({ mode: 'open' }).append(h('style', { text: pageStyles('arxiv') + asker.styles + STYLE }), h('div', { class: 'strip' }, h('div', { class: 'buttons', role: 'group', 'aria-label': 'arXiv to Markdown' }, md, pdf, bibtex), about, ask, card.root, card.live));
  followTheme(host);
  history.after(host);

  const strip = { host, card, md, pdf, ask, setAbout, untouched: true };
  if (!parses) checkHtml(strip, t);
  if (await storage.getAutoConvert()) {
    card.show({
      tone: 'info', title: t.content_auto_prompt_title, text: t.content_auto_prompt_desc, stay: true,
      actions: [{ label: t.content_auto_prompt_confirm, main: true, run: () => { onConvert('markdown'); } }, { label: t.content_auto_prompt_cancel, run: card.hide }],
    });
  }
  return strip;
}

/** 两处都没有 HTML 版：先说一声。能读 PDF 时照样能保存，否则把 PDF 换成主按钮 */
async function checkHtml(strip, t) {
  const arxivId = metadataExtractor._extractIdFromUrl(window.location.href);
  if (!arxivId) return;
  const response = await chrome.runtime.sendMessage({ type: 'CHECK_AR5IV', data: arxivId }).catch(() => null);
  if (!strip.untouched || !response?.success || response.available !== false) return;
  strip.setAbout(response.readable ? t.content_pdf_readable : t.content_ar5iv_unavailable);
  if (response.readable) return;
  strip.ask.hidden = true; // 没有正文可以带去问
  strip.md.classList.remove('main');
  strip.pdf.classList.add('main');
}

async function copyBibtex(button, t) {
  const metadata = metadataExtractor.extractFromAbsPage(document);
  const fallback = buildArxivBibtex(metadata);
  button.disabled = true;
  try {
    let official = '';
    if (metadata.arxivId) {
      const id = metadata.arxivId.replace(/v\d+$/i, '');
      const response = await fetchWithTimeout(`https://arxiv.org/bibtex/${encodeURIComponent(id)}`, {}, { responseMs: 8000 }).catch(() => null);
      if (response?.ok) official = await response.text().catch(() => '');
    }
    await copyText(chooseBibtex(official, fallback)).catch(() => copyText(fallback));
    setText(button, t.content_bibtex_copied);
  } catch (error) {
    logger.error('BibTeX copy failed:', error);
    setText(button, t.content_bibtex_failed);
  }
  button.disabled = false;
  setTimeout(() => setText(button, t.content_btn_bibtex), 2500);
}
