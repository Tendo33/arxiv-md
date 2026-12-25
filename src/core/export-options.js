/**
 * Output customization helpers shared by extension exporters, settings UI, and MCP server.
 * Pure ESM (no chrome.* dependency) so Node tests and MCP tools can import directly.
 */

export const DEFAULT_FILENAME_TEMPLATE = '{title} ({year})';
export const DEFAULT_FRONT_MATTER_STYLE = 'standard'; // 'standard' | 'obsidian'
export const DEFAULT_THEME_PREFERENCE = 'auto'; // 'auto' | 'light' | 'dark'
export const DEFAULT_APPEND_BIBTEX = false;

export const DEFAULT_EXPORT_OPTIONS = Object.freeze({
  filenameTemplate: DEFAULT_FILENAME_TEMPLATE,
  frontMatterStyle: DEFAULT_FRONT_MATTER_STYLE,
  customTags: '',
  appendBibtex: DEFAULT_APPEND_BIBTEX,
});

/**
 * Estimate word count, LLM token count (~1.5 tokens/CJK char, ~1 token/4 Latin chars),
 * and reading time for a Markdown document in a single O(N) pass.
 * @param {string} markdown
 * @returns {{ chars: number, words: number, estimatedTokens: number, readingMinutes: number }}
 */
export function estimateMarkdownStats(markdown) {
  const text = String(markdown || '');
  const chars = text.length;
  if (!chars) return { chars: 0, words: 0, estimatedTokens: 0, readingMinutes: 0 };
  let cjk = 0;
  let nonCjkNonSpace = 0;
  let latinWords = 0;
  let inWord = false;
  for (let i = 0; i < chars; i += 1) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff)
      || (code >= 0x3400 && code <= 0x4dbf)
      || (code >= 0x3040 && code <= 0x30ff)
      || (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjk += 1;
      inWord = false;
    } else if (code <= 32) {
      inWord = false;
    } else {
      nonCjkNonSpace += 1;
      const isAlphaNum = (code >= 48 && code <= 57)
        || (code >= 65 && code <= 90)
        || (code >= 97 && code <= 122)
        || code >= 0x00c0;
      if (isAlphaNum) {
        if (!inWord) {
          latinWords += 1;
          inWord = true;
        }
      } else {
        inWord = false;
      }
    }
  }
  const words = cjk + latinWords;
  const estimatedTokens = Math.max(1, Math.round(cjk * 1.5 + nonCjkNonSpace / 4));
  const readingMinutes = Math.max(1, Math.ceil(cjk / 400 + latinWords / 220));
  return { chars, words, estimatedTokens, readingMinutes };
}

/**
 * Format an estimated token count into a compact label (e.g. "~4.2k tokens").
 * @param {number} tokens
 * @returns {string}
 */
export function formatTokenCount(tokens) {
  const n = Number(tokens) || 0;
  if (n >= 10000) return `~${Math.round(n / 1000)}k tokens`;
  if (n >= 1000) return `~${(n / 1000).toFixed(1).replace(/\.0$/, '')}k tokens`;
  return `~${n} tokens`;
}

const CITEKEY_STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'on', 'in', 'for', 'to', 'and', 'or', 'by', 'with', 'from', 'at', 'as', 'into', 'via', 'using', 'towards', 'toward',
]);

