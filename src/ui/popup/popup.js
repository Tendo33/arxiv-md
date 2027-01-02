// 弹窗：arXiv 这边的事——认页面、向页面要正文、PDF 解析。界面和保存流程在共用的 popup-app.js
import logger from '@utils/logger';
import storage from '@utils/storage';
import { CANCEL_EXPORT, askToRead, isCanceled } from '@utils/cancel';
import { writeClipboard } from '@utils/clipboard';
import { startPopup } from '@utils/popup-app';
import { remedies } from '@utils/remedy';
import { saveText } from '@utils/save-panel';
import { translations } from '@config/locales';
import { providerLabel } from '@config/pdf-providers';
import { buildArxivBibtex, chooseBibtex } from '@core/bibtex';
import { applyThemePreference, estimateMarkdownStats } from '@core/export-options';
import { paperListUrl } from '@core/paper-list';
import { sizeText, watchPaperLoad } from '@core/paper-loads';
import { pdfAddress } from '@core/pdf-address';
import { bareNote, fixFor, isTransient, lackingText, pdfFailText, pdfParseText, withdrawnNotes } from '@core/pdf-text';
import { isCanceledDownload, isNoMarkdown, statusCardErrorText } from '@core/status-error';
import { h, sentence } from '@utils/ui-dom';
import { pageContext } from './page-context';
import { createTaskList } from './task-list';

const BIBTEX_TIMEOUT_MS = 4000;
const FACTS_TIMEOUT_MS = 300;

const REASON_SHOWN = 64;
/** 摘要页上写没写已撤回：只看页面，不联网。页面正忙没有回应时不等它，弹窗照常打开 */
const pageFacts = (tabId) => Promise.race([
  chrome.tabs.sendMessage(tabId, { type: 'PAGE_FACTS' }).catch(() => null),
  new Promise((resolve) => { setTimeout(resolve, FACTS_TIMEOUT_MS, null); }),
]);

/** 弹窗里只放得下一两行，全文在笔记里 */
const clipped = (text) => (text.length > REASON_SHOWN ? `${text.slice(0, REASON_SHOWN).replace(/\s+\S*$/, '')}…` : text);

