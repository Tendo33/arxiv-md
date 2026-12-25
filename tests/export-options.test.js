import {
  DEFAULT_FILENAME_TEMPLATE,
  applyThemePreference,
  buildCitekey,
  buildFrontMatter,
  normalizeFilenameTemplate,
  normalizeFrontMatterStyle,
  normalizeThemePreference,
  parseCustomTags,
  renderFilename,
} from '../src/core/export-options';
import { generateFilename } from '../src/core/export-options';
import ar5ivConverter from '../src/core/converter/ar5iv-converter';

describe('export-options: filename template & sanitization', () => {
  test('validates template length and rejects path separators', () => {
    expect(normalizeFilenameTemplate('').template).toBe(DEFAULT_FILENAME_TEMPLATE);
    expect(normalizeFilenameTemplate('foo/bar').error).toBe('slash');
    expect(normalizeFilenameTemplate('foo\\bar').error).toBe('slash');
    expect(normalizeFilenameTemplate('a'.repeat(121)).error).toBe('too_long');
    expect(normalizeFilenameTemplate('{date}-{id}-{title}')).toEqual({
      template: '{date}-{id}-{title}',
      error: '',
    });
  });

  test('renders {title}, {id}, {author}, {date} placeholders and strips illegal chars', () => {
    const fn = renderFilename('{date}-{id}-{author}-{title}', {
      title: 'Attention: Is All You Need?',
      id: '1706.03762',
      authors: ['Ashish Vaswani', 'Noam Shazeer'],
      date: '2017-06-12',
    });
    expect(fn).toBe('2017-06-12-1706.03762-Ashish Vaswani-Attention Is All You Need.md');
  });

  test('never double-suffixes .md extension', () => {
    expect(renderFilename('{title}.md', { title: 'Test Paper' })).toBe('Test Paper.md');
  });

  test('generateFilename preserves legacy default when no template is set and uses template when provided', () => {
    expect(generateFilename({ title: 'Attention', year: 2017, arxivId: '1706.03762' })).toBe('Attention (2017).md');
    expect(generateFilename(
      { title: 'Attention', year: 2017, arxivId: '1706.03762', authors: ['Vaswani'] },
      'md',
      { filenameTemplate: '{id}-{title}' },
    )).toBe('1706.03762-Attention.md');
  });

  test('supports Zotero {citekey} and {year} placeholders and theme preferences', () => {
    expect(buildCitekey({
      title: 'Attention Is All You Need',
      authors: ['Ashish Vaswani'],
      year: 2017,
    })).toBe('vaswani2017attention');
    expect(renderFilename('{citekey}-{year}-{title}', {
      title: 'Attention Is All You Need',
      authors: ['Ashish Vaswani'],
      year: 2017,
    })).toBe('vaswani2017attention-2017-Attention Is All You Need.md');
    expect(normalizeThemePreference('dark')).toBe('dark');
    expect(normalizeThemePreference('unknown')).toBe('auto');
    const attrs = new Map();
    const fakeDoc = {
      documentElement: {
        setAttribute: (k, v) => attrs.set(k, v),
        removeAttribute: (k) => attrs.delete(k),
      },
    };
    applyThemePreference('dark', fakeDoc);
    expect(attrs.get('data-theme')).toBe('dark');
    applyThemePreference('auto', fakeDoc);
    expect(attrs.has('data-theme')).toBe(false);
  });
});

describe('export-options: Front Matter (Standard vs Obsidian) & custom tags', () => {
  test('parses deduplicated custom tags across English/Chinese commas and hashtags', () => {
    expect(parseCustomTags('#AI, reading，NLP, AI,  deep learning ')).toEqual([
      'AI', 'reading', 'NLP', 'deep-learning',
    ]);
  });

  test('normalizes Front Matter style safely', () => {
    expect(normalizeFrontMatterStyle('obsidian')).toBe('obsidian');
    expect(normalizeFrontMatterStyle('standard')).toBe('standard');
    expect(normalizeFrontMatterStyle('unknown')).toBe('standard');
  });

  test('standard mode keeps 100% backward-compatible YAML Front Matter', () => {
    const md = buildFrontMatter({
      title: 'Attention Is All You Need',
      arxivId: '1706.03762',
      source: 'arxiv-html',
      authors: ['Ashish Vaswani', 'Noam Shazeer'],
      year: '2017',
    }, { frontMatterStyle: 'standard' });

    expect(md).toContain('title: Attention Is All You Need');
    expect(md).toContain('arxiv_id: "1706.03762"');
    expect(md).toContain('source: arxiv-html');
    expect(md).toContain('authors: ["Ashish Vaswani", "Noam Shazeer"]');
    expect(md).toContain('year: 2017');
    expect(md).not.toContain('saved_at:');
    expect(md).not.toContain('aliases:');
  });

  test('obsidian mode writes source: "arxiv", saved_at, tags, and aliases', () => {
    const fm = buildFrontMatter({
      title: 'Attention Is All You Need',
      arxivId: '1706.03762',
      authors: ['Ashish Vaswani'],
      year: '2017',
      categories: ['cs.CL'],
    }, {
      frontMatterStyle: 'obsidian',
      customTags: 'transformers, reading',
      savedAt: '2026-12-06T00:00:00.000Z',
    });

    expect(fm).toContain('source: "arxiv"');
    expect(fm).toContain('saved_at: "2026-12-06T00:00:00.000Z"');
    expect(fm).toContain('url: "https://arxiv.org/abs/1706.03762"');
    expect(fm).toContain('tags:\n  - "arxiv"\n  - "cs.CL"\n  - "transformers"\n  - "reading"');
    expect(fm).toContain('aliases:\n  - "Attention Is All You Need"\n  - "arXiv:1706.03762"');
  });
});

// Firefox 的 downloads.download 遇到看不见的格式字符会整个拒绝下载（DownloadPaths.sanitize），Chrome 不会
test.each([
  ['零宽空格', 'a\u200bb', 'ab.md'],
  ['软连字符', 'co\u00adoperation', 'cooperation.md'],
  ['方向标记', '\u200eTitle\u200f', 'Title.md'],
  ['组合 emoji 和波斯文的连接符留着', '\u{1F468}\u200d\u{1F4BB} می\u200cروم', '\u{1F468}\u200d\u{1F4BB} می\u200cروم.md'],
  ['残缺的半个 emoji', 'x\ud83d y', 'x y.md'],
  ['C1 控制字符', 'a\u0085b', 'ab.md'],
  ['普通 emoji 和中文不变', '\u{1F600} 你好\uff1f', '\u{1F600} 你好\uff1f.md'],
])('文件名去掉看不见的字符：%s', (_, title, expected) => {
  expect(generateFilename({ title, arxivId: '1' }, 'md', { filenameTemplate: '{title}' })).toBe(expected);
});
