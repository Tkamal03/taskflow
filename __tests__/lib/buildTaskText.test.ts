// __tests__/lib/buildTaskText.test.ts

// Mock openai BEFORE importing anything that uses it
// jest.mock() is hoisted to the top automatically by Jest
jest.mock("openai", () => {
    // Return a fake OpenAI constructor class
    // "mockImplementation(() => ({}))" means: when "new OpenAI()" is called, return an empty object
    const FakeOpenAI = jest.fn().mockImplementation(() => ({
        embeddings: {
            create: jest.fn(),
        },
    }));
    // 👇 This is the key fix — openai exports as ES module default
    return {
        __esModule: true,
        default: FakeOpenAI,
    };
});

import { buildTaskText } from "@/lib/embeddings";

describe("buildTaskText()", () => {

    // Test 1 — all fields provided
    it("combines title, priority, status, and description", () => {
        const result = buildTaskText(
            "Fix login bug",
            "Users can't sign in",
            "High",
            "Todo"
        );
        expect(result).toBe(
            "Fix login bug. Priority: High. Status: Todo. Users can't sign in"
        );
    });

    // Test 2 — no description provided
    it("works without a description", () => {
        const result = buildTaskText("Fix login bug", null, "High", "Todo");
        expect(result).toBe("Fix login bug. Priority: High. Status: Todo");
    });

    // Test 3 — only title provided
    it("returns just the title when no other fields given", () => {
        const result = buildTaskText("Fix login bug");
        expect(result).toBe("Fix login bug");
    });

});