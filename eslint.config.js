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
    files: ['mcp/**', 'scripts/**', 'tests/**', 'e2e/**'],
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
];