async function main() {
  const [lang, { themePreference }] = await Promise.all([storage.getLanguage(), chrome.storage.sync.get({ themePreference: 'auto' })]);
  const tr = translations[lang];
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  applyThemePreference(themePreference);
  const s = saveText(lang);
  let provider = await storage.getActivePdfProvider().catch((error) => { logger.warn('provider lookup failed:', error); return { id: 'paddleocr', hasKey: false }; });

  /** 让论文页里的脚本干活并等它的结果；弹窗中途关掉不影响保存 */
  async function ask(app, message, signal) {
    try {
      return await askToRead((x) => chrome.tabs.sendMessage(app.tab.id, x), { type: 'TRIGGER_CONVERSION', reply: true, ...message }, signal);
    } catch (error) {
      if (isCanceled(error)) throw error;
      logger.warn('TRIGGER_CONVERSION failed:', error);
      return { ok: false, errorCode: 'unreachable' };
    }
  }

  const named = (text) => text.replace('{provider}', providerLabel(provider.id));
  const saved = (res, app) => ({
    ok: true,
    filename: res.filename || res.message,
    downloadId: res.downloadId,
    title: res.fromPdf ? tr.pdf_text_saved : undefined,
    tone: res.imagesFailed || res.incomplete ? 'warn' : 'good',
    lost: Boolean(res.imagesFailed), // 少了几节是 HTML 版本身没有，再取也一样
    notes: [...withdrawnNotes(res, tr, app.page?.withdrawn), ...lackingText(res, tr), res.imagesFailed && s('imagesFailed', { failed: res.imagesFailed })].filter(Boolean),
    actions: res.fromPdf ? [{ id: 'parse-instead', label: named(tr.pdf_text_parse), run: () => parsePdf(app) }] : res.incomplete ? [{ id: 'open-pdf', label: tr.open_pdf, href: pdfAddress(app.tab.url) }] : [],
  });

  /** @param {string} [said] 说给用户听的话；页面回的 error 已经是写好的文案，后台记下的要先换成文案 */
  function failed(res, app, said = res?.error || statusCardErrorText(res || {}, tr), again) {
    const code = res?.errorCode;
    if (code === 'unreachable') return { ok: false, code, title: tr.popup_unreachable, hint: tr.popup_unreachable_hint, retry: false, refresh: true };
    if (res?.pdfError) { // 没有 HTML 版，PDF 也没读出来
      const why = { ok: false, code, tone: 'warn', diagnose: true, title: tr.pdf_failed, hint: pdfFailText(res.pdfError, tr) };
      const { steps, actions: [hand] } = app.asking && again ? remedies({ what: 'pdf', urls: [pdfAddress(app.tab.url)] }, { lang, text: '', site: app.asking.site, open: (files) => again({ files, title: res.title }) }) : { actions: [] };
      const retry = isTransient(res.pdfError) && again && { label: s('retry'), run: () => again() };
      if (hand) return { ...why, steps, replace: retry || hand, actions: retry ? [{ ...hand, id: 'pdf-hand', main: false }] : [] }; // 断线时打开 PDF 也没用，先重试
      return { ...why, hint: pdfParseText(res.pdfError, tr), ...(isTransient(res.pdfError) ? {} : { replace: { label: named(tr.popup_btn_mineru), run: () => parsePdf(app) } }), actions: [{ id: 'pdf-instead', label: tr.popup_btn_pdf, run: () => savePdf(app) }] };
    }
    if (isNoMarkdown(res)) {
      // 没有 HTML 版：这篇论文没有 Markdown 可存，主按钮换成从 PDF 里取
      return {
        ok: false, code, tone: 'info', diagnose: true, title: tr.content_progress_no_markdown, hint: statusCardErrorText(res, tr),
        replace: { label: named(tr.popup_btn_mineru), run: () => parsePdf(app) },
        actions: [{ id: 'pdf-instead', label: tr.popup_btn_pdf, run: () => savePdf(app) }],
      };
    }
    if (code === 'duplicate') return { ok: false, code, tone: 'info', retry: false, title: said, hint: tr.popup_duplicate_hint };
    if (code === 'download_canceled' || isCanceledDownload(res)) return { ok: false, code: 'download_canceled', tone: 'info' }; // 自己取消的，不算失败
    const shared = code && s(`err_${code}`, { name: res.folder });
    return shared ? { ok: false, code, folder: res.folder } : { ok: false, code, title: sentence(said).title, hint: sentence(said).hint || undefined };
  }
  const jobFailed = (error, app) => failed(error, app, statusCardErrorText(error, tr));
  const outcome = (res, app) => (res?.ok ? saved(res, app) : failed(res, app));

  async function parsePdf(app) {
    provider = await storage.getActivePdfProvider().catch(() => provider);
    const name = providerLabel(provider.id);
    if (!provider.hasKey) {
      const [title, hint] = provider.keyMissingHere ? [tr.popup_key_here_title, tr.popup_key_here_hint] : [tr.popup_err_token_title, tr.popup_err_token_hint];
      app.fail({ code: 'need_key', tone: 'info', retry: false, title: title.replace('{provider}', name), hint, replace: { label: tr.popup_add_key, run: () => app.openPage('settings.html#pdf'), beside: true } });
      return;
    }
    await app.run(async () => {
      const res = await ask(app, { mode: 'mineru' });
      return res?.ok ? { ok: true, tone: 'info', title: tr.content_progress_submitted, filename: tr.popup_saved_bg.replace('{provider}', name) } : failed(res, app);
    }, { route: 'mineru', stays: true, again: () => parsePdf(app) });
  }

  const savePdf = (app) => app.run(async () => outcome(await ask(app, { mode: 'pdf' }), app), { label: tr.content_progress_downloading, route: 'pdf', stays: true, again: () => savePdf(app) });

  const pagesText = ({ done, total }) => tr.pdf_page.replace('{done}', done).replace('{total}', total);

  /** 官方 BibTeX 取不到就用页面上的信息拼一份 */
  async function copyBibtex(app, button) {
    const { arxivId, title } = app.page;
    let official = '';
    try {
      const res = await fetch(`https://arxiv.org/bibtex/${encodeURIComponent(arxivId)}`, { credentials: 'omit', signal: AbortSignal.timeout(BIBTEX_TIMEOUT_MS) });
      if (res.ok) official = await res.text();
    } catch { /* 用本地拼的 */ }
    const done = await writeClipboard(chooseBibtex(official, buildArxivBibtex({ arxivId, title })), document);
    button.textContent = done ? tr.popup_quick_bibtex_copied : tr.popup_copy_failed;
    setTimeout(() => { button.textContent = tr.popup_quick_bibtex; }, 2500);
  }

  await startPopup({
    app: 'arxiv-md',
    name: 'arXiv to Markdown',
    icon: 'assets/icon-48.png',
    lang,
    command: 'convert-current-paper',
    pages: { settings: 'settings.html', save: 'settings.html#save', mcp: 'settings.html#advanced', preview: 'preview.html' },
    mcpMessage: { type: 'mcpGetStatus' },
    obsidian: () => storage.getObsidianTarget(),
    words: (markdown) => estimateMarkdownStats(markdown).words,
    images: {
      get: async () => (await chrome.storage.sync.get({ saveImages: null })).saveImages,
      set: (on) => chrome.storage.sync.set({ saveImages: on }),
    },
    toggles: [{
      id: 'obsidian', label: s('properties'), brief: s('propertiesBrief'), title: s('propertiesTitle'),
      get: async () => (await storage.getFrontMatterStyle()) === 'obsidian',
      set: (on) => chrome.storage.sync.set({ frontMatterStyle: on ? 'obsidian' : 'standard' }),
    }],
    askKind: () => 'paper',
    sibling(tab) {
      const { supported, arxivId, title } = pageContext(tab);
      return supported ? { key: arxivId.replace(/v\d+$/, ''), title } : null; // 摘要页、HTML、PDF 和各个版本算同一篇
    },
    async detect(tab, { openPage }) {
      const ctx = pageContext(tab);
      if (ctx.supported) {
        if (ctx.loading) return { kind: 'none', type: ctx.kind, title: tr.popup_dis_loading, wait: true };
        if (ctx.missing) return { kind: 'none', type: ctx.kind, title: tr.popup_missing_title, text: tr.popup_missing_desc.replace('{id}', ctx.arxivId), actions: [{ id: 'search', label: tr.popup_missing_search, href: 'https://arxiv.org/search/' }] };
        // 摘要页打开时已经下好了；PDF 页、阅读页在打开弹窗时先开始，不等点按钮
        if (ctx.kind !== 'abs') chrome.runtime.sendMessage({ type: 'CHECK_AR5IV', data: ctx.arxivId }).catch(() => {});
        const { withdrawn } = (ctx.kind === 'abs' && await pageFacts(tab.id)) || {};
        const notice = withdrawn && { tone: 'warn', title: tr.withdrawn_title, text: [tr.withdrawn_text, withdrawn.reason && tr.withdrawn_reason.replace('{reason}', () => clipped(withdrawn.reason))].filter(Boolean).join(lang === 'zh' ? '' : ' ') };
        return { ...ctx, withdrawn: Boolean(withdrawn), notice, kind: 'note', type: ctx.kind, facts: [[{ code: `arXiv:${ctx.arxivId}` }, tr[`popup_badge_${ctx.kind}`]]] };
      }
      const list = paperListUrl(tab?.url);
      // 列表页和搜索页上没有「当前论文」，换成从这一页里挑
      if (list) return { kind: 'none', title: tr.popup_list_title, text: tr.popup_list_desc, actions: [{ id: 'pick', label: tr.popup_list_pick, run: () => openPage(`batch.html?from=${encodeURIComponent(list)}`) }] };
      return { kind: 'none', title: tr.popup_unsupported_title, text: tr.popup_unsupported_desc, actions: [{ id: 'batch-paste', label: tr.popup_batch_paste, run: () => openPage('batch.html') }] };
    },
    /** 论文由后台下载，谁先要的都一样：打开弹窗、点按钮、关掉再开，看到的是同一个进度 */
    steps: (app, tell) => watchPaperLoad(app.page.arxivId, (load) => {
      if (!load) { tell(null); return; }
      if (load.unit === 'page') {
        const pages = pagesText(load);
        tell({ label: pages, short: pages, copying: pages, say: tr.pdf_page_say, value: load.done / load.total });
        return;
      }
      const label = load.done ? tr.paper_loading.replace('{size}', sizeText(load)) : tr.paper_waiting;
      tell({ idle: true, label, early: load.done ? tr.paper_early.replace('{size}', sizeText(load)) : label, short: load.done ? tr.paper_loading_short.replace('{size}', sizeText(load).replace(' / ', '/')) : label, copying: load.done ? tr.paper_copying.replace('{size}', sizeText(load).replace(' / ', '/')) : label, say: tr.paper_loading_say, value: load.total ? load.done / load.total : null, rest: load.unit === 'pdf' }); // 下完 PDF 还要一页页读
    }),
    save: async (target, _options, app) => outcome(await ask(app, { mode: 'markdown', target }), app),
    async read(app, { files, title } = {}, again) {
      if (files?.length && title) return { ok: true, markdown: bareNote({ title, url: app.tab.url }), filename: '', notes: [] }; // PDF 由用户拖进去
      // 别的标签页的论文读 PDF 时，说读到第几页；网页版很快，不用说
      const stopWatching = app.tell ? watchPaperLoad(pageContext(app.tab).arxivId, (load) => app.tell(load?.unit === 'page' ? { short: pagesText(load) } : null)) : () => {};
      const res = await ask(app, { mode: 'copy' }, app.signal).finally(stopWatching);
      if (app.other && res?.pdfError) { // 几篇一起问，这一篇读不出来：留下题目，把 PDF 交给 AI
        const address = pdfAddress(app.tab.url);
        return { ok: true, markdown: bareNote({ title: res.title || app.page.title, url: app.tab.url }), filename: '', tone: 'warn', notes: [`${tr.pdf_failed}${lang === 'zh' ? '。' : '. '}${pdfFailText(res.pdfError, tr)}`], fix: { again: isTransient(res.pdfError), what: 'pdf', urls: [address] } };
      }
      if (!res?.ok || !res.markdown) return failed(res, app, undefined, app.other ? undefined : again);
      return { ok: true, markdown: res.markdown, filename: res.filename || app.page.title, notes: [...withdrawnNotes(res, tr, !app.other && app.page?.withdrawn), ...lackingText(res, tr)], ...(lackingText(res, tr).length ? {} : { tone: 'info' }), fix: fixFor(res, pdfAddress(app.tab.url), tr, Boolean(app.asking)) };
    },
    /** 论文页还没把这一篇交给后台时，由它自己停 */
    cancel: (app) => chrome.tabs.sendMessage(app.tab.id, { type: CANCEL_EXPORT }),
    fromJob: (job, app) => (job.state === 'done' ? saved(job.result || {}, app)
      : { ...jobFailed({ errorCode: job.error.code, folder: job.error.folder, downloadFailure: job.error.downloadFailure, pdfError: job.error.pdfError, error: job.error.message }, app), ...(job.action === 'pdf' ? { retry: () => savePdf(app) } : {}) }),
    quiet: (app) => [
      { id: 'bibtex', brief: 'BibTeX', label: tr.popup_quick_bibtex, title: tr.popup_quick_bibtex_title, always: true, run: (button) => copyBibtex(app, button) },
      { id: 'pdf', brief: 'PDF', label: tr.popup_btn_pdf, run: () => savePdf(app) },
      { id: 'parse', brief: 'PDF', label: named(tr.popup_parse_small), title: named(tr.popup_parse_title), when: named(provider.hasKey ? tr.popup_parse_when : tr.popup_parse_when_key), run: () => parsePdf(app) },
    ],
    tasks: (app) => createTaskList({ lang, onResize: () => app.show() }),
    foot: ({ openPage }) => [h('button', { id: 'batch', class: 'link', text: tr.batch_open, onclick: () => openPage('batch.html') })],
  });
}

main();
