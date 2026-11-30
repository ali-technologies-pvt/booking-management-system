// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      // Plain scripts served as-is, such as the push service worker.
      'apps/*/public/**',
      // The Seralia website: static HTML, CSS and a small browser script, no build step.
      'apps/landing/**',
      '**/.wrangler/**',
      '**/node_modules/**',
      '**/.turbo/**',
      '**/worker-configuration.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always'],
    },
  },
  // Frontend apps run in the browser and must never import backend code directly.
  // They talk to the backend only through @platform/sdk and @platform/contracts.
  {
    files: ['apps/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@platform/api',
                '@platform/realtime',
                '@platform/notifications',
                '@platform/db',
              ],
              message: 'Frontend apps must use @platform/sdk instead of backend packages.',
            },
            { group: ['**/services/**'], message: 'Frontend apps must not import from services/.' },
          ],
        },
      ],
    },
  },
  // Backend code must never import frontend apps or UI.
  {
    files: ['services/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@platform/ui', '**/apps/**'],
              message: 'Backend services must not import frontend code.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.config.{js,ts}', 'scripts/**', '**/scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  // Command-line scripts talk to the person running them.
  { files: ['**/scripts/**/*.mjs'], rules: { 'no-console': 'off' } },
);
