// Settings v3 页面逻辑

import { NW_ZH, setNwText, nwNodes } from './nw-segments';
import { svg, setChildren } from '@utils/dom';
import storage from '@utils/storage';
import { STORAGE_KEYS } from '@config/constants';
import logger from '@utils/logger';
import { translations } from '@config/locales';
import { bindInstantSave } from './instant-save';
import { createDefaultRegistry } from '@pdf-core/providers/index';
import { createPdfProviderSection } from './pdf-provider';
import { renderCopyrightYear } from './copyright';
import { createSaveStatus } from './save-status';
import { showConfirm } from '../popup/confirm-dialog';
import { showTokenStatus, clearTokenStatus, hasTestedResult } from './token-status';
import {
  DEFAULT_FILENAME_TEMPLATE,
  applyThemePreference,
  buildFrontMatter,
  normalizeFilenameTemplate,
  normalizeFrontMatterStyle,
  renderFilename,
} from '@core/export-options';
import {
  MCP_STORAGE_DEFAULTS,
  buildUnifiedMcpClientConfig,
  normalizeMcpPort,
  normalizeMcpToken,
  resolveMcpTokenInput,
  normalizeVaultSubdir,
} from '@utils/mcp-protocol';
import { createMcpPanel, mcpStatusText } from '@utils/mcp-panel';
import { createSavePanel } from '@utils/save-panel';
import { createResetCard, createSettingsTabs } from '@utils/settings-page';

const showSaveStatus = createSaveStatus({ doc: document, t: () => translations[currentLang] });

const pdfSection = createPdfProviderSection({
  seg: (key, text) => nwNodes(document, key, text, currentLang),
  doc: document,
  storage,
  registry: createDefaultRegistry(),
  t: () => translations[currentLang],
  toast: (m, type) => showSaveStatus(m, type),
});

let currentLang = 'en';

const savePanel = createSavePanel({
  root: () => document.getElementById('savePanel'),
  lang: () => currentLang,
  example: 'Papers/arXiv',
  load: () => chrome.storage.sync.get(['saveImages', 'obsidianVault', 'obsidianFolder']),
  save: async (patch) => {
    await chrome.storage.sync.set(patch);
    showSaveStatus(translations[currentLang].toast_saved, 'success');
  },
});

document.addEventListener('DOMContentLoaded', init);

async function init() {
  logger.debug('Settings page initialized');
  renderCopyrightYear(document);

  updateLanguage(await storage.getLanguage());
  createSettingsTabs({
    onShow: (tab) => {
      if (tab === 'advanced') mcpPanel.refresh();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncSegmentedIndicators);
      else syncSegmentedIndicators();
    },
  });
  await loadSettings();
  await loadMcpSettings();
  await loadStatistics();

  const manifest = chrome.runtime.getManifest();
  document.getElementById('versionDisplay').textContent = `v${manifest.version}`;
  bindEvents();
  updateLivePreviews();
  updateMcpConfigPreview();
}

function updateLanguage(lang) {
  currentLang = lang;
  const t = translations[lang];

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (t[key]) {
      if (NW_ZH[key]) setNwText(el, key, t[key], lang);
      else el.textContent = t[key];
    }
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (t[key]) el.placeholder = t[key];
  });

  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (t[key]) el.title = t[key];
  });

  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (t[key]) el.setAttribute('aria-label', t[key]);
  });

  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';

  renderMcpStatus(null);
  mcpPanel.rerender();
  savePanel.render().catch((error) => logger.error('Save settings failed to render:', error));
  resetCard.render();
}

function getSelectedFrontMatterStyle() {
  const checked = document.querySelector('input[name="frontMatterStyle"]:checked');
  return normalizeFrontMatterStyle(checked?.value);
}

function updateLivePreviews() {
  const fnEl = document.getElementById('filenamePreview');
  const tplInput = document.getElementById('filenameTemplate');
  if (fnEl && tplInput) {
    fnEl.textContent = renderFilename(tplInput.value.trim() || DEFAULT_FILENAME_TEMPLATE, {
      title: 'Attention Is All You Need',
      id: '1706.03762',
      author: 'Ashish Vaswani',
      date: '2017-06-12',
    }, 'md');
  }

  const fmEl = document.getElementById('frontmatterPreview');
  if (fmEl) {
    const style = getSelectedFrontMatterStyle();
    const customTags = document.getElementById('customTags')?.value || '';
    fmEl.textContent = buildFrontMatter({
      title: 'Attention Is All You Need',
      arxivId: '1706.03762',
      source: 'arxiv-html',
      authors: ['Ashish Vaswani', 'Noam Shazeer'],
      year: '2017',
      url: 'https://arxiv.org/abs/1706.03762',
      categories: ['cs.CL'],
    }, { frontMatterStyle: style, customTags, savedAt: '2026-12-06T00:00:00.000Z' }).trim();
  }
}

