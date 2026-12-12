/**
 * Loopback-only WebSocket Bridge Server (MCP Server Side)
 *
 * Listens strictly on 127.0.0.1:<port>, authenticates the arXiv to Markdown Chrome/Firefox
 * extension using a shared pairing token, and dispatches RPC requests.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { DEFAULT_MCP_PORT, MCP_PROTOCOL_VERSION } from '../src/utils/mcp-protocol.js';
import { FrameParser, OPCODE, computeAcceptKey, encodeCloseFrame, encodeServerFrame } from './ws-frame.js';
import { saveMarkdownToDisk } from './file-writer.js';

function stripControlChars(str) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    if (str.charCodeAt(i) >= 32) out += str[i];
  }
  return out;
}

function resolveSafeVaultSubdir(vaultRoot, subdir) {
  if (!subdir || typeof subdir !== 'string') return vaultRoot;
  const parts = subdir
    .split(/[\\/]+/)
    .map((p) => stripControlChars(p.trim()).replace(/[<>:"|?*]/g, '_'))
    .filter((p) => p && p !== '.' && p !== '..');
  if (!parts.length) return vaultRoot;
  const target = path.resolve(vaultRoot, ...parts);
  if (target !== vaultRoot && !target.startsWith(vaultRoot + path.sep)) {
    throw new Error('Refusing to write outside configured vault_dir');
  }
  return target;
}

function timingSafeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // Non-browser clients / local test harnesses
  return /^(chrome-extension|moz-extension|extension):\/\//i.test(origin);
}

/**
 * Create a local WebSocket server that bridges MCP tools to the browser extension.
 */
