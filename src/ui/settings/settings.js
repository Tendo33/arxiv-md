// 设置页里 arXiv 自己的部分：论文页上的按钮、PDF 服务、使用统计。页面和通用选项在共用的 settings-app.js
import storage from '@utils/storage';
import { STORAGE_KEYS } from '@config/constants';
import { translations } from '@config/locales';
import { DEFAULT_FILENAME_TEMPLATE, applyThemePreference, buildFrontMatter, normalizeFilenameTemplate, renderFilename } from '@core/export-options';
import { createDefaultRegistry } from '@pdf-core/providers/index';
import { startSettings } from '@utils/settings-app';
import { ask, h } from '@utils/ui-dom';
import { KEY_LINKS, PROVIDERS, reinit, testKey } from './pdf-actions';

const SAMPLE = { title: 'Attention Is All You Need', id: '1706.03762', author: 'Ashish Vaswani', date: '2017-06-12' };
const registry = createDefaultRegistry();
const NO_COUNTS = { totalConversions: 0, ar5ivSuccess: 0, mineruSuccess: 0, pdfFallback: 0, lastConversionTime: null };

/** 每一项怎么存；没列出来的直接写进 storage.sync */
const SAVE = {
  language: (v) => storage.setLanguage(v),
  filenameTemplate: (v) => storage.setFilenameTemplate(v),
  frontMatterStyle: (v) => storage.setFrontMatterStyle(v),
  customTags: (v) => storage.setCustomTags(v),
  appendBibtex: (v) => storage.setAppendBibtex(v),
  includeMetadata: (v) => storage.setIncludeMetadata(v),
  autoConvert: (v) => storage.setAutoConvert(v),
  showPdfFab: (v) => storage.setShowPdfFab(v),
  showNotifications: (v) => storage.setShowNotifications(v),
  conversionMode: (v) => storage.setConversionMode(v),
  pdfProvider: (v) => storage.setPdfProvider(v),
};

let provider;
/** 在别的设备上选过服务，但 Key 不跨设备同步，这台还没有 */
let keyElsewhere = false;
let counts = NO_COUNTS;