function asciiSlug(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Build a Zotero / Better-BibTeX-style citekey like `vaswani2017attention`.
 * @param {object} [meta]
 * @returns {string}
 */
export function buildCitekey(meta = {}) {
  const first = meta.author || firstAuthorName(meta.authors);
  const rawAuthor = String(first || '').trim();
  const lastPart = rawAuthor.includes(',') ? rawAuthor.split(',')[0] : rawAuthor.split(/\s+/).pop();
  const author = asciiSlug(lastPart).replace(/\s+/g, '');
  const yearSrc = meta.year || meta.date || '';
  const yearMatch = String(yearSrc).match(/\b(19|20)\d{2}\b/);
  const year = yearMatch ? yearMatch[0] : '';
  const words = asciiSlug(meta.title).split(/\s+/).filter(Boolean);
  const word = words.find((w) => w.length >= 3 && /[a-z]/.test(w) && !CITEKEY_STOP_WORDS.has(w))
    || words.find((w) => /[a-z]/.test(w))
    || words[0]
    || '';
  const key = `${author}${year}${word}`.slice(0, 48);
  if (key) return key;
  const fallback = asciiSlug(meta.id || meta.arxivId || '').replace(/\s+/g, '');
  return fallback ? `arxiv${fallback}` : 'paper';
}

export function normalizeThemePreference(raw) {
  if (raw === 'light' || raw === 'dark') return raw;
  return DEFAULT_THEME_PREFERENCE;
}

export function applyThemePreference(raw, doc = typeof document !== 'undefined' ? document : null) {
  const pref = normalizeThemePreference(raw);
  const root = doc?.documentElement;
  if (root) {
    if (pref === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', pref);
  }
  return pref;
}

const FILENAME_TEMPLATE_MAX_LEN = 120;

/**
 * Clean a filename segment: characters the filesystem refuses become spaces, everything else stays as written.
 * All three extensions name files this way.
 * @param {string} value
 * @param {number} [maxLen=100]
 * @returns {string}
 */
export function sanitizeFilenameSegment(value, maxLen = 100) {
  const cleaned = String(value ?? '')
    // 零宽空格、软连字符、残缺的代理项看不见，Firefox 还会因此拒绝整个下载。组合 emoji 和波斯文要用的 U+200C/U+200D 留着，Firefox 下载时由 downloadFilename 去掉
    .replace(/(?![\u200c\u200d])[\p{Cf}\p{Cs}\u0080-\u009f]/gu, '')
    // eslint-disable-next-line no-control-regex -- control characters are illegal in filenames
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+/, '');
  return Array.from(cleaned).slice(0, maxLen).join('').replace(/[\s.]+$/, '');
}

/**
 * Normalize a user-supplied filename template.
 * @param {string} raw
 * @returns {{ template: string, error: string }}
 */
export function normalizeFilenameTemplate(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { template: DEFAULT_FILENAME_TEMPLATE, error: '' };
  if (trimmed.length > FILENAME_TEMPLATE_MAX_LEN) {
    return { template: DEFAULT_FILENAME_TEMPLATE, error: 'too_long' };
  }
  if (/[/\\]/.test(trimmed)) {
    return { template: DEFAULT_FILENAME_TEMPLATE, error: 'slash' };
  }
  return { template: trimmed, error: '' };
}

/**
 * Extract the primary author name from string or authors array.
 * @param {string|string[]} authors
 * @returns {string}
 */
export function firstAuthorName(authors) {
  if (Array.isArray(authors)) {
    const first = authors.find((a) => typeof a === 'string' && a.trim());
    return first ? first.trim() : '';
  }
  if (typeof authors === 'string') {
    return authors.split(/[,;]/)[0].trim();
  }
  return '';
}

/**
 * Render an output filename from a template and paper metadata.
 * Supported placeholders: {title}, {id}, {author}, {date}, {year}, {citekey}.
 * @param {string} template
 * @param {{ title?: string, id?: string, arxivId?: string, author?: string, authors?: string|string[], date?: string, year?: string|number }} [meta]
 * @param {string} [extension='md']
 * @returns {string}
 */
export function renderFilename(template, meta = {}, extension = 'md') {
  const { template: safeTemplate } = normalizeFilenameTemplate(template);
  const ext = String(extension || 'md').replace(/^\.+/, '') || 'md';
  const arxivId = String(meta.id || meta.arxivId || '').trim();
  const dateStr = String(meta.date || meta.year || new Date().toISOString().split('T')[0]).trim();
  const authorRaw = meta.author || firstAuthorName(meta.authors);
  const fallbackTitle = arxivId ? `arxiv_${arxivId}` : 'arxiv-paper';

  const yearMatch = String(meta.year || meta.date || '').match(/\b(19|20)\d{2}\b/);
  const yearStr = yearMatch ? yearMatch[0] : '';
  const citekey = buildCitekey({ ...meta, author: authorRaw, year: yearStr });

  const replacements = {
    title: sanitizeFilenameSegment(meta.title || fallbackTitle, 140) || fallbackTitle,
    id: sanitizeFilenameSegment(arxivId || 'unknown', 40) || 'unknown',
    author: sanitizeFilenameSegment(authorRaw || 'unknown', 40) || 'unknown',
    date: sanitizeFilenameSegment(dateStr, 20) || dateStr,
    year: yearStr,
    citekey: sanitizeFilenameSegment(citekey, 48) || 'paper',
  };

  let rendered = safeTemplate.replace(/\{(title|id|author|date|year|citekey)\}/gi, (_, key) => {
    return replacements[key.toLowerCase()] || '';
  });

  // Strip trailing extension if user wrote `{title}.md` so we never double-suffix
  rendered = rendered.replace(new RegExp(`\\.${ext}$`, 'i'), '').replace(/\(\s*\)/g, ''); // no year, no empty brackets
  const cleaned = sanitizeFilenameSegment(rendered, 150) || replacements.title;
  return `${cleaned}.${ext}`;
}

/** 没有设过模板时用默认的「标题 (年份)」 */
export function generateFilename(metadata, extension = 'md', options = null) {
  return renderFilename(options?.filenameTemplate, metadata, extension);
}

/**
 * Normalize Front Matter style.
 * @param {string} value
 * @returns {'standard'|'obsidian'}
 */
export function normalizeFrontMatterStyle(value) {
  return value === 'obsidian' ? 'obsidian' : 'standard';
}

/**
 * Parse comma-separated custom tags into a clean deduplicated string array.
 * @param {string|string[]} raw
 * @returns {string[]}
 */
export function parseCustomTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,，\n]/);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const tag = String(item ?? '').trim().replace(/^#+/, '').replace(/\s+/g, '-');
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 20) break;
  }
  return out;
}

