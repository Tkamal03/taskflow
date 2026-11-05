/**
 * @jest-environment node
 */
// __tests__/api/tasks.test.ts

import { testApiHandler } from "next-test-api-route-handler";

jest.mock("@/auth", () => ({
    auth: jest.fn(),
}));

jest.mock("@/lib/prisma", () => {
    // Create the mock functions once here
    const mockCount = jest.fn();
    const mockFindMany = jest.fn();

    return {
        __esModule: true,
        // "default" = what you get when you do: import prisma from "@/lib/prisma"
        default: {
            task: {
                count: mockCount,
                findMany: mockFindMany,
            },
        },
        // Also export them directly so the TEST can access them
        __mockCount: mockCount,
        __mockFindMany: mockFindMany,
    };
});

jest.mock("@/lib/taskService", () => ({
    createTask: jest.fn(),
}));

import * as tasksRoute from "@/app/api/tasks/route";
import { auth } from "@/auth";

// Get the mock functions we exported from the factory
const prismaMock = jest.requireMock("@/lib/prisma");

describe("GET /api/tasks", () => {

    beforeEach(() => {
        jest.clearAllMocks();
    });

    // Test 1 — no session → 401
    it("returns 401 when user is not logged in", async () => {
        (auth as jest.Mock).mockResolvedValue(null);

        await testApiHandler({
            appHandler: tasksRoute,
            test: async ({ fetch }) => {
                const response = await fetch({ method: "GET" });
                const body = await response.json();

                expect(response.status).toBe(401);
                expect(body.success).toBe(false);
                expect(body.message).toBe("Not authenticated");
            },
        });
    });

    // Test 2 — valid session → returns tasks
    it("returns 200 with tasks when user is logged in", async () => {
        (auth as jest.Mock).mockResolvedValue({
            user: { id: "user-123" },
        });

        // Use the exported mock functions directly
        prismaMock.__mockCount.mockResolvedValue(2);
        prismaMock.__mockFindMany.mockResolvedValue([
            { id: "task-1", title: "Fix login bug", status: "Todo", priority: "High", tags: [] },
            { id: "task-2", title: "Write tests", status: "InProgress", priority: "Medium", tags: [] },
        ]);

        await testApiHandler({
            appHandler: tasksRoute,
            url: "/api/tasks?page=1&limit=5",
            test: async ({ fetch }) => {
                const response = await fetch({ method: "GET" });
                const body = await response.json();

                expect(response.status).toBe(200);
                expect(body.success).toBe(true);
                expect(body.data).toHaveLength(2);
                expect(body.pagination.totalTasks).toBe(2);
                expect(body.pagination.currentPage).toBe(1);
            },
        });
    });

});
