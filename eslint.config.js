const js = require('@eslint/js');
const globals = require('globals');
const eslintComments = require('@eslint-community/eslint-plugin-eslint-comments');

module.exports = [
  {
    ignores: [
      'dist/**',
      'dist-firefox/**',
      'build/**',
      'node_modules/**',
      '**/*.min.js',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        chrome: 'readonly',
      },
    },
    plugins: {
      '@eslint-community/eslint-comments': eslintComments,
    },
    rules: {
      indent: ['error', 2],
      'linebreak-style': ['error', 'unix'],
      quotes: ['error', 'single'],
      semi: ['error', 'always'],
      'no-unused-vars': ['warn'],
      'no-console': [
        'warn',
        {
          allow: ['warn', 'error'],
        },
      ],
      'no-warning-comments': [
        'error',
        {
          terms: [
            'fixme',
            'hack',
            'xxx',
            'workaround',
            '临时方案',
            '权宜',
          ],
          location: 'start',
        },
      ],
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
      '@eslint-community/eslint-comments/require-description': [
        'error',
        {
          ignore: [
            'eslint-enable',
            'eslint-env',
            'exported',
            'global',
            'globals',
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**', 'tests/**', 'e2e/**'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['packages/pdf-parse-core/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@core/*',
                '@utils/*',
                '@config/*',
                '@ui/*',
                '@background/*',
                '@/*',
                '**/src/core/*',
                '**/src/utils/*',
                '**/src/config/*',
                '**/src/ui/*',
                '**/src/background/*',
              ],
              message: 'pdf-parse-core 不能反向依赖插件代码（R4-01）',
            },
          ],
        },
      ],
    },
  },
  // 架构分层边界（单向依赖：config/utils -> core -> background/content/ui，入口层互不反向引用）
  {
    files: ['src/config/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@core/*', '@utils/*', '@background/*', '@ui/*', '@pdf-core/*', '../core/*', '../utils/*', '../background/*', '../content/*', '../ui/*'],
              message: 'config 是最底层配置，不能依赖 core/utils/background/content/ui',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/utils/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@core/*', '@background/*', '@ui/*', '../core/*', '../background/*', '../content/*', '../ui/*'],
              message: 'utils 不能反向依赖 core/background/content/ui',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/**/*.js'],
    ignores: ['src/core/converter/index.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@background/*', '@ui/*', '../background/*', '../../background/*', '../content/*', '../../content/*', '../ui/*', '../../ui/*'],
              message: 'core 不能依赖 background/content/ui 入口层',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/content/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@background/*', '@ui/*', '../background/*', '../ui/*'],
              message: 'content 不能直接 import background 或 ui',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/ui/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@background/*', '../background/*', '../../background/*', '../content/*', '../../content/*'],
              message: 'ui 不能直接 import background 或 content',
            },
          ],
        },
      ],
    },
  },
];