/**
 * Escape a YAML string value safely (preserving plain scalars when safe for backward compatibility).
 * @param {string} str
 * @returns {string}
 */
export function escapeYamlString(str) {
  if (!str) return str === '' ? '' : String(str ?? '');
  const value = String(str);
  if (/[:#[\]{}&*!|>'"%@`]/.test(value) || /[\n\r\t]/.test(value) || value.trim() !== value) {
    const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/\t/g, '\\t');
    return `"${escaped}"`;
  }
  return value;
}

function yamlQuote(value) {
  const escaped = String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

/**
 * Build YAML Front Matter block supporting both Standard (100% backward-compatible) and Obsidian presets.
 * @param {object} meta
 * @param {string} [meta.title]
 * @param {string} [meta.arxivId]
 * @param {string} [meta.source]
 * @param {string|string[]} [meta.authors]
 * @param {string|number} [meta.year]
 * @param {string} [meta.url]
 * @param {string[]} [meta.categories]
 * @param {object} [options]
 * @param {'standard'|'obsidian'} [options.frontMatterStyle='standard']
 * @param {string|string[]} [options.customTags='']
 * @param {string} [options.savedAt]
 * @returns {string}
 */
export function buildFrontMatter(meta = {}, options = {}) {
  const style = normalizeFrontMatterStyle(options.frontMatterStyle);
  const extraTags = parseCustomTags(options.customTags);
  const arxivId = meta.arxivId || meta.id || '';
  const authorList = (Array.isArray(meta.authors) ? meta.authors : String(meta.authors ?? '').split(/[,;]/))
    .map((name) => String(name ?? '').trim()).filter(Boolean);
  const authors = authorList.length ? `authors: [${authorList.map(yamlQuote).join(', ')}]` : '';
  const year = meta.year ? String(meta.year) : '';

  if (style === 'standard') {
    const title = escapeYamlString(meta.title);
    const lines = [
      '---',
      `title: ${title}`,
      `arxiv_id: ${yamlQuote(arxivId)}`,
      `source: ${meta.source || 'arxiv'}`,
      authors,
      year ? `year: ${year}` : '',
    ];
    if (meta.url) {
      lines.push(`url: ${escapeYamlString(meta.url)}`);
    }
    if (extraTags.length > 0) {
      lines.push('tags:');
      for (const tag of extraTags) {
        lines.push(`  - ${yamlQuote(tag)}`);
      }
    }
    return `${lines.filter(Boolean).join('\n')}\n---\n\n`;
  }

  // Obsidian preset
  const url = meta.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : '');
  const savedAt = options.savedAt || new Date().toISOString();
  const categories = Array.isArray(meta.categories) ? meta.categories : [];
  const tags = parseCustomTags(['arxiv', ...categories, ...extraTags]);
  const aliases = [];
  if (meta.title && String(meta.title).trim()) aliases.push(String(meta.title).trim());
  if (arxivId) aliases.push(`arXiv:${arxivId}`);

  const lines = ['---'];
  lines.push(`title: ${yamlQuote(meta.title || (arxivId ? `arXiv:${arxivId}` : 'Untitled Paper'))}`);
  if (arxivId) lines.push(`arxiv_id: ${yamlQuote(arxivId)}`);
  if (url) lines.push(`url: ${yamlQuote(url)}`);
  if (authors) lines.push(authors);
  if (year) lines.push(`year: ${year}`);
  lines.push('source: "arxiv"');
  lines.push(`saved_at: ${yamlQuote(savedAt)}`);
  if (tags.length > 0) {
    lines.push('tags:');
    for (const tag of tags) lines.push(`  - ${yamlQuote(tag)}`);
  }
  if (aliases.length > 0) {
    lines.push('aliases:');
    for (const alias of aliases) lines.push(`  - ${yamlQuote(alias)}`);
  }
  lines.push('---', '', '');
  return lines.join('\n');
}
