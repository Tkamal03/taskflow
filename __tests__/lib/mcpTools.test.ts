/**
 * @jest-environment node
 */
// __tests__/lib/mcpTools.test.ts
// Tests for connectToMcpTools() in lib/mcpTools.ts.
// We do NOT connect to the real MCP server. We replace createMCPClient with a fake,
// so the tests are fast and give the same result every time.

import { connectToMcpTools } from "@/lib/mcpTools";

// ── Fakes ─────────────────────────────────────────────────────────────────

const mockCreateMCPClient = jest.fn();
// 👆 fake createMCPClient. Each test decides if it connects or fails.
const mockClientTools = jest.fn();
// 👆 fake client.tools()
const mockClientClose = jest.fn();
// 👆 fake client.close()

jest.mock("@ai-sdk/mcp", () => ({
    createMCPClient: (...callArguments: unknown[]) => mockCreateMCPClient(...callArguments),
}));
// 👆 Replaces the whole @ai-sdk/mcp package with a small fake.
// (Variable names that start with "mock" are allowed inside jest.mock.)

// ── Test data ─────────────────────────────────────────────────────────────

const FAKE_MCP_URL = "https://fake-mcp-server.test/mcp";
const fakeMcpTools = { get_weather: { description: "fake weather tool" } };

const originalMcpUrl = process.env.REMOTE_MCP_URL;
// 👆 saved so we can put the real value back after the tests

beforeEach(() => {
    jest.resetAllMocks();
    // 👆 clears calls AND results of the fakes, so tests do not affect each other

    process.env.REMOTE_MCP_URL = FAKE_MCP_URL;

    // Default = everything works. A test changes only the part it wants to break.
    mockClientTools.mockResolvedValue(fakeMcpTools);
    mockClientClose.mockResolvedValue(undefined);
    mockCreateMCPClient.mockResolvedValue({
        tools: mockClientTools,
        close: mockClientClose,
    });

    jest.spyOn(console, "error").mockImplementation(() => { });
    jest.spyOn(console, "warn").mockImplementation(() => { });
    // 👆 keeps the test output clean (we expect these logs in the failure tests)
});

afterEach(() => {
    jest.restoreAllMocks();
    // 👆 puts console.error / console.warn back to normal

    if (originalMcpUrl === undefined) {
        delete process.env.REMOTE_MCP_URL;
    } else {
        process.env.REMOTE_MCP_URL = originalMcpUrl;
    }
});

// ── Tests ─────────────────────────────────────────────────────────────────

describe("connectToMcpTools", () => {
    it("returns the MCP tools when the server connects", async () => {
        const mcpConnection = await connectToMcpTools();

        expect(mcpConnection.available).toBe(true);
        expect(mcpConnection.tools).toEqual(fakeMcpTools);
        // 👆 the tools from the server are handed back as they are
    });

    it("connects to the URL from REMOTE_MCP_URL with a connect time limit", async () => {
        await connectToMcpTools();

        expect(mockCreateMCPClient).toHaveBeenCalledTimes(1);
        expect(mockCreateMCPClient).toHaveBeenCalledWith(
            expect.objectContaining({
                transport: { type: "http", url: FAKE_MCP_URL },
                initializationOptions: { timeout: 8000 },
            })
        );
    });

    it("close() closes the client once", async () => {
        const mcpConnection = await connectToMcpTools();
        await mcpConnection.close();

        expect(mockClientClose).toHaveBeenCalledTimes(1);
    });

    it("does not throw when the MCP server is down — returns no tools", async () => {
        mockCreateMCPClient.mockRejectedValue(new Error("connect ECONNREFUSED"));

        const mcpConnection = await connectToMcpTools();

        expect(mcpConnection.available).toBe(false);
        expect(mcpConnection.tools).toEqual({});
        // 👆 Agent Chat then runs with the database tools only
    });

    it("does not throw when the connect time limit is reached", async () => {
        mockCreateMCPClient.mockRejectedValue(new Error("Request timed out"));

        const mcpConnection = await connectToMcpTools();

        expect(mcpConnection.available).toBe(false);
        expect(mcpConnection.tools).toEqual({});
    });

    it("does not try to connect when REMOTE_MCP_URL is not set", async () => {
        delete process.env.REMOTE_MCP_URL;

        const mcpConnection = await connectToMcpTools();

        expect(mcpConnection.available).toBe(false);
        expect(mcpConnection.tools).toEqual({});
        expect(mockCreateMCPClient).not.toHaveBeenCalled();
        // 👆 no connection attempt at all (the old code crashed here because of "!")
    });

    it("closes the client and returns no tools when tools() fails after connecting", async () => {
        mockClientTools.mockRejectedValue(new Error("tools/list failed"));

        const mcpConnection = await connectToMcpTools();

        expect(mcpConnection.available).toBe(false);
        expect(mcpConnection.tools).toEqual({});
        expect(mockClientClose).toHaveBeenCalledTimes(1);
        // 👆 the half-open connection is released (no leak)
    });

    it("close() does not throw even when the real close fails", async () => {
        mockClientClose.mockRejectedValue(new Error("close failed"));

        const mcpConnection = await connectToMcpTools();

        await expect(mcpConnection.close()).resolves.toBeUndefined();
        // 👆 a failing close must never hide a good answer from the user
    });

    it("close() on an unavailable connection does nothing and does not throw", async () => {
        mockCreateMCPClient.mockRejectedValue(new Error("down"));

        const mcpConnection = await connectToMcpTools();

        await expect(mcpConnection.close()).resolves.toBeUndefined();
        expect(mockClientClose).not.toHaveBeenCalled();
    });
});
