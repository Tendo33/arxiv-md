import { MCP_IDENTITY } from '../src/utils/mcp-identity.js';
import {
  CLOSE_CODE_TOKEN_MISMATCH,
  VAULT_SAVE_TIMEOUT_MS,
  createMcpConnection,
} from '../src/utils/mcp-connection.js';

class FakeSocket {
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    FakeSocket.instances.push(this);
  }

  send(data) { this.sent.push(JSON.parse(data)); }

  close() { this.readyState = 3; }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
}

async function connected({ vaultEnabled = true, runtime = {} } = {}) {
  const connection = createMcpConnection({
    handleRpc: async () => ({}),
    logger: {},
    storage: null,
    runtime: { getManifest: () => ({ version: '9.9.9' }), ...runtime },
    WebSocketImpl: FakeSocket,
  });
  await connection.applyConfig({ mcpEnabled: true, mcpToken: 'a'.repeat(32) });
  const socket = FakeSocket.instances.at(-1);
  socket.open();
  socket.receive({ type: 'welcome', vaultEnabled });
  return { connection, socket };
}

describe('shared mcp-connection', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('announces this extension identity in the hello handshake', async () => {
    const { connection, socket } = await connected();
    expect(socket.url).toBe(`ws://127.0.0.1:${MCP_IDENTITY.defaultPort}`);
    expect(socket.sent[0]).toMatchObject({
      type: 'hello',
      extensionVersion: '9.9.9',
      capabilities: [...MCP_IDENTITY.capabilities],
    });
    expect(connection.getStatus().state).toBe('connected');
    connection.stop();
  });

  test('vault save forwards images and defaults filename, subdir and imageDir', async () => {
    const { connection, socket } = await connected();
    const images = [{ filename: 'fig1.png', base64: 'AAAA' }];
    const pending = connection.saveToVault({ content: '# Hi', images });
    const msg = socket.sent.at(-1);
    expect(msg).toMatchObject({
      type: 'vault_save',
      filename: MCP_IDENTITY.defaultFilename,
      content: '# Hi',
      images,
      imageDir: 'images',
      subdir: '',
      overwrite: false,
    });
    socket.receive({ type: 'vault_save_result', id: msg.id, ok: true, result: { markdownPath: '/v/a.md' } });
    await expect(pending).resolves.toEqual({ markdownPath: '/v/a.md' });
    connection.stop();
  });

  test('vault save sends split files without a single-file body', async () => {
    const { connection, socket } = await connected();
    const files = [{ filename: '01.md', content: 'a' }];
    connection.saveToVault({ subdir: 'Notes/Series', files }).catch(() => {});
    const msg = socket.sent.at(-1);
    expect(msg).toMatchObject({ files, subdir: 'Notes/Series', imageDir: 'images', overwrite: false });
    expect(msg).not.toHaveProperty('filename');
    connection.stop();
  });

  test('an empty split-file list falls back to a single-file save', async () => {
    const { connection, socket } = await connected();
    connection.saveToVault({ files: [], content: 'body' }).catch(() => {});
    const msg = socket.sent.at(-1);
    expect(msg).not.toHaveProperty('files');
    expect(msg).toMatchObject({ filename: MCP_IDENTITY.defaultFilename, content: 'body' });
    connection.stop();
  });

  test('vault save times out after 60 seconds by default', async () => {
    expect(VAULT_SAVE_TIMEOUT_MS).toBe(60000);
    const { connection } = await connected();
    const pending = connection.saveToVault({ content: 'x' });
    const settled = jest.fn();
    pending.then(settled, settled);
    jest.advanceTimersByTime(VAULT_SAVE_TIMEOUT_MS - 1);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await expect(pending).rejects.toThrow('Vault save timed out after 60000ms');
    connection.stop();
  });

  test('a rejected token asks to be paired once, then stops until the user acts', async () => {
    const { connection, socket } = await connected();
    socket.onclose({ code: CLOSE_CODE_TOKEN_MISMATCH });
    expect(FakeSocket.instances).toHaveLength(2);
    const pairSocket = FakeSocket.instances[1];
    pairSocket.open();
    expect(pairSocket.sent[0]).toMatchObject({ type: 'pair_request', code: expect.stringMatching(/^\d{6}$/) });
    expect(connection.getStatus()).toMatchObject({ state: 'error', errorCode: 'token_mismatch', pairing: { code: pairSocket.sent[0].code } });
    // An older server does not know pair_request and rejects it the same way.
    pairSocket.onclose({ code: CLOSE_CODE_TOKEN_MISMATCH });
    expect(connection.getStatus()).toMatchObject({ state: 'error', errorCode: 'token_mismatch', pairing: null });
    jest.advanceTimersByTime(60000);
    expect(FakeSocket.instances).toHaveLength(2);
    connection.stop();
  });

  // Firefox closes an idle background page after 30 s; only extension API calls count as activity, WebSocket traffic does not
  test('the heartbeat also calls an extension API, and stops with the connection', async () => {
    const getPlatformInfo = jest.fn(async () => ({}));
    const { connection, socket } = await connected({ runtime: { getPlatformInfo } });
    jest.advanceTimersByTime(20000);
    socket.receive({ type: 'pong' });
    jest.advanceTimersByTime(20000);
    expect(getPlatformInfo).toHaveBeenCalledTimes(2);
    connection.stop();
    jest.advanceTimersByTime(60000);
    expect(getPlatformInfo).toHaveBeenCalledTimes(2);
  });

  test('other disconnects schedule a reconnect', async () => {
    const { connection, socket } = await connected();
    socket.onclose({ code: 1006 });
    jest.advanceTimersByTime(500);
    expect(FakeSocket.instances).toHaveLength(2);
    connection.stop();
  });
});