function updateMcpConfigPreview() {
  const codeEl = document.getElementById('mcpConfigJson');
  if (!codeEl) return;
  const port = normalizeMcpPort(document.getElementById('mcpPort')?.value).port;
  const { token } = normalizeMcpToken(document.getElementById('mcpToken')?.value);
  codeEl.textContent = buildUnifiedMcpClientConfig({ port, token });
}

function renderMcpStatus(status) {
  const st = status?.state || 'disabled';
  const { title, desc } = mcpStatusText(status, currentLang);
  document.getElementById('mcpStatusBanner').dataset.state = st;
  document.getElementById('sidebarMcpDot').dataset.state = st;
  document.getElementById('mcpStatusTitle').textContent = title;
  document.getElementById('mcpStatusDesc').textContent = desc;
  // 服务已经配好、只差配对时，再复制一份配置只会把密钥弄乱
  const unpaired = status?.errorCode === 'token_mismatch' || status?.errorCode === 'token_missing';
  document.getElementById('mcpConfigCard').classList.toggle('hidden', unpaired);
  document.getElementById('mcpRegenToken').classList.toggle('hidden', unpaired || st === 'connected');
}

const mcpPanel = createMcpPanel({
  root: () => document.getElementById('mcpPairing'),
  lang: () => currentLang,
  send: (type, extra) => Promise.resolve(chrome.runtime?.sendMessage?.({ type, ...extra })),
  onStatus: renderMcpStatus,
  onPaired: () => loadMcpSettings(),
  focusToken: () => { const input = document.getElementById('mcpToken'); input.focus(); input.select(); },
  isVisible: () => !document.hidden && document.getElementById('panel-advanced').classList.contains('is-active'),
});

async function loadMcpSettings() {
  if (!chrome.storage?.local?.get) return;
  try {
    const items = await chrome.storage.local.get({ ...MCP_STORAGE_DEFAULTS });
    const enabledEl = document.getElementById('mcpEnabled');
    const portEl = document.getElementById('mcpPort');
    const tokenEl = document.getElementById('mcpToken');
    const subdirEl = document.getElementById('mcpVaultSubdir');
    if (enabledEl) enabledEl.checked = Boolean(items.mcpEnabled);
    if (portEl) portEl.value = normalizeMcpPort(items.mcpPort).port;
    if (subdirEl) subdirEl.value = normalizeVaultSubdir(items.mcpVaultSubdir).subdir;
    if (tokenEl) tokenEl.value = items.mcpToken || '';
    updateMcpConfigPreview();
    mcpPanel.refresh();
  } catch (error) {
    logger.warn('Failed to load MCP settings:', error);
  }
}

async function saveMcpSettings({ regenToken = false } = {}) {
  if (!chrome.storage?.local?.set) return;
  const t = translations[currentLang];
  const enabled = Boolean(document.getElementById('mcpEnabled')?.checked);
  const portEl = document.getElementById('mcpPort');
  const noteEl = document.getElementById('noteMcpPort');
  const tokenEl = document.getElementById('mcpToken');
  const subdirEl = document.getElementById('mcpVaultSubdir');
  const subdirNoteEl = document.getElementById('noteMcpVaultSubdir');
  const parsed = normalizeMcpPort(portEl?.value);
  if (noteEl) noteEl.textContent = parsed.error ? t.mcp_port_err : '';
  if (portEl) portEl.value = parsed.port;
  const parsedSubdir = normalizeVaultSubdir(subdirEl?.value);
  if (subdirNoteEl) subdirNoteEl.textContent = parsedSubdir.error ? (t.mcp_vault_subdir_err || 'Invalid subfolder') : '';
  if (subdirEl) {
    subdirEl.classList.toggle('is-invalid', Boolean(parsedSubdir.error));
    if (!parsedSubdir.error) subdirEl.value = parsedSubdir.subdir;
  }

  // 可粘贴 `npx to-md-mcp init` 生成的共享 Token；格式不对时保留原 Token 并提示
  const { token, invalid: tokenInvalid } = resolveMcpTokenInput({ raw: tokenEl?.value, regen: regenToken });
  const tokenNoteEl = document.getElementById('noteMcpToken');
  if (tokenNoteEl) tokenNoteEl.textContent = tokenInvalid ? t.mcp_token_err : '';
  if (tokenEl) {
    tokenEl.classList.toggle('is-invalid', tokenInvalid);
    if (!tokenInvalid) tokenEl.value = token;
  }

  updateMcpConfigPreview();
  try {
    await chrome.storage.local.set({
      mcpEnabled: enabled,
      mcpPort: parsed.port,
      ...(tokenInvalid ? {} : { mcpToken: token }),
      ...(parsedSubdir.error ? {} : { mcpVaultSubdir: parsedSubdir.subdir }),
    });
    showSaveStatus(t.toast_saved, 'success');
    setTimeout(mcpPanel.refresh, 250);
  } catch (error) {
    logger.error('Failed to save MCP settings:', error);
    showSaveStatus(`${t.toast_save_failed} ${error.message}`, 'error');
  }
}

