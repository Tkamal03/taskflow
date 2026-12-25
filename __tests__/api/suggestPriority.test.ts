/**
 * @jest-environment node
 */
// __tests__/api/suggestPriority.test.ts
// Tests for POST /api/ai/suggest-priority.
// We do NOT call the real AI. We replace generateText with a fake, so the tests are
// fast, free, and give the same result every time.

import { testApiHandler } from "next-test-api-route-handler";

// ── Fakes ─────────────────────────────────────────────────────────────────

jest.mock("@/auth", () => ({
    auth: jest.fn(),
}));
// 👆 Fake login check. Each test decides if a user is logged in.

jest.mock("@ai-sdk/openai", () => ({
    openai: jest.fn(() => "fake-model"),
}));
// 👆 No real OpenAI model (and no OPENAI_API_KEY needed)

jest.mock("ai", () => {
    // The real "ai" package is ES-module only. Jest runs code the older (CommonJS) way
    // and may not load it. So we replace the whole package with a small fake.
    // The fake errors copy what the real ones do: isInstance(), statusCode, and
    // the lastError of RetryError.

    class FakeNoObjectGeneratedError extends Error {
        constructor(options: { message?: string }) {
            super(options.message ?? "No object generated.");
        }
        static isInstance(error: unknown): boolean {
            return error instanceof FakeNoObjectGeneratedError;
        }
    }

    class FakeAPICallError extends Error {
        statusCode?: number;
        constructor(options: { message: string; statusCode?: number }) {
            super(options.message);
            this.statusCode = options.statusCode;
        }
        static isInstance(error: unknown): boolean {
            return error instanceof FakeAPICallError;
        }
    }

    class FakeRetryError extends Error {
        lastError: unknown;
        constructor(options: { message: string; errors: unknown[] }) {
            super(options.message);
            // Same as the real RetryError: lastError = the last item of errors
            this.lastError = options.errors[options.errors.length - 1];
        }
        static isInstance(error: unknown): boolean {
            return error instanceof FakeRetryError;
        }
    }

    return {
        generateText: jest.fn(), // the fake AI call. Each test decides what it returns.
        Output: { object: jest.fn((outputOptions: object) => ({ kind: "object", ...outputOptions })) },
        NoObjectGeneratedError: FakeNoObjectGeneratedError,
        APICallError: FakeAPICallError,
        RetryError: FakeRetryError,
    };
});
// 👆 The route and this test both import from "ai", so both get the same fake errors

import * as suggestPriorityRoute from "@/app/api/ai/suggest-priority/route";
import { auth } from "@/auth";
import {
    generateText,
    NoObjectGeneratedError,
    APICallError,
    RetryError,
} from "ai";

const authMock = auth as jest.Mock;
const generateTextMock = generateText as unknown as jest.Mock;

// A small helper: send a POST request with a JSON body to the route
async function postToRoute(requestBody: unknown) {
    let status = 0;
    let body: Record<string, unknown> = {};

    await testApiHandler({
        appHandler: suggestPriorityRoute,
        test: async ({ fetch }) => {
            const response = await fetch({
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(requestBody),
            });
            status = response.status;
            body = await response.json();
        },
    });

    return { status, body };
}

describe("POST /api/ai/suggest-priority", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // The route prints errors with console.error. Keep the test output clean.
        jest.spyOn(console, "error").mockImplementation(() => { });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("returns 401 when the user is not logged in", async () => {
        authMock.mockResolvedValue(null);

        const { status, body } = await postToRoute({ title: "Fix login bug" });

        expect(status).toBe(401);
        expect(body.message).toBe("Not authenticated");
        expect(generateTextMock).not.toHaveBeenCalled(); // no AI cost without login
    });

    it("returns 400 when the title is missing", async () => {
        authMock.mockResolvedValue({ user: { id: "user-123" } });

        const { status, body } = await postToRoute({ description: "No title here" });

        expect(status).toBe(400);
        expect(body.message).toBe("Task title is required");
        expect(generateTextMock).not.toHaveBeenCalled();
    });

    it("returns the priority and reason from the AI output", async () => {
        authMock.mockResolvedValue({ user: { id: "user-123" } });
        generateTextMock.mockResolvedValue({
            output: { priority: "High", reason: "Blocks other work" },
        });

        const { status, body } = await postToRoute({
            title: "Fix login bug",
            description: "Users cannot log in",
        });

        expect(status).toBe(200);
        expect(body).toEqual({
            success: true,
            priority: "High",
            reason: "Blocks other work",
        });

        // Check what we sent to the AI
        expect(generateTextMock).toHaveBeenCalledTimes(1);
        const callOptions = generateTextMock.mock.calls[0][0];
        expect(callOptions.prompt).toContain("Fix login bug");
        expect(callOptions.prompt).toContain("Users cannot log in");
        expect(callOptions.output).toBeDefined(); // the schema output was requested
    });

    it("returns 502 when the AI answer does not match the schema", async () => {
        authMock.mockResolvedValue({ user: { id: "user-123" } });
        // A NoObjectGeneratedError (the fake one from the top of this file)
        generateTextMock.mockRejectedValue(
            new NoObjectGeneratedError({
                message: "No object generated: response did not match schema.",
                text: '{"priority":"Urgent"}',
                response: {} as never,
                usage: {} as never,
                finishReason: "stop" as never,
                // 👆 "as never" = we do not care about these 3 details in this test
            })
        );

        const { status, body } = await postToRoute({ title: "Fix login bug" });

        expect(status).toBe(502);
        expect(body.success).toBe(false);
        expect(body.message).toBe(
            "The AI did not return a valid priority. Please try again."
        );
    });

    it("returns 429 when OpenAI says too many requests (after retries)", async () => {
        authMock.mockResolvedValue({ user: { id: "user-123" } });
        const rateLimitError = new APICallError({
            message: "Rate limit reached",
            url: "https://api.openai.com/v1/responses",
            requestBodyValues: {},
            statusCode: 429,
        });
        // The SDK wraps the last error in a RetryError after its automatic retries
        generateTextMock.mockRejectedValue(
            new RetryError({
                message: "Failed after 3 attempts",
                reason: "maxRetriesExceeded",
                errors: [rateLimitError],
            })
        );

        const { status, body } = await postToRoute({ title: "Fix login bug" });

        expect(status).toBe(429);
        expect(body.message).toBe("Rate limit reached. Please try again.");
    });

    it("returns 429 when the 429 error comes without a RetryError", async () => {
        authMock.mockResolvedValue({ user: { id: "user-123" } });
        generateTextMock.mockRejectedValue(
            new APICallError({
                message: "Rate limit reached",
                url: "https://api.openai.com/v1/responses",
                requestBodyValues: {},
                statusCode: 429,
            })
        );

        const { status } = await postToRoute({ title: "Fix login bug" });

        expect(status).toBe(429);
    });

    it("returns 500 for any other error", async () => {
        authMock.mockResolvedValue({ user: { id: "user-123" } });
        generateTextMock.mockRejectedValue(new Error("Something unexpected"));

        const { status, body } = await postToRoute({ title: "Fix login bug" });

        expect(status).toBe(500);
        expect(body.message).toBe("Failed to suggest priority");
    });
});
