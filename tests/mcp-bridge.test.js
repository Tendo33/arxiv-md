import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_MCP_PORT,
  buildLoopbackWsUrl,
  generateMcpToken,
  normalizeMcpPort,
  normalizeVaultSubdir,
} from '../src/utils/mcp-protocol';
import { estimateMarkdownStats, formatTokenCount } from '../src/core/export-options';
import { buildAbstractFallbackMarkdown } from '../src/core/paper-export';
import {
  createMcpBridge,
  extractPaperIdFromInput,
} from '../src/background/mcp-bridge';

describe('MCP bridge on the extension side', () => {
  test('enforces loopback-only WS URL, port range and token format', () => {
    expect(DEFAULT_MCP_PORT).toBe(17390);
    expect(normalizeMcpPort('').port).toBe(17390);
    expect(normalizeMcpPort('18001').port).toBe(18001);
    expect(normalizeMcpPort('80').error).toBe('range');
    expect(normalizeMcpPort('abc').error).toBe('invalid');
    expect(buildLoopbackWsUrl(18001)).toBe('ws://127.0.0.1:18001');

    const token = generateMcpToken();
    expect(token).toMatch(/^[0-9a-f]{32}$/);
  });

  test('extracts modern and legacy arXiv IDs from URLs and bare inputs', () => {
    expect(extractPaperIdFromInput('2301.07041')).toBe('2301.07041');
    expect(extractPaperIdFromInput('arXiv:1706.03762v7')).toBe('1706.03762v7');
    expect(extractPaperIdFromInput('https://arxiv.org/abs/2301.07041')).toBe('2301.07041');
    expect(extractPaperIdFromInput('https://arxiv.org/pdf/2301.07041v2.pdf')).toBe('2301.07041v2');
    expect(extractPaperIdFromInput('https://arxiv.org/html/2401.00001v1')).toBe('2401.00001v1');
    expect(extractPaperIdFromInput('https://ar5iv.labs.arxiv.org/html/1706.03762')).toBe('1706.03762');
    expect(extractPaperIdFromInput('hep-th/9901001')).toBe('hep-th/9901001');
    expect(extractPaperIdFromInput('https://example.com/paper')).toBeNull();
  });

  test('manifest adds ZERO new permissions for MCP bridge', async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(__dirname, '../src/manifest.json'), 'utf8'));
    expect(manifest.permissions).not.toContain('nativeMessaging');
    expect(manifest.permissions).not.toContain('tabs');
    expect(manifest.host_permissions.some((h) => h.includes('127.0.0.1') || h.includes('localhost'))).toBe(false);
  });

  test('builds abstract fallback markdown cleanly when HTML is unavailable', () => {
    const fb = buildAbstractFallbackMarkdown({
      arxivId: '1706.03762',
      title: 'Attention Is All You Need',
      authors: ['Ashish Vaswani'],
      year: '2017',
      abstract: 'The dominant sequence transduction models...',
    }, { frontMatterStyle: 'obsidian', customTags: 'nlp', appendBibtex: true });

    expect(fb.source).toBe('arxiv-abstract');
    expect(fb.partial.reason).toBe('no_html');
    expect(fb.content).toContain('## Abstract');
    expect(fb.content).toContain('## BibTeX');
    expect(fb.content).toContain('@misc{arxiv170603762');
    expect(fb.content).toContain('source: "arxiv"');
    expect(fb.content).toContain('"nlp"');
  });

  test('maps bridge requests onto the exporter by paper ID, without opening a tab', async () => {
    const tabs = { query: async () => [{ id: 101, url: 'https://arxiv.org/pdf/2301.07041v2', title: '[2301.07041] Sample Paper' }] };
    const exported = [];
    const { handleRpc } = createMcpBridge({ tabs, exportPaperFn: async (input) => { exported.push(input); return { content: '# x' }; } });

    expect(await handleRpc('get_active_tab_info')).toMatchObject({ supported: true, pageType: 'pdf', arxivId: '2301.07041v2', title: 'Sample Paper' });
    await handleRpc('export_active_tab', { options: { appendBibtex: true } });
    await handleRpc('export_paper', { paper: 'https://arxiv.org/abs/1706.03762' });
    expect(exported).toEqual([
      { arxivId: '2301.07041v2', options: { appendBibtex: true } },
      { arxivId: '1706.03762', options: {} },
    ]);
    await expect(handleRpc('export_paper', { paper: 'https://example.com' })).rejects.toMatchObject({ reason: 'unsupported' });
    tabs.query = async () => [{ id: 1, url: 'https://example.com' }];
    await expect(handleRpc('export_active_tab')).rejects.toMatchObject({ reason: 'unsupported' });
    await expect(handleRpc('nope')).rejects.toMatchObject({ reason: 'unknown_method' });
  });

  test('validates vault subdir, estimates CJK/EN tokens, and prevents duplicate storage listeners on reconnect', async () => {
    expect(normalizeVaultSubdir('Papers/arXiv')).toEqual({ subdir: 'Papers/arXiv', error: '' });
    expect(normalizeVaultSubdir('../escape').error).toBe('traversal');
    expect(normalizeVaultSubdir('/abs/path').error).toBe('absolute');

    const stats = estimateMarkdownStats('Hello world attention mechanism 中文测试内容');
    expect(stats.words).toBeGreaterThan(5);
    expect(stats.estimatedTokens).toBeGreaterThan(5);
    expect(formatTokenCount(4200)).toBe('~4.2k tokens');
    expect(formatTokenCount(12400)).toBe('~12k tokens');

    let listenerCount = 0;
    const bridge = createMcpBridge({
      storage: {
        local: { get: async () => ({ mcpEnabled: false }) },
        onChanged: { addListener: () => { listenerCount += 1; } },
      },
    });
    await bridge.start();
    await bridge.start();
    await bridge.start();
    expect(listenerCount).toBe(1);
    bridge.stop();

  });
});
