// 架构防回归守卫（基于 @babel/core AST 解析）：零循环依赖、严格单向分层、零未解析导入、零孤立源码模块
const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');

const ROOT = path.resolve(__dirname, '..');
// 与 webpack.config.js / jest.config.js 真实别名严格一致
const ALIASES = {
  '@core': 'src/core',
  '@utils': 'src/utils',
  '@config': 'src/config',
  '@background': 'src/background',
  '@pdf-core': 'packages/pdf-parse-core/src',
  '@': 'src',
};

const ENTRYPOINTS = new Set([
  'src/background/index.js',
  'src/content/index.js',
  'src/offscreen/offscreen.js',
  'src/offscreen/pdf-text.js',
  'src/ui/batch/batch.js',
  'src/ui/popup/popup.js',
  'src/ui/settings/settings.js',
  'src/ui/welcome/welcome.js',
  'src/ui/preview/preview.js',
  'packages/pdf-parse-core/src/index.js',
]);

// 唯一保留的历史测试路径锁定的跨层边：
// core/converter/index.js → background/deliver.js
const ALLOWED_CROSS_LAYER_EXCEPTIONS = new Set([
  'src/core/converter/index.js -> src/background/deliver.js',
]);

const FORBIDDEN_LAYER_EDGES = new Set([
  'config -> utils',
  'config -> core',
  'config -> background',
  'config -> content',
  'config -> ui',
  'config -> offscreen',
  'config -> pdf-core',
  'utils -> core',
  'utils -> background',
  'utils -> content',
  'utils -> ui',
  'utils -> offscreen',
  'core -> background',
  'core -> content',
  'core -> ui',
  'core -> offscreen',
  'ui -> background',
  'ui -> content',
  'ui -> offscreen',
  'content -> background',
  'content -> ui',
  'content -> offscreen',
  'background -> content',
  'background -> ui',
  'background -> offscreen',
  'offscreen -> config',
  'offscreen -> core',
  'offscreen -> background',
  'offscreen -> content',
  'offscreen -> ui',
  'pdf-core -> config',
  'pdf-core -> utils',
  'pdf-core -> core',
  'pdf-core -> background',
  'pdf-core -> content',
  'pdf-core -> ui',
  'pdf-core -> offscreen',
]);

function walkJs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJs(full, out);
    else if (ent.name.endsWith('.js') && !ent.name.endsWith('.min.js')) out.push(full);
  }
  return out;
}

function layerOf(rel) {
  if (rel.startsWith('packages/pdf-parse-core/')) return 'pdf-core';
  const parts = rel.split('/');
  return parts[0] === 'src' ? parts[1] : parts[0];
}

function extractImportSpecifiers(code, filename) {
  const ast = babel.parseSync(code, {
    filename,
    sourceType: 'unambiguous',
    babelrc: false,
    configFile: false,
  });
  const specs = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (
      (node.type === 'ImportDeclaration' ||
        node.type === 'ExportNamedDeclaration' ||
        node.type === 'ExportAllDeclaration') &&
      node.source &&
      typeof node.source.value === 'string'
    ) {
      specs.push(node.source.value);
    } else if (node.type === 'CallExpression') {
      const isDynamicImport = node.callee && node.callee.type === 'Import';
      const isRequire = node.callee && node.callee.type === 'Identifier' && node.callee.name === 'require';
      if ((isDynamicImport || isRequire) && node.arguments[0] && node.arguments[0].type === 'StringLiteral') {
        specs.push(node.arguments[0].value);
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments') continue;
      const val = node[key];
      if (Array.isArray(val)) val.forEach(visit);
      else if (val && typeof val.type === 'string') visit(val);
    }
  }
  visit(ast);
  return specs;
}

function resolveImport(fromFile, spec) {
  for (const [alias, targetDir] of Object.entries(ALIASES)) {
    if (spec === alias) {
      spec = './' + path.relative(path.dirname(fromFile), path.join(ROOT, targetDir));
      break;
    }
    if (spec.startsWith(`${alias}/`)) {
      spec = './' + path.relative(path.dirname(fromFile), path.join(ROOT, targetDir, spec.slice(alias.length + 1)));
      break;
    }
  }
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const cand of [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return path.relative(ROOT, cand).split(path.sep).join('/');
    }
  }
  return `UNRESOLVED:${spec}`;
}

function buildGraph() {
  const files = [
    ...walkJs(path.join(ROOT, 'src')),
    ...walkJs(path.join(ROOT, 'packages/pdf-parse-core/src')),
  ];
  const adj = new Map();
  const indeg = new Map();
  const unresolved = [];

  for (const f of files) {
    const rel = path.relative(ROOT, f).split(path.sep).join('/');
    if (!indeg.has(rel)) indeg.set(rel, 0);
    const deps = new Set();
    const src = fs.readFileSync(f, 'utf8');
    for (const spec of extractImportSpecifiers(src, f)) {
      const target = resolveImport(f, spec);
      if (!target || target.endsWith('.json')) continue;
      if (target.startsWith('UNRESOLVED:')) unresolved.push(`${rel} -> ${target}`);
      else {
        deps.add(target);
        indeg.set(target, (indeg.get(target) || 0) + 1);
      }
    }
    adj.set(rel, [...deps]);
  }
  return { adj, indeg, unresolved };
}

describe('architecture boundaries', () => {
  const { adj, indeg, unresolved } = buildGraph();

  test('AST import extractor catches side-effect imports, dynamic imports, compact syntax, and ignores comments', () => {
    const sample = [
      "// import './commented.js';",
      'export function f() { return "read from \'./not-an-import\'"; }',
      "import './side-effect.js';",
      "import{a}from'./tight.js';",
      "async function load(){ return import('@background/index.js'); }",
    ].join('\n');
    expect(extractImportSpecifiers(sample, 'sample.js')).toEqual([
      './side-effect.js',
      './tight.js',
      '@background/index.js',
    ]);
  });

  test('has no unresolved relative or aliased imports', () => {
    expect(unresolved).toEqual([]);
  });

  test('has no circular dependencies', () => {
    const visited = new Set();
    const stack = new Set();
    const cycles = [];
    const dfs = (u, trail) => {
      visited.add(u);
      stack.add(u);
      for (const v of adj.get(u) || []) {
        if (stack.has(v)) cycles.push(trail.slice(trail.indexOf(v)).concat(v).join(' -> '));
        else if (!visited.has(v)) dfs(v, trail.concat(v));
      }
      stack.delete(u);
    };
    for (const u of adj.keys()) {
      if (!visited.has(u)) dfs(u, [u]);
    }
    expect(cycles).toEqual([]);
  });

  test('respects unidirectional layer boundaries', () => {
    const violations = [];
    for (const [from, targets] of adj.entries()) {
      const layerA = layerOf(from);
      for (const to of targets) {
        const layerB = layerOf(to);
        if (layerA === layerB) continue;
        const edgeKey = `${from} -> ${to}`;
        if (FORBIDDEN_LAYER_EDGES.has(`${layerA} -> ${layerB}`) && !ALLOWED_CROSS_LAYER_EXCEPTIONS.has(edgeKey)) {
          violations.push(`[${layerA} -> ${layerB}] ${edgeKey}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  test('has no orphan source modules across src/ and packages/pdf-parse-core/src/', () => {
    const orphans = [...indeg.entries()]
      .filter(([rel, deg]) => deg === 0 && !ENTRYPOINTS.has(rel))
      .map(([rel]) => rel);
    expect(orphans).toEqual([]);
  });
});
