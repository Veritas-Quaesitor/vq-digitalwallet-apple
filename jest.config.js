// jest.config.js

module.exports = {
  testEnvironment: "jsdom",

  // Coverage settings
  collectCoverageFrom: [
    "src/**/*.{js,ts}",
    "!src/browser-global.ts",
    "!src/index.ts",
    "!src/core/contracts.ts",
    "!src/**/*.test.js",
    "!src/**/*.spec.js",
  ],
  coverageDirectory: "coverage",
  coverageReporters: ["text", "lcov", "html", "json-summary"],
  // Retains a small margin below the measured Phase 2 baseline
  // (86.45/81.83/96.33/87.12) while preventing silent regression.
  coverageThreshold: {
    global: {
      statements: 84,
      branches: 79,
      functions: 94,
      lines: 85,
    },
  },

  // Test file patterns
  testMatch: ["<rootDir>/test/**/*.test.js", "<rootDir>/test/**/*.spec.js"],

  // Setup file (our Apple Pay test harness)
  setupFilesAfterEnv: ["<rootDir>/test/setup.js"],

  // Module resolution
  moduleFileExtensions: ["ts", "js", "json"],
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  transform: {
    "^.+\\.tsx?$": [
      "babel-jest",
      {
        presets: [
          ["@babel/preset-env", { targets: { node: "current" } }],
          "@babel/preset-typescript",
        ],
      },
    ],
  },

  // Global settings
  globals: {
    window: true,
  },

  // Timeout for tests
  testTimeout: 10000,

  // Clear mocks between tests
  clearMocks: true,
  restoreMocks: true,
};
