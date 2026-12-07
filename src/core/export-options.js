/**
 * Output customization helpers shared by extension exporters, settings UI, and MCP server.
 * Pure ESM (no chrome.* dependency) so Node tests and MCP tools can import directly.
 */

export const DEFAULT_FILENAME_TEMPLATE = '{title}';
export const DEFAULT_FRONT_MATTER_STYLE = 'standard'; // 'standard' | 'obsidian'

export const DEFAULT_EXPORT_OPTIONS = Object.freeze({
  filenameTemplate: '',
  frontMatterStyle: DEFAULT_FRONT_MATTER_STYLE,
  customTags: '',
});

const FILENAME_TEMPLATE_MAX_LEN = 120;

/**
 * Clean a single filename segment so illegal filesystem characters cannot slip in.
 * @param {string} value
 * @param {number} [maxLen=100]
 * @returns {string}
 */
export function sanitizeFilenameSegment(value, maxLen = 100) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex -- Strip ASCII control characters from filenames
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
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
 * Supported placeholders: {title}, {id}, {author}, {date}.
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

  const replacements = {
    title: sanitizeFilenameSegment(meta.title || fallbackTitle, 90) || fallbackTitle,
    id: sanitizeFilenameSegment(arxivId || 'unknown', 40) || 'unknown',
    author: sanitizeFilenameSegment(authorRaw || 'unknown', 40) || 'unknown',
    date: sanitizeFilenameSegment(dateStr, 20) || dateStr,
  };

  let rendered = safeTemplate.replace(/\{(title|id|author|date)\}/gi, (_, key) => {
    return replacements[key.toLowerCase()] || '';
  });

  // Strip trailing extension if user wrote `{title}.md` so we never double-suffix
  rendered = rendered.replace(new RegExp(`\\.${ext}$`, 'i'), '');
  const cleaned = sanitizeFilenameSegment(rendered, 120) || replacements.title;
  return `${cleaned}.${ext}`;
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
  const authorsRaw = Array.isArray(meta.authors) && meta.authors.length > 0
    ? meta.authors.join(', ')
    : (typeof meta.authors === 'string' ? meta.authors.trim() : '');
  const year = meta.year ? String(meta.year) : '';

  if (style === 'standard') {
    const title = escapeYamlString(meta.title);
    const authors = authorsRaw ? escapeYamlString(authorsRaw) : '';
    const lines = [
      '---',
      `title: ${title}`,
      `arxiv_id: ${arxivId}`,
      `source: ${meta.source || 'arxiv'}`,
      authors ? `authors: ${authors}` : '',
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
    lines.push('---', '', '');
    return lines.join('\n');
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
  if (authorsRaw) lines.push(`authors: ${yamlQuote(authorsRaw)}`);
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
