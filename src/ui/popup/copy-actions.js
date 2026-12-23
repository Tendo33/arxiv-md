// 弹窗复制与外部交接动作：复制 Markdown、复制 BibTeX、交接 Obsidian URI
import logger from '@utils/logger';
import { writeClipboard } from '@utils/clipboard';
import { estimateMarkdownStats, formatTokenCount } from '@core/export-options';
import { buildArxivBibtex, chooseBibtex } from '@core/bibtex';
import { buildObsidianNewUri } from '@utils/obsidian-uri';
import { saveText } from '@utils/save-panel';

async function openExternalUri(tabId, uri, doc = globalThis.document) {
  try {
    await chrome.tabs.update(tabId, { url: uri });
    return;
  } catch (tabErr) {
    // Firefox WebExtensions rejects custom protocol schemes (e.g. obsidian://) in tabs.update
    if (doc && typeof doc.createElement === 'function' && doc.body) {
      const a = doc.createElement('a');
      a.href = uri;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      doc.body.appendChild(a);
      try {
        a.click();
        return;
      } finally {
        a.remove();
      }
    }
    throw tabErr;
  }
}

export function createPopupCopyActions({
  $,
  t,
  getState,
  setBusyFlag,
  setStartedAt,
  setFailure,
  hideAlerts,
  renderContext,
  showOk,
  showErr,
  showFailure,
}) {
  /** 正文已经拿到，只差写剪贴板；被浏览器拒绝时「重试」只重写剪贴板，不重新转换 */
  async function writeCopied(res) {
    const tr = t();
    try {
      const ok = await writeClipboard(res.markdown, globalThis.document);
      if (!ok) throw new Error('Clipboard write rejected');
      const tokenStr = formatTokenCount(estimateMarkdownStats(res.markdown).estimatedTokens);
      showOk(res.incomplete ? `${tr.popup_copied_incomplete} · ${tokenStr}` : tokenStr, tr.popup_copied);
    } catch (error) {
      logger.warn('clipboard write failed:', error);
      const { startedAt } = getState();
      setFailure({ code: 'clipboard', route: 'copy', ms: Date.now() - startedAt });
      showErr(tr.popup_copy_failed, tr.popup_copy_failed_hint, () => writeCopied(res));
    }
    renderContext();
  }

  /** 复制 Markdown：只取 HTML 版正文，不落盘；与 zhihu-md / journal-md 弹窗里的「复制 Markdown」对齐 */
  async function runCopy() {
    const { busy, ctx, tabId } = getState();
    if (busy || !ctx.supported || tabId == null) return;
    setBusyFlag(true);
    setStartedAt(Date.now());
    hideAlerts();
    const tr = t();
    const btn = $('copyBtn');
    const label = btn.querySelector('.label');
    const spinner = btn.querySelector('.spinner');
    const icon = btn.querySelector('.btn-icon');
    const restore = () => {
      setBusyFlag(false);
      btn.removeAttribute('aria-busy');
      spinner.classList.add('hidden');
      icon?.classList.remove('hidden');
      label.textContent = tr.popup_btn_copy || 'Copy Markdown';
      renderContext();
    };
    btn.setAttribute('aria-busy', 'true');
    spinner.classList.remove('hidden');
    icon?.classList.add('hidden');
    label.textContent = tr.popup_copying || 'Copying…';
    renderContext();
    let res;
    try {
      res = await chrome.tabs.sendMessage(tabId, { type: 'TRIGGER_CONVERSION', mode: 'copy', reply: true });
    } catch (error) {
      logger.warn('copy conversion failed:', error);
      res = { ok: false, error: tr.popup_err_unreachable, unreachable: true };
    }
    restore();
    if (res && res.ok && typeof res.markdown === 'string' && res.markdown) {
      await writeCopied(res);
      return;
    }
    // 复制失败时标题要说「复制失败」，而不是通用的「导出失败」
    showFailure(res?.errorCode || res?.unreachable ? res : null, runCopy, tr.popup_copy_failed, { route: 'copy' });
    renderContext();
  }

  async function runCopyBibtex() {
    const { ctx } = getState();
    if (!ctx.supported || !ctx.arxivId) return;
    const btn = $('quickBibtex');
    const label = $('quickBibtexLabel');
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    const tr = t();
    const fallback = buildArxivBibtex({ arxivId: ctx.arxivId, title: ctx.title });
    let official = '';
    try {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
      try {
        const resp = await fetch(`https://arxiv.org/bibtex/${encodeURIComponent(ctx.arxivId)}`, {
          ...(controller ? { signal: controller.signal } : {}),
          credentials: 'omit',
        });
        if (resp && resp.ok) official = await resp.text();
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch { /* fall back to locally generated BibTeX */ }
    const bib = chooseBibtex(official, fallback);
    try {
      const ok = await writeClipboard(bib, globalThis.document);
      if (!ok) throw new Error('BibTeX clipboard write rejected');
      btn.classList.add('is-done');
      if (label) label.textContent = tr.popup_quick_bibtex_copied || 'Copied';
      const resetTimer = setTimeout(() => {
        btn.classList.remove('is-done');
        if (label) label.textContent = t().popup_quick_bibtex || 'BibTeX';
      }, 1600);
      if (resetTimer && typeof resetTimer.unref === 'function') resetTimer.unref();
    } catch (error) {
      logger.warn('BibTeX clipboard write failed:', error);
      showErr(tr.popup_copy_failed, tr.popup_copy_failed_hint, runCopyBibtex);
    } finally {
      btn.disabled = false;
    }
  }

  /** 存入 Obsidian（无守护进程）：转换 → 写剪贴板 → obsidian://new?clipboard，由 Obsidian 建笔记 */
  async function runObsidianSave() {
    const { busy, ctx, tabId, obsidianTarget, currentLang } = getState();
    if (busy || !ctx.supported || tabId == null) return;
    setBusyFlag(true);
    setStartedAt(Date.now());
    hideAlerts();
    const tr = t();
    const btn = $('vaultBtn');
    const spinner = btn?.querySelector('.spinner');
    const icon = btn?.querySelector('.btn-icon');
    btn?.setAttribute('aria-busy', 'true');
    spinner?.classList.remove('hidden');
    icon?.classList.add('hidden');
    renderContext();
    let res;
    try {
      res = await chrome.tabs.sendMessage(tabId, { type: 'TRIGGER_CONVERSION', mode: 'copy', reply: true });
    } catch (error) {
      logger.warn('Obsidian conversion failed:', error);
      res = { ok: false, error: tr.popup_err_unreachable, unreachable: true };
    }
    let sent = null;
    if (res && res.ok && typeof res.markdown === 'string' && res.markdown) {
      const built = buildObsidianNewUri({ ...obsidianTarget, filename: res.filename || ctx.title || ctx.arxivId });
      if (built) {
        try {
          const copied = await writeClipboard(res.markdown, globalThis.document);
          if (!copied) throw new Error('Clipboard write rejected');
          // 外部协议在当前标签页打开：浏览器只弹「打开 Obsidian？」，不会离开 arXiv 页面
          await openExternalUri(tabId, built.uri, globalThis.document);
          sent = built;
        } catch (error) {
          logger.warn('Obsidian handoff failed:', error);
        }
      }
    }
    setBusyFlag(false);
    btn?.removeAttribute('aria-busy');
    spinner?.classList.add('hidden');
    icon?.classList.remove('hidden');
    if (sent) {
      // 浏览器不告诉扩展 Obsidian 有没有接住链接，所以说「已复制并请求打开」，并给出手动粘贴的退路
      const notePath = `${obsidianTarget.vault}/${sent.path}.md`;
      showOk(res.incomplete ? `${tr.popup_copied_incomplete} · ${notePath}` : notePath, saveText(currentLang)('obsidianSent'));
      $('alertOk').title = saveText(currentLang)('obsidianSentHint');
    } else {
      showFailure(res && !res.ok ? res : { errorCode: 'obsidian' }, runObsidianSave, tr.content_error_generic, { route: 'obsidian' });
    }
    renderContext();
  }

  return { runCopy, runCopyBibtex, runObsidianSave };
}