async function saveFilenameTemplate() {
  const t = translations[currentLang];
  const input = document.getElementById('filenameTemplate');
  const note = document.getElementById('noteFilenameTemplate');
  if (!input) return;
  const raw = input.value.trim() || DEFAULT_FILENAME_TEMPLATE;
  const res = normalizeFilenameTemplate(raw);
  if (res.error) {
    const errMsg = res.error === 'slash' ? t.export_tpl_err_slash : t.export_tpl_err_long;
    if (note) note.textContent = errMsg;
    input.classList.add('is-invalid');
    showSaveStatus(errMsg, 'error');
    return;
  }
  input.classList.remove('is-invalid');
  if (note) note.textContent = '';
  input.value = res.template;
  updateLivePreviews();
  await storage.setFilenameTemplate(res.template);
  showSaveStatus(t.toast_saved, 'success');
}

async function loadSettings() {
  try {
    const language = await storage.getLanguageChoice();
    document.querySelectorAll('input[name="uiLanguage"]').forEach((radio) => { radio.checked = radio.value === language; });
    const mode = await storage.getConversionMode();
    document.querySelector(
      `input[name="conversionMode"][value="${mode}"]`,
    ).checked = true;

    await pdfSection.init();

    const showNotifications = await storage.getShowNotifications();
    document.getElementById('showNotifications').checked = showNotifications;

    const autoConvert = await storage.getAutoConvert();
    document.getElementById('autoConvert').checked = autoConvert;

    const includeMetadata = await storage.getIncludeMetadata();
    document.getElementById('includeMetadata').checked = includeMetadata;

    document.getElementById('showPdfFab').checked = await storage.getShowPdfFab();

    const exportOpts = typeof storage.getExportOptions === 'function'
      ? await storage.getExportOptions()
      : { filenameTemplate: '', frontMatterStyle: 'standard', customTags: '' };
    const tplEl = document.getElementById('filenameTemplate');
    if (tplEl) tplEl.value = exportOpts.filenameTemplate || DEFAULT_FILENAME_TEMPLATE;
    const fmRadio = document.querySelector(`input[name="frontMatterStyle"][value="${normalizeFrontMatterStyle(exportOpts.frontMatterStyle)}"]`);
    if (fmRadio) fmRadio.checked = true;
    const tagsEl = document.getElementById('customTags');
    if (tagsEl) tagsEl.value = exportOpts.customTags || '';
    const bibEl = document.getElementById('appendBibtex');
    if (bibEl) bibEl.checked = Boolean(exportOpts.appendBibtex);

    if (chrome.storage?.sync?.get) {
      const got = await chrome.storage.sync.get({ themePreference: 'auto' });
      const themePref = applyThemePreference(got?.themePreference);
      const themeRadio = document.querySelector(`input[name="themePreference"][value="${themePref}"]`);
      if (themeRadio) themeRadio.checked = true;
    }

    syncSegmentedIndicators();
    logger.info('Settings loaded');
  } catch (error) {
    logger.error('Failed to load settings:', error);
    showSaveStatus('Failed to load settings', 'error');
  }
}

async function loadStatistics() {
  try {
    const stats = await storage.getStatistics();

    document.getElementById('totalConversions').textContent = stats.totalConversions || 0;
    document.getElementById('ar5ivSuccess').textContent = stats.ar5ivSuccess || 0;
    document.getElementById('mineruSuccess').textContent = stats.mineruSuccess || 0;
    document.getElementById('pdfFallback').textContent = stats.pdfFallback || 0;
  } catch (error) {
    logger.error('Failed to load statistics:', error);
  }
}

