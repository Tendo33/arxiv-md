// 检查构建产物的 background 字段：Chrome/Edge 包不能有 background.scripts，Firefox 包必须有。
// 用法：node scripts/verify-dist.js [distDir] [--target=chrome|firefox]（默认 dist、chrome）
const fs = require('fs');
const path = require('path');
const { parseVerifyArgs, verifyBackground } = require('./manifest-target');

let target;
let dist;
try {
  ({ target, dist } = parseVerifyArgs(process.argv.slice(2)));
} catch (e) {
  console.error(`verify:dist 失败：${e.message}`);
  process.exit(1);
}
dist = path.resolve(dist);
const manifestPath = path.join(dist, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error(`verify:dist 失败：找不到 ${manifestPath}，请先构建`);
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const errors = verifyBackground(manifest, target);
if (target === 'chrome' && Array.isArray(manifest.permissions) && manifest.permissions.includes('offscreen')) {
  for (const rel of ['offscreen.html', 'offscreen.js', 'pdf-text.js']) {
    if (!fs.existsSync(path.join(dist, rel))) errors.push(`Chrome 产物声明了 offscreen 权限，但缺少 ${rel}`);
  }
}
const background = path.join(dist, 'background.js');
if (fs.existsSync(background) && /\.BUBBLING_PHASE\b/.test(fs.readFileSync(background, 'utf8'))) {
  errors.push('background.js 里仍是 linkedom 自己的 event-target.js：webpack.config.js 里的替换没有生效，长论文的转换会慢一倍');
}
if (errors.length) {
  console.error(`verify:dist 失败：background 有 ${errors.length} 个问题（target: ${target}）`);
  errors.forEach((m) => console.error('  - ' + m));
  process.exit(1);
}
console.log(`verify:dist 通过（target: ${target}）：${manifestPath}`);
