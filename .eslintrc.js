export default {
  env: {
    es2022: true,
    node: true,
    jest: true,
  },
  extends: [
    'airbnb-base',
  ],
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  rules: {
    // Allow console.log for CLI applications
    'no-console': 'off',
    // Allow process.exit for CLI applications
    'no-process-exit': 'off',
    // Allow underscore dangle for private methods
    'no-underscore-dangle': ['error', { allowAfterThis: true }],
    // Prefer const assertions and declarations
    'prefer-const': 'error',
    // Require semicolons
    'semi': ['error', 'always'],
    // Enforce consistent indentation
    'indent': ['error', 2],
    // Enforce consistent quotes
    'quotes': ['error', 'single'],
    // Enforce trailing commas
    'comma-dangle': ['error', 'always-multiline'],
    // Allow import extensions for ES modules
    'import/extensions': ['error', 'ignorePackages'],
    // Allow dev dependencies in config files
    'import/no-extraneous-dependencies': ['error', {
      devDependencies: [
        '**/*.test.js',
        '**/*.spec.js',
        '**/test/**',
        '**/tests/**',
        '**/__tests__/**',
        '**/jest.config.js',
        '**/.eslintrc.js',
      ],
    }],
  },
};
