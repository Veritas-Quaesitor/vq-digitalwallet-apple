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
  coverageReporters: ["text"],
  coverageThreshold: {
    global: {
      statements: 81,
      branches: 75,
      functions: 84,
      lines: 83,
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