function bindEvents() {
  document.querySelectorAll('input[name="uiLanguage"]').forEach((r) => r.addEventListener('change', async () => {
    if (!r.checked) return;
    try {
      await storage.setLanguage(r.value);
      await relabel();
      showSaveStatus(translations[currentLang].toast_saved, 'success');
    } catch (error) {
      showSaveStatus(`${translations[currentLang].toast_save_failed} ${error.message}`, 'error');
    }
  }));
  document.getElementById('openGuide').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') }));

  document.querySelectorAll('input[name="themePreference"]').forEach((r) => r.addEventListener('change', async () => {
    if (!r.checked) return;
    const pref = applyThemePreference(r.value);
    if (chrome.storage?.sync?.set) {
      try {
        await chrome.storage.sync.set({ themePreference: pref });
        showSaveStatus(translations[currentLang].toast_saved, 'success');
      } catch (error) {
        showSaveStatus(`${translations[currentLang].toast_save_failed} ${error.message}`, 'error');
      }
    }
  }));

  pdfSection.bind();

  bindInstantSave(document, storage, {
    onSaved: () => showSaveStatus(translations[currentLang].toast_saved, 'success'),
    onError: (error) => {
      logger.error('Failed to save setting:', error);
      showSaveStatus(`${translations[currentLang].toast_save_failed} ${error.message}`, 'error');
    },
  });

  // Output formatting events
  const tplInput = document.getElementById('filenameTemplate');
  if (tplInput) {
    tplInput.addEventListener('input', updateLivePreviews);
    tplInput.addEventListener('change', () => { saveFilenameTemplate(); });
  }
  document.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!tplInput) return;
      tplInput.value = btn.dataset.tpl || '';
      saveFilenameTemplate();
    });
  });
  document.querySelectorAll('input[name="frontMatterStyle"]').forEach((r) => {
    r.addEventListener('change', async () => {
      if (!r.checked) return;
      updateLivePreviews();
      try {
        await storage.setFrontMatterStyle(r.value);
        showSaveStatus(translations[currentLang].toast_saved, 'success');
      } catch (error) {
        showSaveStatus(`${translations[currentLang].toast_save_failed} ${error.message}`, 'error');
      }
    });
  });
  const tagsInput = document.getElementById('customTags');
  if (tagsInput) {
    tagsInput.addEventListener('input', updateLivePreviews);
    tagsInput.addEventListener('change', async () => {
      updateLivePreviews();
      try {
        await storage.setCustomTags(tagsInput.value);
        showSaveStatus(translations[currentLang].toast_saved, 'success');
      } catch (error) {
        showSaveStatus(`${translations[currentLang].toast_save_failed} ${error.message}`, 'error');
      }
    });
  }

  const bibEl = document.getElementById('appendBibtex');
  if (bibEl) {
    bibEl.addEventListener('change', async () => {
      try {
        await storage.setAppendBibtex(bibEl.checked);
        showSaveStatus(translations[currentLang].toast_saved, 'success');
      } catch (error) {
        showSaveStatus(`${translations[currentLang].toast_save_failed} ${error.message}`, 'error');
      }
    });
  }

  // MCP Bridge events
  document.getElementById('mcpEnabled')?.addEventListener('change', () => saveMcpSettings());
  document.getElementById('mcpPort')?.addEventListener('change', () => saveMcpSettings());
  document.getElementById('mcpVaultSubdir')?.addEventListener('change', () => saveMcpSettings());
  document.getElementById('mcpToken')?.addEventListener('change', () => saveMcpSettings());
  document.getElementById('mcpRegenToken')?.addEventListener('click', () => saveMcpSettings({ regenToken: true }));
  document.getElementById('mcpCopyToken')?.addEventListener('click', async () => {
    const val = document.getElementById('mcpToken')?.value || '';
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      showSaveStatus(translations[currentLang].toast_copied, 'success');
    } catch {
      showSaveStatus(translations[currentLang].popup_copy_failed || 'Could not copy', 'error');
    }
  });
  document.getElementById('mcpCopyConfig')?.addEventListener('click', async () => {
    // 还没有密钥就先生成一把：带占位符的配置粘贴过去也用不了
    if (!document.getElementById('mcpToken')?.value.trim()) saveMcpSettings({ regenToken: true });
    const text = document.getElementById('mcpConfigJson')?.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showSaveStatus(translations[currentLang].toast_copied, 'success');
    } catch {
      showSaveStatus(translations[currentLang].popup_copy_failed || 'Could not copy', 'error');
    }
  });
  document.getElementById('mcpReconnectBtn')?.addEventListener('click', mcpPanel.reconnect);

  document.getElementById('toggleTokenBtn').addEventListener('click', toggleTokenVisibility);
  document.getElementById('resetStatsBtn').addEventListener('click', resetStatistics);
  document.getElementById('providerKey').addEventListener('blur', validateToken);
  document.getElementById('providerKey').addEventListener('input', (e) => {
    const hint = document.getElementById('keyHereHint');
    if (hint && e.target.value.trim()) { hint.hidden = true; hint.textContent = ''; }
    if (hasTestedResult(document)) clearTokenStatus(document);
  });
  initSegmentedIndicators();
}

