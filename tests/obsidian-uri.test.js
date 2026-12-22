import { buildObsidianNewUri, normalizeObsidianFolder, obsidianNoteName } from '../src/core/obsidian-uri.js';

describe('obsidian:// save without the MCP daemon', () => {
  test('no vault name means the button stays off', () => {
    expect(buildObsidianNewUri({ vault: '  ', folder: 'Papers', filename: 'a.md' })).toBeNull();
  });

  test('builds a clipboard-based new-note URI with folder and note name', () => {
    const out = buildObsidianNewUri({ vault: 'My Vault', folder: '/Papers/arXiv/', filename: 'Attention Is All You Need (2017).md' });
    expect(out.path).toBe('Papers/arXiv/Attention Is All You Need (2017)');
    expect(out.uri).toBe(
      'obsidian://new?vault=My%20Vault&file=Papers%2FarXiv%2FAttention%20Is%20All%20You%20Need%20(2017)&clipboard',
    );
  });

  test('folder cannot climb out of the vault', () => {
    expect(normalizeObsidianFolder('../a/./b/../c')).toBe('a/b/c');
    expect(normalizeObsidianFolder('a\\b')).toBe('a/b');
  });

  test('folder segments are cleaned too; hidden-file dots are dropped', () => {
    expect(normalizeObsidianFolder('Papers:2024/.hidden/a*b ')).toBe('Papers 2024/hidden/a b');
  });

  test('long note names are cut to a safe length', () => {
    const name = obsidianNoteName(`${'论'.repeat(200)}.md`);
    expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(180);
    expect(Array.from(name)).toHaveLength(60);
    expect(obsidianNoteName('a'.repeat(300))).toHaveLength(180);
    expect(obsidianNoteName('.env.')).toBe('env');
  });

  test('note names drop characters Obsidian rejects', () => {
    expect(obsidianNoteName('Q: what #is [x]? a/b.md')).toBe('Q what is x a b');
    expect(obsidianNoteName('', '2401.00001')).toBe('2401.00001');
  });
});
