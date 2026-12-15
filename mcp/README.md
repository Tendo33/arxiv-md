# arXiv to Markdown MCP Server

> [!TIP]
> **Recommended: [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp).** `npx -y to-md-mcp` serves the arXiv, Zhihu, and Journal extensions from one MCP entry with no clone. Run `npx to-md-mcp init`, then paste its token into Settings → Agent / MCP Bridge → Pairing Token. The standalone server below still works.

Let Claude Code, Cursor, Claude Desktop, and other AI agents directly read or save arXiv papers as clean Markdown (LaTeX math, tables, references, and YAML Front Matter intact) through the local **arXiv to Markdown** browser extension — or convert raw arXiv/ar5iv HTML completely offline.

## How It Works

```
AI Agent (Claude Code / Cursor / Claude Desktop)
    ↕ MCP (JSON-RPC 2.0 over stdio)
Local MCP Server (`node mcp/bin.js`)
    ↕ Local WebSocket (`ws://127.0.0.1:17390` + Pairing Token)
Chrome / Firefox Extension (`arXiv to Markdown`)
    ↕ Official arXiv HTML / ar5iv conversion + metadata API
Direct Markdown output or disk write (`*.md`)
```

- **Zero additional browser permissions**: No `nativeMessaging` or extra host permissions. Disabled by default; connects only to `127.0.0.1` when enabled in Settings.
- **Local-only privacy**: Binds strictly to `127.0.0.1`, validates extension Origin and timing-safe Pairing Token.

## Quick Setup

### Option A: Recommended — Unified `to-md-mcp` (zero clone, 1 config for all 3 extensions)

Use [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) to route `arxiv-md` (17390), `zhihu-md` (17389), and `journal-md` (17391) in a single MCP server:

```bash
npx to-md-mcp init
```

Then add one entry to Claude Code, Cursor, or Claude Desktop:

```json
{
  "mcpServers": {
    "to-md": {
      "command": "npx",
      "args": ["-y", "to-md-mcp"]
    }
  }
}
```

### Option B: Standalone `mcp/bin.js` from this repo

1. Open the extension's **Settings → Agent / MCP**.
2. Toggle **Enable local MCP bridge**, note the port (default `17390`) and auto-generated Pairing Token (or click **Copy config**).
3. Add the snippet to your MCP client config (`.mcp.json`, `~/.cursor/mcp.json`, or `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "arxiv-md": {
      "command": "node",
      "args": ["/absolute/path/to/arxiv-md/mcp/bin.js"],
      "env": {
        "ARXIV_MD_PORT": "17390",
        "ARXIV_MD_TOKEN": "<PASTE_TOKEN_FROM_SETTINGS>"
      }
    }
  }
}
```

Or print a ready-to-paste config with the resolved absolute path:

```bash
node mcp/bin.js --print-config --token <YOUR_TOKEN>
```

## Available MCP Tools

| Tool | Description | Requires Extension |
| --- | --- | --- |
| `arxiv_save_paper` | Fetch an arXiv paper by URL or ID (e.g. `1706.03762`) and save clean Markdown to `output_dir` | Yes |
| `arxiv_read_paper` | Fetch an arXiv paper by URL or ID and return Markdown directly to the agent | Yes |
| `arxiv_save_active_tab` | Read or save the arXiv paper currently open in the user's active browser tab | Yes |
| `arxiv_convert_html` | Convert raw arXiv / ar5iv HTML offline using arXiv to Markdown's own converter (`linkedom` + Turndown), optionally saving to `output_dir` | No (works offline) |