function syncSegmentedIndicators() {
  document.querySelectorAll('.segmented').forEach((group) => {
    const checked = group.querySelector('input:checked');
    const label = checked?.closest('label');
    if (!label || !label.offsetWidth) return;
    group.style.setProperty('--seg-x', `${label.offsetLeft}px`);
    group.style.setProperty('--seg-w', `${label.offsetWidth}px`);
    group.classList.add('has-indicator');
  });
}

function initSegmentedIndicators() {
  const groups = document.querySelectorAll('.segmented');
  if (!groups.length) return;
  groups.forEach((group) => {
    group.addEventListener('change', syncSegmentedIndicators);
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(syncSegmentedIndicators).observe(group);
    }
  });
  syncSegmentedIndicators();
  document.fonts?.ready?.then(syncSegmentedIndicators).catch?.(() => {});
  window.addEventListener('resize', syncSegmentedIndicators);
  setTimeout(syncSegmentedIndicators, 0);
}

/** 按存着的语言选择重画页面文字 */
async function relabel() {
  updateLanguage(await storage.getLanguage());
  await pdfSection.render();
  syncSegmentedIndicators();
}

const resetCard = createResetCard({
  root: () => document.getElementById('resetCard'),
  lang: () => currentLang,
  reset: async () => {
    // 删掉存着的值，各项就回到默认；保存去处、Key、配对密钥和记录不在这个名单里
    await chrome.storage.sync.remove([
      ...['CONVERSION_MODE', 'LANGUAGE', 'AUTO_CONVERT', 'SHOW_NOTIFICATIONS', 'INCLUDE_METADATA', 'SHOW_PDF_FAB', 'FILENAME_TEMPLATE', 'FRONT_MATTER_STYLE', 'CUSTOM_TAGS', 'APPEND_BIBTEX'].map((key) => STORAGE_KEYS[key]),
      'themePreference',
    ]);
    await relabel();
    await loadSettings();
    updateLivePreviews();
  },
  onDone: (text) => showSaveStatus(text, 'success'),
});

const EYE_ATTRS = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'aria-hidden': 'true' };
const EYE_OFF = ['svg', EYE_ATTRS, [
  ['path', { d: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24' }],
  ['line', { x1: 1, y1: 1, x2: 23, y2: 23 }],
]];
const EYE = ['svg', EYE_ATTRS, [
  ['path', { d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }],
  ['circle', { cx: 12, cy: 12, r: 3 }],
]];

function toggleTokenVisibility() {
  const input = document.getElementById('providerKey');
  const btn = document.getElementById('toggleTokenBtn');
  btn.setAttribute('aria-pressed', input.type === 'password' ? 'true' : 'false');

  if (input.type === 'password') {
    input.type = 'text';
    setChildren(btn, svg(document, EYE_OFF));
  } else {
    input.type = 'password';
    setChildren(btn, svg(document, EYE));
  }
}

function validateToken() {
  if (hasTestedResult(document)) return;

  const token = document.getElementById('providerKey').value.trim();
  if (!token) {
    clearTokenStatus(document);
    return;
  }

  const t = translations[currentLang];
  if (token.length < 10) showTokenStatus(document, 'error', t.token_invalid);
  else showTokenStatus(document, 'success', t.token_valid);
}

async function resetStatistics() {
  const t = translations[currentLang];
  if (!(await showConfirm(t.confirm_stats_reset, { okLabel: t.stats_reset }))) return;

  try {
    await storage.set('statistics', {
      totalConversions: 0,
      ar5ivSuccess: 0,
      mineruSuccess: 0,
      pdfFallback: 0,
      lastConversionTime: null,
    });

    await loadStatistics();
    showSaveStatus(t.toast_stats_reset, 'success');
  } catch (error) {
    logger.error('Failed to reset statistics:', error);
    showSaveStatus('Failed to reset: ' + error.message, 'error');
  }
}
