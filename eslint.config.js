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
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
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
        ...globals.jest,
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
                '**/src/content/*',
                '**/src/ui/*',
                '**/src/background/*',
                '**/src/offscreen/*',
              ],
              message: 'pdf-parse-core 不能反向依赖插件代码（R4-01）',
            },
          ],
        },
      ],
    },
  },
  // 架构分层边界（单向依赖：config/utils -> core -> background/content/ui/offscreen，入口层互不反向引用）
  {
    files: ['src/config/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@core/*', '@utils/*', '@background/*', '@ui/*', '@pdf-core/*',
                '@/core/*', '@/utils/*', '@/background/*', '@/content/*', '@/ui/*', '@/offscreen/*',
                '**/core/*', '**/utils/*', '**/background/*', '**/content/*', '**/ui/*', '**/offscreen/*',
              ],
              message: 'config 是最底层配置，不能依赖 core/utils/background/content/ui/offscreen',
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
              group: [
                '@core/*', '@background/*', '@ui/*',
                '@/core/*', '@/background/*', '@/content/*', '@/ui/*', '@/offscreen/*',
                '**/core/*', '**/background/*', '**/content/*', '**/ui/*', '**/offscreen/*',
              ],
              message: 'utils 不能反向依赖 core/background/content/ui/offscreen',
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
              group: [
                '@background/*', '@ui/*',
                '@/background/*', '@/content/*', '@/ui/*', '@/offscreen/*',
                '**/background/*', '**/content/*', '**/ui/*', '**/offscreen/*',
              ],
              message: 'core 不能依赖 background/content/ui/offscreen 入口层',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/converter/index.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@ui/*', '@/content/*', '@/ui/*', '@/offscreen/*',
                '**/content/*', '**/ui/*', '**/offscreen/*',
              ],
              message: 'converter 编排层不能依赖 content/ui/offscreen',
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
              group: [
                '@background/*', '@ui/*',
                '@/background/*', '@/ui/*', '@/offscreen/*',
                '**/background/*', '**/ui/*', '**/offscreen/*',
              ],
              message: 'content 不能直接 import background/ui/offscreen',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/background/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@ui/*',
                '@/content/*', '@/ui/*', '@/offscreen/*',
                '**/content/*', '**/ui/*', '**/offscreen/*',
              ],
              message: 'background 不能直接 import content/ui/offscreen',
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
              group: [
                '@background/*',
                '@/background/*', '@/content/*', '@/offscreen/*',
                '**/background/*', '**/content/*', '**/offscreen/*',
              ],
              message: 'ui 不能直接 import background/content/offscreen',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/offscreen/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@core/*', '@background/*', '@ui/*',
                '@/core/*', '@/background/*', '@/content/*', '@/ui/*',
                '**/core/*', '**/background/*', '**/content/*', '**/ui/*',
              ],
              message: 'offscreen 只能依赖 utils/config，不能反向依赖其他层',
            },
          ],
        },
      ],
    },
  },
];
