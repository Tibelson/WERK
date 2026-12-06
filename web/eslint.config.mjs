import coreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

/**
 * eslint-config-next v16 exports native flat config arrays, so no FlatCompat.
 *
 * The custom rules below enforce WERK conventions that a reviewer would
 * otherwise have to catch by eye.
 */
const config = [
  { ignores: ['.next/**', 'node_modules/**', 'src/lib/api/schema.d.ts', 'e2e/**'] },
  ...coreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // Money is integer pesewas and is formatted only by lib/money.ts.
      // console.log can leak a phone number or token into a shipped bundle.
      'no-console': ['error', { allow: ['warn', 'error', 'debug'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  {
    // Tests may reach for non-null assertions to keep assertions readable.
    files: ['**/*.test.{ts,tsx}'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
];

export default config;
