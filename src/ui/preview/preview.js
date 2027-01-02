// 先看再存：弹窗里点「先看内容，挑章节」打开；正文向原来的论文页要，和「复制 Markdown」是同一份
import { translations } from '@config/locales';
import { applyThemePreference, estimateMarkdownStats } from '@core/export-options';
import { isNoMarkdown, statusCardErrorText } from '@core/status-error';
import { createNoteRenderer } from '@utils/note-render';
import { previewSource, renderPreview } from '@utils/preview-page';
import { saveTarget, saveText } from '@utils/save-panel';
import { pdfAddress } from '@core/pdf-address';
import { fixFor, lackingText } from '@core/pdf-text';
import storage from '@utils/storage';
import { drawingRenderer } from './drawings';

async function main() {
  const [{ themePreference }, lang] = await Promise.all([chrome.storage.sync.get({ themePreference: 'auto' }), storage.getLanguage()]);
  const tr = translations[lang];
  applyThemePreference(themePreference);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  let filename = '';
  await renderPreview({
    root: document.getElementById('preview'),
    lang,
    icon: 'assets/icon-128.png',
    kind: 'paper',
    render: drawingRenderer(createNoteRenderer(), (data) => chrome.runtime.sendMessage({ type: 'PAPER_DRAWINGS', data })),
    countWords: (text) => estimateMarkdownStats(text).words,
    async load() {
      const { id, query } = await previewSource();
      const res = await chrome.tabs.sendMessage(id, { type: 'TRIGGER_CONVERSION', mode: 'copy', reply: true }).catch(() => ({ ok: false, error: tr.popup_err_unreachable }));
      if (!res?.ok || !res.markdown) throw new Error(isNoMarkdown(res) && !res.pdfError ? tr.content_progress_no_markdown : statusCardErrorText(res || {}, tr) || res?.error);
      filename = res.filename;
      return { markdown: res.markdown, filename, warning: lackingText(res, tr).join(' '), fix: fixFor(res, pdfAddress(query.get('url')), tr) };
    },
    async target() {
      const [res, { vault, folder }] = await Promise.all([chrome.runtime.sendMessage({ type: 'mcpGetStatus' }).catch(() => null), storage.getObsidianTarget()]);
      return { ...await saveTarget({ mcpStatus: res?.status, obsidianVault: vault }), vault, folder };
    },
    async save(pick, kind, markdown) {
      const res = await chrome.runtime.sendMessage({ type: 'SAVE_NOTE', data: { markdown: pick(markdown), filename, title: /^# (.+)$/m.exec(markdown)?.[1], target: kind } });
      if (!res?.success) throw Object.assign(new Error(res?.error), { code: res?.errorCode, folder: res?.folder });
      return { path: res.path, note: res.imagesFailed ? saveText(lang)('imagesFailed', { failed: res.imagesFailed }) : '' };
    },
  });
}

main();
