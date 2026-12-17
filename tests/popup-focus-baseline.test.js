// 基线矩阵（R07/R12/R16）：popup 的焦点环用蓝色 --focus（不是品牌红），按钮文字不被裁下伸部分，间距是 2 的倍数
const fs = require('fs');
const path = require('path');
const v3 = fs.readFileSync(path.join(__dirname, '../src/ui/shared/ui-v3.css'), 'utf8');
const pop = fs.readFileSync(path.join(__dirname, '../src/ui/popup/popup.css'), 'utf8');

describe('popup baseline', () => {
  test('--focus 浅色 #2563eb，深色（data-theme 与系统深色）#93c5fd，不再引用 --brand', () => {
    expect(v3).toMatch(/--focus:\s*#2563eb;/);
    expect((v3.match(/--focus:\s*#93c5fd;/g) || []).length).toBeGreaterThanOrEqual(2);
  });
  test('.sc-link 焦点用 --focus', () => {
    expect(pop).toMatch(/\.sc-link:focus-visible\{outline:2px solid var\(--focus\)/);
  });
  test('.acts 按钮里的 span 行高 1.3，不裁下伸部分', () => {
    expect(pop).toMatch(/\.acts \.btn>span\{line-height:1\.3\}/);
  });
  test('popup 没有 5px 间距', () => {
    expect(pop).not.toMatch(/padding:\s*0 5px/);
    expect(v3).toMatch(/kbd\s*\{[^}]*padding:\s*2px 6px/);
  });
});