startSettings({
  brand: 'arxiv',
  icon: 'assets/icon-128.png',
  guide: 'welcome.html',
  about: { repo: 'https://github.com/Tendo33/arxiv-md' },
  lang: () => storage.getLanguage(),
  applyTheme: applyThemePreference,
  async values() {
    const [language, options, plain, conversionMode, autoConvert, showPdfFab, showNotifications, includeMetadata, pdfProvider, stats] = await Promise.all([
      storage.getLanguageChoice(), storage.getExportOptions(), chrome.storage.sync.get({ themePreference: 'auto', saveImages: null, obsidianVault: '', obsidianFolder: '' }),
      storage.getConversionMode(), storage.getAutoConvert(), storage.getShowPdfFab(), storage.getShowNotifications(), storage.getIncludeMetadata(),
      storage.getPdfProvider((id) => PROVIDERS.includes(id) && registry.has(id)), storage.getStatistics(),
    ]);
    provider = registry.get(pdfProvider);
    counts = { ...NO_COUNTS, ...stats };
    const [providerKey, chosen] = await Promise.all([storage.getProviderKey(provider.id), storage.getChosenPdfProvider().catch(() => null)]);
    keyElsewhere = chosen === provider.id && !providerKey;
    const { filenameTemplate, frontMatterStyle, customTags, appendBibtex } = options;
    return {
      ...plain, language, conversionMode, autoConvert, showPdfFab, showNotifications, includeMetadata, pdfProvider, providerKey: providerKey || '',
      filenameTemplate: filenameTemplate || DEFAULT_FILENAME_TEMPLATE, frontMatterStyle, customTags, appendBibtex: Boolean(appendBibtex),
    };
  },
  async save(patch) {
    for (const [key, value] of Object.entries(patch)) await (SAVE[key] ? SAVE[key](value) : chrome.storage.sync.set({ [key]: value }));
  },
  filename: {
    vars: ['title', 'year', 'author', 'id', 'date', 'citekey'],
    presets: ['{title} ({year})', '{title}', '{citekey}-{title}', '{id}-{title}', '{date}-{title}', '{author}-{id}-{title}'],
    fallback: DEFAULT_FILENAME_TEMPLATE,
    normalize: normalizeFilenameTemplate,
    render: (template) => renderFilename(template, SAMPLE, 'md'),
  },
  frontMatter: ({ frontMatterStyle, customTags }) => buildFrontMatter({
    title: SAMPLE.title, arxivId: SAMPLE.id, source: 'arxiv-html', authors: ['Ashish Vaswani', 'Noam Shazeer'], year: '2017', url: 'https://arxiv.org/abs/1706.03762', categories: ['cs.CL'],
  }, { frontMatterStyle, customTags, savedAt: '2026-12-06T00:00:00.000Z' }).trim(),
  vaultExample: 'Papers/arXiv',
  mcp: { port: 17390, example: 'Papers/arXiv', send: (type, extra) => chrome.runtime.sendMessage({ type, ...extra }) },
  /** 删掉存着的值，各项就回到默认；保存去处、Key、配对密钥和记录不在这个名单里 */
  reset: () => chrome.storage.sync.remove([
    ...['CONVERSION_MODE', 'LANGUAGE', 'AUTO_CONVERT', 'SHOW_NOTIFICATIONS', 'INCLUDE_METADATA', 'SHOW_PDF_FAB', 'FILENAME_TEMPLATE', 'FRONT_MATTER_STYLE', 'CUSTOM_TAGS', 'APPEND_BIBTEX'].map((key) => STORAGE_KEYS[key]),
    'themePreference',
  ]),
  own({ lang, say, tell, outLink, redraw }) {
    const tr = translations[lang];
    const named = (text) => text.replaceAll('{provider}', provider.label);
    const reinitRow = {
      id: 'reinit', kind: 'button', label: tr.pdf_reinit_label, desc: tr.pdf_reinit_hint, button: tr.pdf_reinit_btn,
      async run() { const { ok, text } = await reinit(tr); tell(reinitRow, text, ok ? 'good' : 'bad'); },
    };
    return {
      format: { first: [{ id: 'includeMetadata', kind: 'switch', label: tr.advanced_metadata, desc: tr.metadata_desc }] },
      page: { rows: [
        { id: 'autoConvert', kind: 'switch', label: tr.advanced_auto },
        { id: 'showPdfFab', kind: 'switch', label: tr.advanced_pdf_fab, desc: tr.pdf_fab_desc },
        { id: 'showNotifications', kind: 'switch', label: tr.advanced_notifications },
      ] },
      pdf: {
        lead: tr.sec_pdf_sub,
        groups: [
          { rows: [{
            id: 'conversionMode', kind: 'pick', label: tr.mode_title,
            options: [{ value: 'fast', title: tr.mode_standard_title, tag: tr.mode_recommended, desc: tr.mode_standard_desc }, { value: 'always', title: tr.mode_mineru_title, tag: tr.mode_requires_token, desc: tr.mode_mineru_desc }],
          }] },
          { title: tr.pdf_title, lead: tr.pdf_desc, rows: [
            {
              id: 'pdfProvider', kind: 'pick', label: tr.pdf_provider_label, after: redraw,
              options: [
                { value: 'paddleocr', title: 'PaddleOCR', tag: tr.pdf_badge_default_free, desc: `${tr.pdf_card_paddleocr}${lang === 'zh' ? '' : ' '}${tr.pdf_card_paddleocr_slow}` },
                { value: 'mineru', title: 'MinerU', tag: tr.mode_requires_token, desc: tr.pdf_card_mineru },
              ],
            },
            {
              id: 'providerKey', kind: 'secret', label: named(tr.pdf_key_label), desc: keyElsewhere ? named(tr.pdf_key_here) : '', placeholder: tr.pdf_key_placeholder, testLabel: tr.mineru_test_btn, testing: tr.token_testing, link: outLink(KEY_LINKS[provider.id], named(tr.pdf_get_key)),
              set: (key) => storage.setProviderKey(provider.id, key),
              parse: (key) => ({ value: key, note: key && key.length < 10 ? tr.token_invalid : '' }),
              test: (token) => testKey(provider, token, tr),
            },
          ], node: h('div', { class: 'links' }, h('p', {}, tr.pdf_privacy_label, outLink('https://www.baidu.com/duty/yinsiquan.html', tr.pdf_privacy_link_paddleocr), outLink('https://sso.openxlab.org.cn/protocol/privacy', tr.pdf_privacy_link_mineru))) },
        ],
      },
      advanced: { rows: [provider.id === 'paddleocr' && reinitRow] },
      about: {
        lead: tr.sec_about_sub,
        groups: [{
          title: tr.stats_title,
          node: h('div', { class: 'stats' }, h('dl', { class: 'counts', id: 'counts' }, [['totalConversions', tr.stats_total], ['ar5ivSuccess', tr.stats_ar5iv], ['mineruSuccess', tr.stats_mineru], ['pdfFallback', tr.stats_pdf]]
            .map(([key, label]) => h('div', {}, h('dt', { text: label }), h('dd', { id: key, text: String(counts[key]) })))),
          h('button', {
            class: 'btn', id: 'reset-counts', text: tr.stats_reset,
            async onclick() {
              if (!(await ask({ title: tr.confirm_stats_reset, yes: tr.stats_reset, no: tr.popup_btn_cancel }))) return;
              await storage.set('statistics', NO_COUNTS);
              await redraw();
              say(tr.toast_stats_reset);
            },
          })),
        }],
      },
    };
  },
});
