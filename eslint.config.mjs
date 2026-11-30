import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  globalIgnores([
    '.next/**',
    'node_modules/**',
    'playwright-report/**',
    'test-results/**',
    'coverage/**',
    'next-env.d.ts',
  ]),
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Architecture guard: the domain layer must stay framework- and browser-free.
    files: ['src/features/game/domain/**/*.ts'],
    ignores: ['src/features/game/domain/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react/*', 'next', 'next/*', 'zustand', 'zustand/*'],
              message: 'Domain layer must not depend on UI frameworks.',
            },
            {
              group: [
                '**/application/**',
                '**/infrastructure/**',
                '**/components/**',
                '**/hooks/**',
                '**/stores/**',
              ],
              message: 'Domain layer must not depend on outer layers.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'No browser APIs in the domain layer.' },
        { name: 'document', message: 'No browser APIs in the domain layer.' },
        { name: 'localStorage', message: 'Use a RecordRepository.' },
        { name: 'performance', message: 'Use the injected Clock.' },
        { name: 'requestAnimationFrame', message: 'Use the injected FrameScheduler.' },
        { name: 'setTimeout', message: 'Use the injected Clock.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Use the injected Clock.' },
        { object: 'Math', property: 'random', message: 'Use the injected RandomSource.' },
      ],
    },
  },
]);
