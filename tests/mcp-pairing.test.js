/**
 * @jest-environment node
 */
// 配对 Token 可粘贴（与 `npx to-md-mcp init` 的共享 Token 对齐）+ 设置页给出统一 to-md-mcp 配置
import {
  DEFAULT_MCP_PORT,
  buildUnifiedMcpClientConfig,
  normalizeMcpToken,
  resolveMcpTokenInput,
} from '@utils/mcp-protocol';

describe('MCP pairing with to-md-mcp', () => {
  test('accepts pasted tokens and rejects malformed ones', () => {
    expect(normalizeMcpToken('  0123456789abcdef0123456789abcdef  ')).toEqual({ token: '0123456789abcdef0123456789abcdef', error: '' });
    expect(normalizeMcpToken('custom_Token-1234')).toEqual({ token: 'custom_Token-1234', error: '' });
    expect(normalizeMcpToken('').error).toBe('empty');
    expect(normalizeMcpToken('short').error).toBe('invalid');
    expect(normalizeMcpToken('has space in the middle 1234').error).toBe('invalid');
    expect(normalizeMcpToken('x'.repeat(129)).error).toBe('invalid');
  });

  test('resolves the token the settings page should store', () => {
    const pasted = 'abcdefabcdefabcdefabcdefabcdefab';
    expect(resolveMcpTokenInput({ raw: pasted })).toEqual({ token: pasted, invalid: false });
    expect(resolveMcpTokenInput({ raw: 'bad token' })).toEqual({ token: '', invalid: true });
    // 留空就保持留空：自己生成一把只会和服务端的对不上，应当走配对
    expect(resolveMcpTokenInput({ raw: '' })).toEqual({ token: '', invalid: false });
    const regen = resolveMcpTokenInput({ raw: pasted, regen: true });
    expect(regen.invalid).toBe(false);
    expect(regen.token).toMatch(/^[0-9a-f]{32}$/);
    expect(regen.token).not.toBe(pasted);
  });

  test('settings config snippet targets npx to-md-mcp with the shared token', () => {
    const token = 'abcdefabcdefabcdefabcdefabcdefab';
    expect(JSON.parse(buildUnifiedMcpClientConfig({ port: DEFAULT_MCP_PORT, token }))).toEqual({
      mcpServers: { 'to-md': { command: 'npx', args: ['-y', 'to-md-mcp'], env: { TO_MD_TOKEN: token } } },
    });
    const custom = JSON.parse(buildUnifiedMcpClientConfig({ port: 18001, token }));
    expect(custom.mcpServers['to-md'].env).toEqual({ TO_MD_TOKEN: token, ARXIV_MD_PORT: '18001' });
    expect(JSON.parse(buildUnifiedMcpClientConfig()).mcpServers['to-md'].env.TO_MD_TOKEN).toBe('<PASTE_TOKEN_FROM_SETTINGS>');
  });



});
