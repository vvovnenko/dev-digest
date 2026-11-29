// @ts-check
import tseslint from 'typescript-eslint';

/**
 * Type-aware lint, warn-only for now: the rules that catch what tsc can't — a
 * promise nobody awaits or catches, a promise passed where a void callback is
 * expected, a switch that misses a union member.
 */
export default tseslint.config(
  { ignores: ['node_modules/**', 'coverage/**'] },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      // src + tests (the tsconfig includes both).
      parserOptions: { project: ['./tsconfig.json'], tsconfigRootDir: import.meta.dirname },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-misused-promises': 'warn',
      '@typescript-eslint/switch-exhaustiveness-check': 'warn',
    },
  },
);
