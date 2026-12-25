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
import { createMcpSettingsController } from '@utils/mcp-panel';
import { createSavePanel } from '@utils/save-panel';
import { createResetCard, createSettingsTabs, initSegmentedIndicators, saveFieldsOnLeave } from '@utils/settings-page';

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
let syncSegmentedIndicators = () => {};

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

  // 先绑标签再读设置：页面一出来就能点，不用等存储
  createSettingsTabs({
    onShow: (tab) => {
      if (tab === 'advanced') mcpPanel.refresh();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => syncSegmentedIndicators());
      else syncSegmentedIndicators();
    },
  });
  updateLanguage(await storage.getLanguage());
  syncSegmentedIndicators = initSegmentedIndicators(document);
  // 文字和设置项这时才画好：按地址里的 # 再定位一次（点过标签的话，# 已经是那个标签）
  if (window.location?.hash) window.dispatchEvent(new Event('hashchange'));
  await loadSettings();
  await mcpPanel.load();
  await loadStatistics();

  const manifest = chrome.runtime.getManifest();
  document.getElementById('versionDisplay').textContent = `v${manifest.version}`;
  bindEvents();
  updateLivePreviews();
  mcpPanel.updateConfigPreview();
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

  mcpPanel.renderStatus(null);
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

const mcpPanel = createMcpSettingsController({
  doc: document,
  ids: {
    portNote: 'noteMcpPort',
    tokenNote: 'noteMcpToken',
    subdirNote: 'noteMcpVaultSubdir',
    configJson: 'mcpConfigJson',
    statusBanner: 'mcpStatusBanner',
    sidebarDot: 'sidebarMcpDot',
    statusTitle: 'mcpStatusTitle',
    statusDesc: 'mcpStatusDesc',
    configCard: 'mcpConfigCard',
    regenToken: 'mcpRegenToken',
    copyToken: 'mcpCopyToken',
    copyConfig: 'mcpCopyConfig',
    reconnectBtn: 'mcpReconnectBtn',
    pairing: 'mcpPairing',
  },
  lang: () => currentLang,
  send: (type, extra) => Promise.resolve(chrome.runtime?.sendMessage?.({ type, ...extra })),
  messages: () => {
    const t = translations[currentLang];
    return {
      portErr: t.mcp_port_err,
      subdirErr: t.mcp_vault_subdir_err || 'Invalid subfolder',
      tokenErr: t.mcp_token_err,
    };
  },
  onSaved: () => showSaveStatus(translations[currentLang].toast_saved, 'success'),
  onSaveFailed: (error) => {
    logger.error('Failed to save MCP settings:', error);
    showSaveStatus(`${translations[currentLang].toast_save_failed} ${error.message}`, 'error');
  },
  onCopied: () => showSaveStatus(translations[currentLang].toast_copied, 'success'),
  onCopyFailed: () => showSaveStatus(translations[currentLang].popup_copy_failed || 'Could not copy', 'error'),
  onLoadError: (error) => logger.warn('Failed to load MCP settings:', error),
});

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

  mcpPanel.bind();
  saveFieldsOnLeave();

  document.getElementById('toggleTokenBtn').addEventListener('click', toggleTokenVisibility);
  document.getElementById('resetStatsBtn').addEventListener('click', resetStatistics);
  document.getElementById('providerKey').addEventListener('blur', validateToken);
  document.getElementById('providerKey').addEventListener('input', (e) => {
    const hint = document.getElementById('keyHereHint');
    if (hint && e.target.value.trim()) { hint.hidden = true; hint.textContent = ''; }
    if (hasTestedResult(document)) clearTokenStatus(document);
  });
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