export function createWsBridgeServer({
  port = DEFAULT_MCP_PORT,
  token = '',
  host = '127.0.0.1',
  vaultDir = '',
  requestTimeoutMs = 90000,
  logger = { info() {}, warn() {}, error() {} },
} = {}) {
  const resolvedVaultDir = vaultDir && typeof vaultDir === 'string' && vaultDir.trim()
    ? path.resolve(vaultDir.trim())
    : '';
  const vaultEnabled = Boolean(resolvedVaultDir);
  const vaultDirName = vaultEnabled ? (path.basename(resolvedVaultDir) || resolvedVaultDir) : '';
  let server = null;
  let activeSocket = null;
  let extensionInfo = null;
  let nextReqId = 1;
  const pending = new Map();

  async function handleVaultSave(msg) {
    if (!vaultEnabled) {
      throw new Error('Direct Vault Save is disabled on this MCP server. Start mcp/bin.js with --vault-dir or ARXIV_MD_VAULT_DIR.');
    }
    const targetDir = resolveSafeVaultSubdir(resolvedVaultDir, msg.subdir);
    const saved = await saveMarkdownToDisk({
      outputDir: targetDir,
      filename: msg.filename || 'arxiv-paper.md',
      content: msg.content || '',
      overwrite: Boolean(msg.overwrite),
    });
    const rel = path.relative(resolvedVaultDir, saved.markdownPath);
    return {
      markdownPath: saved.markdownPath,
      relativePath: rel,
      vaultDirName,
      estimatedTokens: saved.estimatedTokens,
    };
  }

  function sendJson(socket, obj) {
    if (!socket || socket.destroyed) return false;
    try {
      socket.write(encodeServerFrame(OPCODE.TEXT, JSON.stringify(obj)));
      return true;
    } catch {
      return false;
    }
  }

  function closeActive(code = 1000, reason = 'closing') {
    const sock = activeSocket;
    activeSocket = null;
    extensionInfo = null;
    if (sock && !sock.destroyed) {
      try { sock.write(encodeCloseFrame(code, reason)); } catch { /* ignore */ }
      try { sock.end(); } catch { /* ignore */ }
    }
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Browser extension disconnected before completing request'));
      pending.delete(id);
    }
  }

  function handleUpgrade(req, socket) {
    const origin = req.headers.origin || '';
    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();

    if (upgrade !== 'websocket' || !key) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!isAllowedOrigin(origin)) {
      logger.warn('Rejected non-extension WebSocket origin:', origin);
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = computeAcceptKey(key);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const parser = new FrameParser();
    let authed = false;

    const authTimer = setTimeout(() => {
      if (!authed && !socket.destroyed) {
        try { socket.write(encodeCloseFrame(4001, 'Auth timeout')); } catch { /* ignore */ }
        socket.destroy();
      }
    }, 5000);

    socket.on('data', (chunk) => {
      let frames;
      try {
        frames = parser.push(chunk);
      } catch (err) {
        logger.warn('WebSocket frame parse error:', err.message);
        try { socket.write(encodeCloseFrame(1009, err.message)); } catch { /* ignore */ }
        socket.destroy();
        return;
      }

      for (const frame of frames) {
        if (frame.opcode === OPCODE.CLOSE) {
          if (activeSocket === socket) closeActive(1000, 'client closed');
          else socket.destroy();
          return;
        }
        if (frame.opcode === OPCODE.PING) {
          if (!socket.destroyed) socket.write(encodeServerFrame(OPCODE.PONG, frame.payload));
          continue;
        }
        if (frame.opcode === OPCODE.PONG) continue;
        if (frame.opcode !== OPCODE.TEXT) continue;

        let msg;
        try {
          msg = JSON.parse(frame.payload.toString('utf8'));
        } catch {
          continue;
        }
        if (!msg || typeof msg !== 'object') continue;

        if (!authed) {
          if (msg.type === 'hello' && (!token || timingSafeEquals(msg.token, token))) {
            authed = true;
            clearTimeout(authTimer);
            if (activeSocket && activeSocket !== socket) {
              closeActive(1000, 'replaced by new connection');
            }
            activeSocket = socket;
            extensionInfo = {
              extensionVersion: msg.extensionVersion || 'unknown',
              capabilities: Array.isArray(msg.capabilities) ? msg.capabilities : [],
              connectedAt: Date.now(),
            };
            sendJson(socket, {
              type: 'welcome',
              serverVersion: MCP_PROTOCOL_VERSION,
              vaultEnabled,
              vaultDirName,
            });
            logger.info('arXiv to Markdown extension connected, v' + extensionInfo.extensionVersion);
          } else {
            clearTimeout(authTimer);
            logger.warn('Extension authentication failed (token mismatch)');
            try { socket.write(encodeCloseFrame(4001, 'Invalid pairing token')); } catch { /* ignore */ }
            socket.destroy();
            return;
          }
          continue;
        }

        if (msg.type === 'ping') {
          sendJson(socket, { type: 'pong', ts: msg.ts || Date.now() });
          continue;
        }
        if (msg.type === 'pong') continue;

        if (msg.type === 'vault_save' && msg.id != null) {
          handleVaultSave(msg)
            .then((result) => {
              sendJson(socket, { type: 'vault_save_result', id: msg.id, ok: true, result });
            })
            .catch((err) => {
              sendJson(socket, {
                type: 'vault_save_result',
                id: msg.id,
                ok: false,
                error: err?.message || 'Failed to save to vault',
              });
            });
          continue;
        }

        if (msg.type === 'response' && msg.id != null) {
          const entry = pending.get(msg.id);
          if (!entry) continue;
          clearTimeout(entry.timer);
          pending.delete(msg.id);
          if (msg.ok) {
            entry.resolve(msg.result);
          } else {
            const err = new Error(msg.error || 'Extension RPC failed');
            err.reason = msg.reason || 'unknown';
            entry.reject(err);
          }
        }
      }
    });

    const cleanup = () => {
      clearTimeout(authTimer);
      if (activeSocket === socket) {
        closeActive(1001, 'socket closed');
      }
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  async function start() {
    if (server) return getAddress();
    server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        service: 'arxiv-md-mcp-bridge',
        connected: isConnected(),
        vaultEnabled,
        vaultDirName,
        extension: extensionInfo,
      }));
    });
    server.requestTimeout = 15000;
    server.headersTimeout = 10000;
    server.on('upgrade', handleUpgrade);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
    return getAddress();
  }

  async function stop() {
    closeActive(1001, 'server shutting down');
    if (!server) return;
    const s = server;
    server = null;
    if (typeof s.closeAllConnections === 'function') s.closeAllConnections();
    await new Promise((resolve) => s.close(() => resolve()));
  }

  function getAddress() {
    if (!server) return null;
    const addr = server.address();
    return addr && typeof addr === 'object' ? { host: addr.address, port: addr.port } : null;
  }

  function isConnected() {
    return Boolean(activeSocket && !activeSocket.destroyed);
  }

  function getExtensionInfo() {
    return extensionInfo;
  }

  function getStatus() {
    return {
      service: 'arxiv-md-mcp-bridge',
      connected: isConnected(),
      address: getAddress(),
      vaultEnabled,
      vaultDirName,
      extension: extensionInfo,
    };
  }

  function call(method, params = {}, timeoutMs = requestTimeoutMs) {
    if (!activeSocket || activeSocket.destroyed) {
      return Promise.reject(new Error(
        'arXiv to Markdown browser extension is not connected. Open Chrome/Firefox, enable "Agent / MCP Bridge" in arXiv to Markdown Settings, and verify the port & pairing token match.',
      ));
    }
    const id = nextReqId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Extension request "${method}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      const sent = sendJson(activeSocket, { type: 'request', id, method, params });
      if (!sent) {
        clearTimeout(timer);
        pending.delete(id);
        reject(new Error('Failed to write request to browser extension socket'));
      }
    });
  }

  return {
    start,
    stop,
    call,
    isConnected,
    getAddress,
    getExtensionInfo,
    getStatus,
  };
}
