import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_MCP_PORT,
  buildLoopbackWsUrl,
  buildMcpClientConfig,
  generateMcpToken,
  normalizeMcpPort,
  normalizeVaultSubdir,
} from '../src/utils/mcp-protocol';
import { estimateMarkdownStats, formatTokenCount } from '../src/core/export-options';
import { FrameParser, OPCODE, encodeClientFrame, encodeServerFrame } from '../mcp/ws-frame';
import { createWsBridgeServer } from '../mcp/ws-bridge';
import { createMcpServer } from '../mcp/server';
import { saveMarkdownToDisk } from '../mcp/file-writer';
import { convertArxivHtml } from '../mcp/html-converter';
import {
  buildAbstractFallbackMarkdown,
  createMcpBridge,
  extractPaperIdFromInput,
} from '../src/background/mcp-bridge';

describe('MCP Bridge protocol, offline converter, file writer, and loopback WS end-to-end', () => {
  test('enforces loopback-only WS URL, port range, token format, and client config', () => {
    expect(DEFAULT_MCP_PORT).toBe(17390);
    expect(normalizeMcpPort('').port).toBe(17390);
    expect(normalizeMcpPort('18001').port).toBe(18001);
    expect(normalizeMcpPort('80').error).toBe('range');
    expect(normalizeMcpPort('abc').error).toBe('invalid');
    expect(buildLoopbackWsUrl(18001)).toBe('ws://127.0.0.1:18001');

    const token = generateMcpToken();
    expect(token).toMatch(/^[0-9a-f]{32}$/);

    const cfg = JSON.parse(buildMcpClientConfig({ port: 18001, token }));
    expect(cfg.mcpServers['arxiv-md'].env.ARXIV_MD_PORT).toBe('18001');
    expect(cfg.mcpServers['arxiv-md'].env.ARXIV_MD_TOKEN).toBe(token);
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

  test('decodes RFC 6455 WebSocket frames across 7/16/64-bit lengths and control frames', () => {
    const parser = new FrameParser();
    const small = 'hello world';
    const med = 'x'.repeat(500);
    const large = 'L'.repeat(70000);
    const combined = Buffer.concat([
      encodeClientFrame(OPCODE.TEXT, small),
      encodeClientFrame(OPCODE.TEXT, med),
      encodeClientFrame(OPCODE.TEXT, large),
      encodeServerFrame(OPCODE.PING, 'hb'),
    ]);
    const frames = parser.push(combined);
    expect(frames).toHaveLength(4);
    expect(frames[0].payload.toString('utf8')).toBe(small);
    expect(frames[1].payload.toString('utf8')).toBe(med);
    expect(frames[2].payload.toString('utf8')).toBe(large);
    expect(frames[3].opcode).toBe(OPCODE.PING);
  });

  test('converts arXiv/ar5iv HTML offline using the extension pipeline via linkedom', () => {
    const converted = convertArxivHtml({
      html: `
        <article class="ltx_document">
          <h1 class="ltx_title ltx_title_document">Attention Is All You Need</h1>
          <div class="ltx_authors"><span class="ltx_personname">Ashish Vaswani</span></div>
          <section class="ltx_section">
            <h2 class="ltx_title ltx_title_section">1 Introduction</h2>
            <p class="ltx_p">Self-attention computes <math alttext="\\text{softmax}(QK^T/\\sqrt{d_k})V"><mi>x</mi></math> efficiently.</p>
          </section>
        </article>
      `,
      url: 'https://arxiv.org/html/1706.03762',
      year: '2017',
      frontMatterStyle: 'obsidian',
      customTags: 'transformers',
    });

    expect(converted.title).toBe('Attention Is All You Need');
    expect(converted.arxivId).toBe('1706.03762');
    expect(converted.authors).toContain('Ashish Vaswani');
    expect(converted.content).toContain('source: "arxiv"');
    expect(converted.content).toContain('"transformers"');
    expect(converted.content).toContain('Introduction');
    expect(converted.content).toContain('softmax');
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

  test('runs full end-to-end loopback WebSocket bridge + MCP JSON-RPC 2.0 + disk writer', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'arxiv-md-mcp-test-'));
    const token = generateMcpToken();
    const wsServer = createWsBridgeServer({ port: 0, token, requestTimeoutMs: 5000 });
    let extBridge = null;

    try {
      // Safe file writer path-traversal protection + overwrite=false
      const saved1 = await saveMarkdownToDisk({
        outputDir: tmpDir,
        filename: '../../escape_attempt.md',
        content: '# Paper 1\n',
        overwrite: true,
      });
      expect(path.dirname(saved1.markdownPath)).toBe(tmpDir);
      expect(path.basename(saved1.markdownPath)).toBe('escape_attempt.md');

      const saved2 = await saveMarkdownToDisk({
        outputDir: tmpDir,
        filename: 'escape_attempt.md',
        content: '# Paper 2\n',
        overwrite: false,
      });
      expect(path.basename(saved2.markdownPath)).toBe('escape_attempt_1.md');

      const addr = await wsServer.start();
      expect(addr.host).toBe('127.0.0.1');

      const fakeTabs = {
        query: async (q) => {
          if (q.active) return [{ id: 101, url: 'https://arxiv.org/abs/2301.07041', title: '[2301.07041] Sample Paper' }];
          return [];
        },
        sendMessage: async () => ({ ok: true }),
        remove: async () => {},
      };

      extBridge = createMcpBridge({
        tabs: fakeTabs,
        storage: { local: { get: async () => ({ mcpEnabled: true, mcpPort: addr.port, mcpToken: token }) } },
        runtime: { getManifest: () => ({ version: '1.4.2' }) },
        exportPaperFn: async ({ arxivId, url, options }) => ({
          filename: options.filenameTemplate ? `${arxivId}_Sample_Paper.md` : 'Sample_Paper.md',
          title: 'Sample Paper',
          authors: ['Ada Lovelace'],
          year: '2023',
          arxivId,
          url: url || `https://arxiv.org/abs/${arxivId}`,
          source: 'arxiv-html',
          content: `---\ntitle: Sample Paper\narxiv_id: ${arxivId}\n---\n\n# Sample Paper\n\nBody text.\n`,
        }),
        WebSocketImpl: globalThis.WebSocket,
        heartbeatMs: 60000,
      });

      await extBridge.start();

      const deadline = Date.now() + 3000;
      while ((!wsServer.isConnected() || extBridge.getStatus().state !== 'connected') && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(wsServer.isConnected()).toBe(true);
      expect(extBridge.getStatus().state).toBe('connected');

      const mcp = createMcpServer({ bridge: wsServer });

      // initialize & tools/list
      const initRes = await mcp.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
      expect(initRes.result.serverInfo.name).toBe('arxiv-md-mcp');

      const listRes = await mcp.handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      expect(listRes.result.tools.map((t) => t.name)).toEqual([
        'arxiv_save_paper',
        'arxiv_read_paper',
        'arxiv_save_active_tab',
        'arxiv_convert_html',
        'arxiv_batch_save',
        'arxiv_bridge_status',
      ]);

      const statusRes = await mcp.handleJsonRpc({
        jsonrpc: '2.0',
        id: 21,
        method: 'tools/call',
        params: { name: 'arxiv_bridge_status', arguments: {} },
      });
      const statusPayload = JSON.parse(statusRes.result.content[0].text);
      expect(statusPayload.connected).toBe(true);
      expect(statusPayload.service).toBe('arxiv-md-mcp-bridge');

      const batchRes = await mcp.handleJsonRpc({
        jsonrpc: '2.0',
        id: 22,
        method: 'tools/call',
        params: {
          name: 'arxiv_batch_save',
          arguments: {
            papers: ['1706.03762', 'invalid-paper-id'],
            output_dir: path.join(tmpDir, 'batch-out'),
          },
        },
      });
      const batchSummary = JSON.parse(batchRes.result.content[0].text);
      expect(batchSummary.total).toBe(2);
      expect(batchSummary.succeeded).toBe(1);
      expect(batchSummary.failed).toBe(1);
      expect(batchSummary.total_estimated_tokens).toBeGreaterThan(0);

      // arxiv_save_paper
      const saveRes = await mcp.handleJsonRpc({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'arxiv_save_paper',
          arguments: {
            paper: '2301.07041',
            output_dir: path.join(tmpDir, 'papers'),
            filename_template: '{id}_{title}',
          },
        },
      });
      expect(saveRes.result.isError).toBeUndefined();
      const summary = JSON.parse(saveRes.result.content[0].text);
      expect(summary.saved).toBe(true);
      expect(summary.arxiv_id).toBe('2301.07041');
      const written = await fs.readFile(summary.markdown_path, 'utf8');
      expect(written).toContain('# Sample Paper');

      // arxiv_read_paper
      const readRes = await mcp.handleJsonRpc({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'arxiv_read_paper',
          arguments: { paper: 'https://arxiv.org/abs/1706.03762' },
        },
      });
      expect(readRes.result.isError).toBeUndefined();
      expect(readRes.result.content[0].text).toContain('arxiv_id: 1706.03762');

      // arxiv_save_active_tab (read-only mode)
      const activeRes = await mcp.handleJsonRpc({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'arxiv_save_active_tab', arguments: {} },
      });
      expect(activeRes.result.isError).toBeUndefined();
      expect(activeRes.result.content[0].text).toContain('arxiv_id: 2301.07041');

      // arxiv_convert_html (offline)
      const htmlRes = await mcp.handleJsonRpc({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'arxiv_convert_html',
          arguments: {
            html: '<article class="ltx_document"><h1 class="ltx_title">Offline Paper</h1><p class="ltx_p">Hello world</p></article>',
            arxiv_id: '2401.00001',
          },
        },
      });
      expect(htmlRes.result.isError).toBeUndefined();
      expect(htmlRes.result.content[0].text).toContain('Hello world');
    } finally {
      if (extBridge) extBridge.stop();
      await wsServer.stop();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  test('Direct Vault Save via WS bridge writes Markdown safely and blocks path traversal', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'arxiv-md-vault-test-'));
    const vaultRoot = path.join(tmpDir, 'ResearchVault');
    const token = generateMcpToken();
    const wsServer = createWsBridgeServer({ port: 0, token, vaultDir: vaultRoot, requestTimeoutMs: 5000 });
    let extBridge = null;

    try {
      const addr = await wsServer.start();
      extBridge = createMcpBridge({
        storage: { local: { get: async () => ({ mcpEnabled: true, mcpPort: addr.port, mcpToken: token }) } },
        runtime: { getManifest: () => ({ version: '1.4.2' }) },
        WebSocketImpl: globalThis.WebSocket,
        heartbeatMs: 60000,
      });

      await extBridge.start();
      const deadline = Date.now() + 3000;
      while ((!wsServer.isConnected() || extBridge.getStatus().state !== 'connected') && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(extBridge.getStatus().vaultEnabled).toBe(true);
      expect(extBridge.getStatus().vaultDirName).toBe('ResearchVault');

      const saved = await extBridge.saveToVault({
        filename: 'Vaswani2017-Attention.md',
        content: '# Attention Is All You Need\n',
        subdir: '../../Papers/arXiv',
      });
      expect(saved.vaultDirName).toBe('ResearchVault');
      expect(saved.markdownPath.startsWith(vaultRoot + path.sep)).toBe(true);
      expect(saved.relativePath).toBe(path.join('Papers', 'arXiv', 'Vaswani2017-Attention.md'));
      expect(await fs.readFile(saved.markdownPath, 'utf8')).toContain('# Attention Is All You Need');
    } finally {
      if (extBridge) extBridge.stop();
      await wsServer.stop();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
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

    // Verify configured mcpVaultSubdir default is applied when saveToVault omits subdir
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'arxiv-md-subdir-test-'));
    const vaultRoot = path.join(tmpDir, 'MyVault');
    const token = generateMcpToken();
    const wsServer = createWsBridgeServer({ port: 0, token, vaultDir: vaultRoot, requestTimeoutMs: 5000 });
    let ext = null;
    try {
      const addr = await wsServer.start();
      ext = createMcpBridge({
        storage: {
          local: {
            get: async () => ({ mcpEnabled: true, mcpPort: addr.port, mcpToken: token, mcpVaultSubdir: 'Papers/arXiv' }),
          },
        },
        runtime: { getManifest: () => ({ version: '1.5.1' }) },
        WebSocketImpl: globalThis.WebSocket,
        heartbeatMs: 60000,
      });
      await ext.start();
      const deadline = Date.now() + 3000;
      while ((!wsServer.isConnected() || ext.getStatus().state !== 'connected') && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(ext.getStatus().vaultSubdir).toBe('Papers/arXiv');
      const res = await ext.saveToVault({ filename: 'paper.md', content: '# Paper Body\n' });
      expect(res.relativePath).toBe(path.join('Papers', 'arXiv', 'paper.md'));
      expect(res.estimatedTokens).toBeGreaterThan(0);
    } finally {
      if (ext) ext.stop();
      await wsServer.stop();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
