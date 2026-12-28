// 1.2.2（Simon 决定）：Chrome / Firefox 包里 DNR 和 PaddleOCR 域名都是安装时必需权限 →
// 设置页不再有授权 / 撤销入口，也不调用 permissions API；core 不再提供 permissions 模块
import fs from 'fs';
import path from 'path';
import { paddleocrProvider } from '@pdf-core/providers/paddleocr';

const root = path.join(__dirname, '..');

test('core 没有 permissions 模块，provider 不再声明 optionalPermissions / permissionMode', () => {
  expect(fs.existsSync(path.join(root, 'packages/pdf-parse-core/src/permissions.js'))).toBe(false);
  expect(fs.readFileSync(path.join(root, 'packages/pdf-parse-core/src/index.js'), 'utf8')).not.toMatch(/permissions/);
  expect(paddleocrProvider).not.toHaveProperty('optionalPermissions');
  expect(paddleocrProvider.permissionMode).toBeUndefined();
});


