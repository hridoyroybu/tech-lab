// Jest config for frontend unit tests (Angular via jest-preset-angular).
// Only *.spec.ts files under src/ are unit tests; Playwright specs live in e2e/.
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-preset-angular',
  setupFilesAfterEnv: ['<rootDir>/setup-jest.ts'],
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/dist'],
  collectCoverageFrom: ['src/features/inventory-hub/**/*.ts', '!src/**/*.spec.ts', '!src/**/testing/**'],
  coverageDirectory: 'coverage/unit',
  reporters: ['default'],
};
