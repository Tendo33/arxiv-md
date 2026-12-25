// 按目标浏览器调整构建产物里的 manifest。
// Chrome 对 MV3 的 background.scripts 报「'background.scripts' requires manifest version of 2 or lower」，
// 所以 Chrome/Edge 包去掉 scripts，也不带 browser_specific_settings。
// Firefox 包只用 background.scripts，并保留 gecko 设置。与 journal-md 相同。
// 1.2.2 起所有权限（含 declarativeNetRequestWithHostAccess 和 PaddleOCR 域名）都在源 manifest 里安装时一次授予，
// Chrome / Firefox 两个包的权限完全相同，这里不再搬动权限。
const TARGETS = ['chrome', 'firefox'];

// 只有「没给」（undefined/null）才默认 chrome；给了空值（--env target= / --target=）、
// 非字符串（--env target → true）或未知值都报错，不能悄悄构建成 Chrome 包
function normalizeTarget(target) {
  if (target === undefined || target === null) return 'chrome';
  if (typeof target !== 'string') throw new Error(`target 必须写成 target=chrome 或 target=firefox（收到 ${target}）`);
  if (!target.trim()) throw new Error('target 为空，只支持 chrome / firefox');
  const t = target.trim().toLowerCase();
  if (!TARGETS.includes(t)) throw new Error(`未知的 target=${target}，只支持 chrome / firefox`);
  return t;
}

// verify-dist 的参数：[distDir] [--target=chrome|firefox]。
// 空格写法（--target firefox）会把 firefox 当成目录、按 chrome 校验，所以直接报错；未知参数、多个目录也报错
function parseVerifyArgs(argv) {
  let target;
  const dirs = [];
  for (const a of argv) {
    if (a === '--target') throw new Error('请写成 --target=chrome 或 --target=firefox（不支持空格写法）');
    if (a.startsWith('--target=')) {
      if (target !== undefined) throw new Error('--target 只能给一次');
      target = normalizeTarget(a.slice(9));
    } else if (a.startsWith('-')) {
      throw new Error(`未知参数 ${a}`);
    } else {
      dirs.push(a);
    }
  }
  if (dirs.length > 1) throw new Error(`只能指定一个产物目录，收到：${dirs.join(' ')}`);
  return { target: target || 'chrome', dist: dirs[0] || 'dist' };
}

// Firefox 的默认策略带 upgrade-insecure-requests，会把连本地 MCP 的 ws://127.0.0.1 改成 wss:// 而连不上，所以写明不带它的策略
const FIREFOX_CSP = { extension_pages: "script-src 'self'" };

function manifestForTarget(manifest, target) {
  const t = normalizeTarget(target);
  const out = JSON.parse(JSON.stringify(manifest));
  if (t === 'chrome') {
    if (out.background) delete out.background.scripts;
    delete out.browser_specific_settings;
  }
  if (t === 'firefox') {
    if (out.background) delete out.background.service_worker;
    out.content_security_policy = { ...FIREFOX_CSP };
    if (Array.isArray(out.permissions)) {
      out.permissions = out.permissions.filter((p) => p !== 'offscreen');
    }
  }
  return out;
}

function verifyBackground(manifest, target) {
  const t = normalizeTarget(target);
  const errors = [];
  const scripts = manifest.background && manifest.background.scripts;
  if (t === 'firefox') {
    if (!Array.isArray(scripts) || !scripts.length) errors.push('Firefox 产物缺少 background.scripts（Firefox 包只用 background.scripts）');
    if (manifest.background && manifest.background.service_worker) errors.push('Firefox 产物不能有 background.service_worker（Firefox 包只用 background.scripts）');
    if (Array.isArray(manifest.permissions) && manifest.permissions.includes('offscreen')) {
      errors.push('Firefox 产物不能声明 offscreen 权限（Firefox 不支持 chrome.offscreen）');
    }
  } else {
    if (scripts !== undefined) errors.push('Chrome/Edge 产物不能有 background.scripts（MV3 下 Chrome 会报错）');
    if (!(manifest.background && manifest.background.service_worker)) errors.push('Chrome/Edge 产物缺少 background.service_worker');
    if (manifest.browser_specific_settings) errors.push('Chrome/Edge 产物不能有 browser_specific_settings');
  }
  return errors;
}

// webpack-cli 会把 `--env target=`（空值）整个丢掉，env 里看不到 target，于是默认成 chrome。
// 在 webpack.config 里直接看命令行：出现空的 target= 就报错
function assertEnvTargetNotEmpty(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const v = a.startsWith('--env=') ? a.slice(6) : (argv[i - 1] === '--env' ? a : null);
    if (v !== null && /^target=\s*$/.test(v)) throw new Error('--env target= 为空，只支持 chrome / firefox');
  }
}

module.exports = { TARGETS, normalizeTarget, parseVerifyArgs, assertEnvTargetNotEmpty, manifestForTarget, verifyBackground };
