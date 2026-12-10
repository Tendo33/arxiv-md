/**
 * arXiv to Markdown Model Context Protocol (MCP) Server
 *
 * Implements JSON-RPC 2.0 over stdio (MCP spec 2024-11-05) so Claude Code,
 * Cursor, Claude Desktop, and other AI agents can directly read and save
 * arXiv papers via the local browser extension bridge or offline HTML converter.
 */

import { saveMarkdownToDisk } from './file-writer.js';
import { convertArxivHtml } from './html-converter.js';
import { estimateMarkdownStats } from '../src/core/export-options.js';

export const MCP_SPEC_VERSION = '2024-11-05';
export const SERVER_INFO = Object.freeze({
  name: 'arxiv-md-mcp',
  version: '1.5.1',
});

export const MCP_TOOLS = [
  {
    name: 'arxiv_save_paper',
    description: 'Fetch an arXiv paper by URL or arXiv ID (e.g. 1706.03762 or https://arxiv.org/abs/1706.03762) through the local arXiv to Markdown browser extension and save clean Markdown (with LaTeX math, tables, references, and YAML Front Matter) to output_dir.',
    inputSchema: {
      type: 'object',
      properties: {
        paper: { type: 'string', description: 'arXiv paper URL or paper ID (e.g. 2301.07041, https://arxiv.org/abs/2301.07041, https://arxiv.org/pdf/2301.07041.pdf)' },
        output_dir: { type: 'string', description: 'Local directory where the .md file will be written' },
        filename_template: { type: 'string', description: 'Optional filename template using {title}, {id}, {author}, {date}' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset: standard or obsidian' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        include_metadata: { type: 'boolean', description: 'Include YAML Front Matter metadata block (default: true)' },
        append_bibtex: { type: 'boolean', description: 'Append a ## BibTeX citation block at the end of Markdown (default: false)' },
        overwrite: { type: 'boolean', description: 'Overwrite existing file if present (default: true)' },
      },
      required: ['paper', 'output_dir'],
    },
  },
  {
    name: 'arxiv_read_paper',
    description: 'Fetch an arXiv paper by URL or arXiv ID through the local arXiv to Markdown browser extension and return its clean Markdown content directly to the agent without writing to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        paper: { type: 'string', description: 'arXiv paper URL or paper ID (e.g. 2301.07041 or https://arxiv.org/abs/2301.07041)' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset: standard or obsidian' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        include_metadata: { type: 'boolean', description: 'Include YAML Front Matter metadata block (default: true)' },
        append_bibtex: { type: 'boolean', description: 'Append a ## BibTeX citation block at the end of Markdown (default: false)' },
      },
      required: ['paper'],
    },
  },
  {
    name: 'arxiv_save_active_tab',
    description: 'Read or save the arXiv paper currently open in the user\'s active browser tab. If output_dir is provided, writes the Markdown file to disk; otherwise returns the Markdown content directly.',
    inputSchema: {
      type: 'object',
      properties: {
        output_dir: { type: 'string', description: 'Optional local directory to save the exported Markdown file' },
        filename_template: { type: 'string', description: 'Optional filename template using {title}, {id}, {author}, {date}' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset: standard or obsidian' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        include_metadata: { type: 'boolean', description: 'Include YAML Front Matter metadata block (default: true)' },
        append_bibtex: { type: 'boolean', description: 'Append a ## BibTeX citation block at the end of Markdown (default: false)' },
        overwrite: { type: 'boolean', description: 'Overwrite existing file if present (default: true)' },
      },
    },
  },
  {
    name: 'arxiv_convert_html',
    description: 'Convert raw arXiv / ar5iv HTML offline using arXiv to Markdown\'s own LaTeXML & Turndown pipeline (LaTeX math, tables, references, Front Matter). Works even without the browser extension connected. Optionally writes to output_dir.',
    inputSchema: {
      type: 'object',
      properties: {
        html: { type: 'string', description: 'Raw HTML content of an arXiv HTML or ar5iv paper page' },
        url: { type: 'string', description: 'Optional source arXiv/ar5iv URL (resolves relative figure paths and populates Front Matter)' },
        arxiv_id: { type: 'string', description: 'Optional arXiv ID (e.g. 2301.07041)' },
        title: { type: 'string', description: 'Optional override title' },
        authors: { type: 'string', description: 'Optional comma-separated authors' },
        year: { type: 'string', description: 'Optional publication year' },
        output_dir: { type: 'string', description: 'Optional local directory to save the converted Markdown file' },
        filename_template: { type: 'string', description: 'Optional filename template using {title}, {id}, {author}, {date}' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset: standard or obsidian' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        include_metadata: { type: 'boolean', description: 'Include YAML Front Matter metadata block (default: true)' },
        append_bibtex: { type: 'boolean', description: 'Append a ## BibTeX citation block at the end of Markdown (default: false)' },
        overwrite: { type: 'boolean', description: 'Overwrite existing file if present (default: true)' },
      },
      required: ['html'],
    },
  },
  {
    name: 'arxiv_batch_save',
    description: 'Fetch and save multiple arXiv papers (by ID or URL) to output_dir with bounded concurrency and per-paper error isolation.',
    inputSchema: {
      type: 'object',
      properties: {
        papers: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of arXiv paper IDs or URLs (max 25 per call)',
        },
        output_dir: { type: 'string', description: 'Local directory where the .md files will be written' },
        concurrency: { type: 'integer', description: 'Parallel fetches (1-4, default: 2)' },
        filename_template: { type: 'string', description: 'Optional filename template using {title}, {id}, {author}, {date}, {year}, {citekey}' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset: standard or obsidian' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        include_metadata: { type: 'boolean', description: 'Include YAML Front Matter metadata block (default: true)' },
        append_bibtex: { type: 'boolean', description: 'Append a ## BibTeX citation block at the end of Markdown (default: false)' },
        overwrite: { type: 'boolean', description: 'Overwrite existing files if present (default: true)' },
      },
      required: ['papers', 'output_dir'],
    },
  },
  {
    name: 'arxiv_bridge_status',
    description: 'Inspect the local arXiv to Markdown browser extension bridge status, connected extension version, capabilities, and Direct Vault Save state.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

function extractBridgeOptions(args = {}) {
  const options = {};
  if (args.filename_template) options.filenameTemplate = args.filename_template;
  if (args.front_matter_style) options.frontMatterStyle = args.front_matter_style;
  if (args.custom_tags != null) options.customTags = args.custom_tags;
  if (args.include_metadata != null) options.includeMetadata = Boolean(args.include_metadata);
  if (args.append_bibtex != null) options.appendBibtex = Boolean(args.append_bibtex);
  return options;
}

/**
 * Create an MCP JSON-RPC request handler wired to a WebSocket bridge instance.
 */
export function createMcpServer({ bridge }) {
  async function executeTool(name, args = {}) {
    if (name === 'arxiv_save_paper') {
      const paper = args.paper || args.url || args.arxiv_id || '';
      const exported = await bridge.call('export_paper', {
        paper,
        options: extractBridgeOptions(args),
      });
      const saved = await saveMarkdownToDisk({
        outputDir: args.output_dir,
        filename: exported.filename,
        content: exported.content,
        overwrite: args.overwrite !== false,
      });
      const stats = estimateMarkdownStats(exported.content);
      const summary = {
        saved: true,
        markdown_path: saved.markdownPath,
        arxiv_id: exported.arxivId || '',
        title: exported.title || '',
        authors: exported.authors || [],
        year: exported.year || '',
        source: exported.source || '',
        url: exported.url || '',
        characters: exported.content.length,
        estimated_tokens: stats.estimatedTokens,
        reading_minutes: stats.readingMinutes,
        incomplete: Boolean(exported.incomplete),
        partial: exported.partial || null,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
      };
    }

    if (name === 'arxiv_read_paper') {
      const paper = args.paper || args.url || args.arxiv_id || '';
      const exported = await bridge.call('export_paper', {
        paper,
        options: extractBridgeOptions(args),
      });
      return {
        content: [{ type: 'text', text: exported.content }],
      };
    }

    if (name === 'arxiv_save_active_tab') {
      const exported = await bridge.call('export_active_tab', {
        options: extractBridgeOptions(args),
      });
      if (args.output_dir) {
        const saved = await saveMarkdownToDisk({
          outputDir: args.output_dir,
          filename: exported.filename,
          content: exported.content,
          overwrite: args.overwrite !== false,
        });
        const stats = estimateMarkdownStats(exported.content);
        const summary = {
          saved: true,
          markdown_path: saved.markdownPath,
          arxiv_id: exported.arxivId || '',
          title: exported.title || '',
          authors: exported.authors || [],
          year: exported.year || '',
          source: exported.source || '',
          url: exported.url || '',
          characters: exported.content.length,
          estimated_tokens: stats.estimatedTokens,
          reading_minutes: stats.readingMinutes,
          incomplete: Boolean(exported.incomplete),
          partial: exported.partial || null,
        };
        return {
          content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
        };
      }
      return {
        content: [{ type: 'text', text: exported.content }],
      };
    }

    if (name === 'arxiv_convert_html') {
      const converted = convertArxivHtml({
        html: args.html,
        url: args.url,
        arxivId: args.arxiv_id,
        title: args.title,
        authors: args.authors,
        year: args.year,
        includeMetadata: args.include_metadata !== false,
        frontMatterStyle: args.front_matter_style,
        customTags: args.custom_tags,
        filenameTemplate: args.filename_template,
      });
      if (args.output_dir) {
        const saved = await saveMarkdownToDisk({
          outputDir: args.output_dir,
          filename: converted.filename,
          content: converted.content,
          overwrite: args.overwrite !== false,
        });
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              saved: true,
              markdown_path: saved.markdownPath,
              arxiv_id: converted.arxivId,
              title: converted.title,
              authors: converted.authors,
              characters: converted.content.length,
              estimated_tokens: saved.estimatedTokens,
              reading_minutes: saved.readingMinutes,
            }, null, 2),
          }],
        };
      }
      return {
        content: [{ type: 'text', text: converted.content }],
      };
    }

    if (name === 'arxiv_batch_save') {
      const list = Array.isArray(args.papers) ? args.papers.filter(Boolean).slice(0, 25) : [];
      if (!list.length) throw new Error('papers must be a non-empty array of arXiv IDs or URLs');
      if (!args.output_dir) throw new Error('output_dir is required');
      const concurrency = Math.max(1, Math.min(4, Number(args.concurrency) || 2));
      const bridgeOpts = extractBridgeOptions(args);
      const results = new Array(list.length);
      let cursor = 0;

      const worker = async () => {
        while (cursor < list.length) {
          const idx = cursor++;
          const paper = String(list[idx]);
          try {
            const exported = await bridge.call('export_paper', { paper, options: bridgeOpts });
            const saved = await saveMarkdownToDisk({
              outputDir: args.output_dir,
              filename: exported.filename,
              content: exported.content,
              overwrite: args.overwrite !== false,
            });
            results[idx] = {
              paper,
              ok: true,
              markdown_path: saved.markdownPath,
              arxiv_id: exported.arxivId || '',
              title: exported.title || '',
              characters: exported.content.length,
              estimated_tokens: saved.estimatedTokens,
              reading_minutes: saved.readingMinutes,
            };
          } catch (err) {
            results[idx] = {
              paper,
              ok: false,
              error: err?.message || String(err),
            };
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
      const succeeded = results.filter((r) => r.ok);
      const failed = results.filter((r) => !r.ok);
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            total: list.length,
            succeeded: succeeded.length,
            failed: failed.length,
            total_estimated_tokens: succeeded.reduce((acc, r) => acc + (r.estimated_tokens || 0), 0),
            results,
          }, null, 2),
        }],
      };
    }

    if (name === 'arxiv_bridge_status') {
      const status = typeof bridge.getStatus === 'function'
        ? bridge.getStatus()
        : {
          service: 'arxiv-md-mcp-bridge',
          connected: typeof bridge.isConnected === 'function' ? bridge.isConnected() : false,
          address: typeof bridge.getAddress === 'function' ? bridge.getAddress() : null,
          extension: typeof bridge.getExtensionInfo === 'function' ? bridge.getExtensionInfo() : null,
        };
      return {
        content: [{ type: 'text', text: JSON.stringify(status, null, 2) }],
      };
    }

    throw new Error(`Unknown tool: ${name}`);
  }

  async function handleJsonRpc(request) {
    if (!request || typeof request !== 'object') {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }
    const { id, method, params } = request;
    const isNotification = id === undefined;

    try {
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_SPEC_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        };
      }

      if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
        return null;
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: { tools: MCP_TOOLS },
        };
      }

      if (method === 'tools/call') {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        try {
          const result = await executeTool(toolName, toolArgs);
          return { jsonrpc: '2.0', id, result };
        } catch (toolErr) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: toolErr?.message || String(toolErr) }],
            },
          };
        }
      }

      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    } catch (err) {
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err?.message || 'Internal error' },
      };
    }
  }

  function attachStdio(input = process.stdin, output = process.stdout) {
    let buffer = '';
    const safeWrite = (obj) => {
      try {
        output.write(JSON.stringify(obj) + '\n');
      } catch { /* ignore broken pipe */ }
    };
    const processLine = (raw) => {
      const line = raw.trim();
      if (!line) return;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        safeWrite({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        });
        return;
      }
      handleJsonRpc(parsed)
        .then((response) => {
          if (response) safeWrite(response);
        })
        .catch(() => { /* never crash stdio loop */ });
    };
    input.setEncoding('utf8');
    input.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const raw = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        processLine(raw);
      }
    });
    input.on('end', () => {
      if (buffer.trim()) {
        const tail = buffer;
        buffer = '';
        processLine(tail);
      }
    });
  }

  return {
    handleJsonRpc,
    executeTool,
    attachStdio,
  };
}
