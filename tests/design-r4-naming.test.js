const fs = require('fs');
const path = require('path');
import { translations } from '@config/locales';
import { withShortcut } from '@utils/toolbar';

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('设计建议：统一叫「PDF 解析」，中文全角括号、英文半角括号', () => {
  test('界面文案与 README 不再出现「高质量」/ HQ', () => {
    for (const [k, v] of Object.entries(translations.zh)) if (typeof v === 'string') expect(`${k}=${v}`).not.toMatch(/高质量/);
    for (const [k, v] of Object.entries(translations.en)) if (typeof v === 'string') expect(`${k}=${v}`).not.toMatch(/\(HQ\)|high-quality/i);
    expect(read('README.md')).not.toMatch(/PDF 高质量解析/);
    expect(read('README_en.md')).not.toMatch(/\(HQ\)|high-quality/i);
  });
  test('括号：zh 全角、en 半角（后端标签、菜单快捷键、菜单后端）', () => {
    expect(withShortcut('导出', 'Alt+M')).toBe('导出（Alt+M）');
    expect(withShortcut('Export', 'Alt+M')).toBe('Export (Alt+M)');
    expect(withShortcut('Export', '')).toBe('Export');
    for (const v of Object.values(translations.zh)) if (typeof v === 'string' && /\{provider\}/.test(v)) expect(v).not.toMatch(/\(\{provider\}\)/);
  });
});

describe('设计建议：err_NETWORK 不提本轮隐藏的本地服务', () => {
  test('中英都不出现 local service / 本地服务', () => {
    expect(translations.en.err_NETWORK).toBe("Can’t reach {provider}. Check your connection");
    expect(translations.zh.err_NETWORK).toBe('连不上 {provider}，请检查网络');
  });
});
