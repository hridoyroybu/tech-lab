// Jest config for frontend unit tests (Angular via jest-preset-angular).
// Only *.spec.ts files under src/ are unit tests; Playwright specs live in e2e/.
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-preset-angular',
  setupFilesAfterEnv: ['<rootDir>/setup-jest.ts'],
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  // Your own environment.ts is private and can differ: tests always use the template.
  moduleNameMapper: { '^(.*)/environments/environment$': '<rootDir>/src/environments/env.example.ts' },
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/dist'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.spec.ts', '!src/**/testing/**', '!src/**/*.generated.ts', '!src/environments/**', '!src/main.ts'],
  coverageDirectory: 'coverage/unit',
  reporters: ['default'],
};
