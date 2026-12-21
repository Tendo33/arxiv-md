// Settings v3 页面逻辑

import { NW_ZH, setNwText, nwNodes } from './nw-segments';
import { svg, setChildren } from '@utils/dom';
import storage from '@utils/storage';
import { CONVERSION_MODE } from '@config/constants';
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
  applyThemePreference,
  buildFrontMatter,
  normalizeFilenameTemplate,
  normalizeFrontMatterStyle,
  renderFilename,
} from '@core/export-options';
import {
  DEFAULT_MCP_PORT,
  MCP_STORAGE_DEFAULTS,
  buildUnifiedMcpClientConfig,
  generateMcpToken,
  normalizeMcpPort,
  normalizeMcpToken,
  resolveMcpTokenInput,
  normalizeVaultSubdir,
} from '@utils/mcp-protocol';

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
let lastMcpStatus = null;

document.addEventListener('DOMContentLoaded', init);

async function init() {
  logger.debug('Settings page initialized');
  renderCopyrightYear(document);

  const savedLang = await storage.getLanguage();
  updateLanguage(savedLang);

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('welcome') === 'true') {
    document.getElementById('welcomeBanner').hidden = false;
  }

  initTabs();
  await loadSettings();
  await loadMcpSettings();
  await loadStatistics();

  const manifest = chrome.runtime.getManifest();
  document.getElementById('versionDisplay').textContent = `v${manifest.version}`;
  bindEvents();
  updateLivePreviews();
  updateMcpConfigPreview();
}

function activateTab(tabName) {
  const valid = ['general', 'export', 'mcp', 'about'];
  const target = valid.includes(tabName) ? tabName : 'general';
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.tab === target;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.setAttribute('tabindex', active ? '0' : '-1');
  });
  document.querySelectorAll('.panel').forEach((panel) => {
    panel.classList.toggle('is-active', panel.dataset.panel === target);
  });
  if (target === 'mcp') pollMcpStatus();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(syncSegmentedIndicators);
  } else {
    syncSegmentedIndicators();
  }
}

function initTabs() {
  const tabs = Array.from(document.querySelectorAll('.nav-item'));
  tabs.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      activateTab(tab);
      try { window.history.replaceState(null, '', `#${tab}`); } catch { /* ignore */ }
    });
    btn.addEventListener('keydown', (e) => {
      let nextIdx = -1;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        const targetBtn = tabs[nextIdx];
        activateTab(targetBtn.dataset.tab);
        targetBtn.focus();
        try { window.history.replaceState(null, '', `#${targetBtn.dataset.tab}`); } catch { /* ignore */ }
      }
    });
  });
  const syncFromHash = () => {
    const hash = String(window.location.hash || '').replace(/^#/, '');
    if (hash) activateTab(hash);
  };
  window.addEventListener('hashchange', syncFromHash);
  syncFromHash();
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

  document.querySelectorAll('input[name="uiLanguage"]').forEach((r) => { r.checked = r.value === lang; });
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';

  if (lastMcpStatus) renderMcpStatus(lastMcpStatus);
}

function getSelectedFrontMatterStyle() {
  const checked = document.querySelector('input[name="frontMatterStyle"]:checked');
  return normalizeFrontMatterStyle(checked?.value);
}

