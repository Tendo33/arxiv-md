/**
 * arXiv to Markdown Model Context Protocol (MCP) Server
 *
 * Implements JSON-RPC 2.0 over stdio (MCP spec 2024-11-05) so Claude Code,
 * Cursor, Claude Desktop, and other AI agents can directly read and save
 * arXiv papers via the local browser extension bridge or offline HTML converter.
 */

import { saveMarkdownToDisk } from './file-writer.js';
import { convertArxivHtml } from './html-converter.js';

export const MCP_SPEC_VERSION = '2024-11-05';
export const SERVER_INFO = Object.freeze({
  name: 'arxiv-md-mcp',
  version: '1.4.2',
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
        overwrite: { type: 'boolean', description: 'Overwrite existing file if present (default: true)' },
      },
      required: ['html'],
    },
  },
];

function extractBridgeOptions(args = {}) {
  const options = {};
  if (args.filename_template) options.filenameTemplate = args.filename_template;
  if (args.front_matter_style) options.frontMatterStyle = args.front_matter_style;
  if (args.custom_tags != null) options.customTags = args.custom_tags;
  if (args.include_metadata != null) options.includeMetadata = Boolean(args.include_metadata);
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
            }, null, 2),
          }],
        };
      }
      return {
        content: [{ type: 'text', text: converted.content }],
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
    input.setEncoding('utf8');
    input.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          output.write(JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error' },
          }) + '\n');
          continue;
        }
        handleJsonRpc(parsed).then((response) => {
          if (response) output.write(JSON.stringify(response) + '\n');
        });
      }
    });
  }

  return {
    handleJsonRpc,
    executeTool,
    attachStdio,
  };
}
