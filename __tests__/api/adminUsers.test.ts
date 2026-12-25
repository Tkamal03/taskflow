/**
 * @jest-environment node
 */
// __tests__/api/adminUsers.test.ts
// Tests for GET /api/admin/users (ADMIN only).
// We use the REAL requireRole helper. We only fake the login (auth) and the database (prisma).

import { testApiHandler } from "next-test-api-route-handler";

jest.mock("@/auth", () => ({
    auth: jest.fn(),
}));
// 👆 Fake login check. Each test decides who is logged in.

jest.mock("@/lib/prisma", () => ({
    __esModule: true,
    default: {
        user: {
            findMany: jest.fn(),
        },
    },
}));
// 👆 Fake database. No real database is used in this test.

import * as adminUsersRoute from "@/app/api/admin/users/route";
import { auth } from "@/auth";
import prisma from "@/lib/prisma";

const authMock = auth as jest.Mock;
const findManyMock = prisma.user.findMany as unknown as jest.Mock;
// 👆 "as unknown as jest.Mock" = tell TypeScript this is our fake function

// A small helper: send a GET request to the route and return status + body
async function getFromRoute() {
    let status = 0;
    let body: Record<string, unknown> = {};

    await testApiHandler({
        appHandler: adminUsersRoute,
        test: async ({ fetch }) => {
            const response = await fetch({ method: "GET" });
            status = response.status;
            body = await response.json();
        },
    });

    return { status, body };
}

describe("GET /api/admin/users", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("returns 401 when the user is not logged in", async () => {
        authMock.mockResolvedValue(null);

        const { status, body } = await getFromRoute();

        expect(status).toBe(401);
        expect(body.message).toBe("Not authenticated");
        expect(findManyMock).not.toHaveBeenCalled(); // no data is read
    });

    it("returns 403 when the user has the USER role", async () => {
        authMock.mockResolvedValue({ user: { id: "user-1", role: "USER" } });

        const { status, body } = await getFromRoute();

        expect(status).toBe(403);
        expect(body.message).toBe("Forbidden");
        expect(findManyMock).not.toHaveBeenCalled();
    });

    it("returns 403 when the session has no role at all", async () => {
        // Example: a broken or old session. No role means NO access (deny by default).
        authMock.mockResolvedValue({ user: { id: "user-1" } });

        const { status } = await getFromRoute();

        expect(status).toBe(403);
        expect(findManyMock).not.toHaveBeenCalled();
    });

    it("returns 200 and the users list for an ADMIN", async () => {
        authMock.mockResolvedValue({ user: { id: "admin-1", role: "ADMIN" } });
        findManyMock.mockResolvedValue([
            {
                id: "user-1",
                name: "Kamal",
                email: "kamal@example.com",
                role: "ADMIN",
                createdAt: new Date("2026-01-01T00:00:00.000Z"),
                _count: { tasks: 3 },
            },
        ]);

        const { status, body } = await getFromRoute();

        expect(status).toBe(200);
        expect(body.success).toBe(true);
        expect(body.users).toHaveLength(1);

        // The query must NEVER ask for the password
        const queryOptions = findManyMock.mock.calls[0][0];
        expect(queryOptions.select).not.toHaveProperty("password");
        expect(queryOptions.select.role).toBe(true);
    });

    it("returns 500 when the database fails", async () => {
        authMock.mockResolvedValue({ user: { id: "admin-1", role: "ADMIN" } });
        findManyMock.mockRejectedValue(new Error("DB is down"));
        const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => { });
        // 👆 The route prints the error. We keep the test output clean.

        const { status, body } = await getFromRoute();

        expect(status).toBe(500);
        expect(body.message).toBe("Failed to load users");
        consoleSpy.mockRestore();
    });
});