function updateLivePreviews() {
  const fnEl = document.getElementById('filenamePreview');
  const tplInput = document.getElementById('filenameTemplate');
  if (fnEl && tplInput) {
    const raw = tplInput.value.trim();
    fnEl.textContent = raw
      ? renderFilename(raw, {
        title: 'Attention Is All You Need',
        id: '1706.03762',
        author: 'Ashish Vaswani',
        date: '2017-06-12',
      }, 'md')
      : 'Attention Is All You Need (2017).md';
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
  lastMcpStatus = status;
  const t = translations[currentLang];
  const st = status?.state || 'disabled';
  const banner = document.getElementById('mcpStatusBanner');
  const titleEl = document.getElementById('mcpStatusTitle');
  const descEl = document.getElementById('mcpStatusDesc');
  const dot = document.getElementById('sidebarMcpDot');
  if (banner) banner.dataset.state = st;
  if (dot) dot.dataset.state = st;
  if (!titleEl || !descEl) return;

  if (st === 'connected') {
    titleEl.textContent = t.mcp_status_connected;
    const baseDesc = `ws://127.0.0.1:${status.port || DEFAULT_MCP_PORT}`;
    descEl.textContent = status.vaultEnabled && status.vaultDirName
      ? `${baseDesc} · ${(t.mcp_vault_label || 'Vault: {dir}').replace('{dir}', status.vaultDirName)}`
      : baseDesc;
  } else if (st === 'connecting') {
    titleEl.textContent = t.mcp_status_connecting;
    descEl.textContent = `ws://127.0.0.1:${status.port || DEFAULT_MCP_PORT}`;
  } else if (st === 'error') {
    titleEl.textContent = t.mcp_status_error;
    descEl.textContent = status.lastError || t.mcp_status_error_desc;
  } else {
    titleEl.textContent = t.mcp_status_disabled;
    descEl.textContent = t.mcp_status_disabled_desc;
  }
}

function pollMcpStatus() {
  if (!chrome.runtime?.sendMessage) return;
  Promise.resolve(chrome.runtime.sendMessage({ type: 'mcpGetStatus' }))
    .then((res) => { if (res?.status) renderMcpStatus(res.status); })
    .catch(() => {});
}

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
    let token = items.mcpToken || '';
    if (!token) {
      token = generateMcpToken();
      await chrome.storage.local.set({ mcpToken: token });
    }
    if (tokenEl) tokenEl.value = token;
    updateMcpConfigPreview();
    pollMcpStatus();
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
  const { token, invalid: tokenInvalid } = resolveMcpTokenInput({ raw: tokenEl?.value, regen: regenToken, enabled });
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
    setTimeout(pollMcpStatus, 250);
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
  const raw = input.value.trim();
  if (!raw) {
    input.classList.remove('is-invalid');
    if (note) note.textContent = '';
    updateLivePreviews();
    await storage.setFilenameTemplate('');
    showSaveStatus(t.toast_saved, 'success');
    return;
  }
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
    if (tplEl) tplEl.value = exportOpts.filenameTemplate || '';
    const fmRadio = document.querySelector(`input[name="frontMatterStyle"][value="${normalizeFrontMatterStyle(exportOpts.frontMatterStyle)}"]`);
    if (fmRadio) fmRadio.checked = true;
    const tagsEl = document.getElementById('customTags');
    if (tagsEl) tagsEl.value = exportOpts.customTags || '';
    const bibEl = document.getElementById('appendBibtex');
    if (bibEl) bibEl.checked = Boolean(exportOpts.appendBibtex);
    if (typeof storage.getObsidianTarget === 'function') {
      const obs = await storage.getObsidianTarget();
      const vaultEl = document.getElementById('obsidianVault');
      if (vaultEl) vaultEl.value = obs.vault;
      const folderEl = document.getElementById('obsidianFolder');
      if (folderEl) folderEl.value = obs.folder;
    }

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
  document.querySelectorAll('input[name="uiLanguage"]').forEach((r) => r.addEventListener('change', () => {
    if (!r.checked || r.value === currentLang) return;
    updateLanguage(r.value);
    syncSegmentedIndicators();
    Promise.resolve(storage.setLanguage(r.value)).catch((error) => logger.error('Failed to save language:', error));
    pdfSection.render();
  }));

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
    const text = document.getElementById('mcpConfigJson')?.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showSaveStatus(translations[currentLang].toast_copied, 'success');
    } catch {
      showSaveStatus(translations[currentLang].popup_copy_failed || 'Could not copy', 'error');
    }
  });
  document.getElementById('mcpReconnectBtn')?.addEventListener('click', () => {
    if (!chrome.runtime?.sendMessage) return;
    Promise.resolve(chrome.runtime.sendMessage({ type: 'mcpReconnect' }))
      .then((res) => { if (res?.status) renderMcpStatus(res.status); })
      .catch(() => {});
  });

  document.getElementById('resetBtn').addEventListener('click', resetSettings);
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

async function resetSettings() {
  const t = translations[currentLang];
  if (!(await showConfirm(t.confirm_reset, { okLabel: t.btn_reset }))) return;

  try {
    await storage.setConversionMode(CONVERSION_MODE.FAST);
    document.querySelector(
      `input[name="conversionMode"][value="${CONVERSION_MODE.FAST}"]`,
    ).checked = true;

    document.getElementById('providerKey').value = '';
    await storage.clearProviderKeys();
    clearTokenStatus(document);
    await pdfSection.render();

    document.getElementById('autoConvert').checked = false;
    await storage.setAutoConvert(false);

    document.getElementById('includeMetadata').checked = true;
    await storage.setIncludeMetadata(true);

    document.getElementById('showPdfFab').checked = true;
    await storage.setShowPdfFab(true);

    const tplEl = document.getElementById('filenameTemplate');
    if (tplEl) tplEl.value = '';
    await storage.setFilenameTemplate('');
    const stdFm = document.querySelector('input[name="frontMatterStyle"][value="standard"]');
    if (stdFm) stdFm.checked = true;
    await storage.setFrontMatterStyle('standard');
    const tagsEl = document.getElementById('customTags');
    if (tagsEl) tagsEl.value = '';
    await storage.setCustomTags('');
    const bibEl = document.getElementById('appendBibtex');
    if (bibEl) bibEl.checked = false;
    await storage.setAppendBibtex(false);
    ['obsidianVault', 'obsidianFolder'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    if (typeof storage.setObsidianVault === 'function') {
      await storage.setObsidianVault('');
      await storage.setObsidianFolder('');
    }
    updateLivePreviews();
    syncSegmentedIndicators();

    showSaveStatus(t.toast_reset, 'success');
  } catch (error) {
    logger.error('Failed to reset settings:', error);
    showSaveStatus('Failed to reset: ' + error.message, 'error');
  }
}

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
