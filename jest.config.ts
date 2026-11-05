import type { Config } from "jest";
import nextJest from "next/jest.js";

// Tell next/jest where your Next.js app is
// It will auto-load your next.config.ts and .env files
const createJestConfig = nextJest({
    dir: "./",
});

// Your custom Jest settings
const config: Config = {
    coverageProvider: "v8",

    // jsdom = simulates a browser — needed for React component tests
    testEnvironment: "jsdom",

    // This file runs BEFORE each test — loads jest-dom matchers
    setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],

    // Tell Jest to use the real fetch/Response APIs from Node.js
    // The openai package needs these — without this we get "Response is not defined"
    testEnvironmentOptions: {
        customExportConditions: ["node", "node-addons"],
    },
    // Tell Jest how to resolve @/ path alias
    // Matches what tsconfig.json says: "@/*" → "./*"
    moduleNameMapper: {
        "^@/(.*)$": "<rootDir>/$1",
        // 👆 <rootDir> = the taskflow folder (where jest.config.ts lives)
        // So @/auth → taskflow/auth.ts
        // So @/lib/prisma → taskflow/lib/prisma.ts
    }
};

// Export — next/jest wraps your config to handle Next.js specifics
export default createJestConfig(config);
