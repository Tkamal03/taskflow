import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
// 👆 createMCPClient — connects to our remote MCP server (get_location, get_weather)
// MCPClient — the TYPE of the client object (used only for TypeScript)
import type { ToolSet } from "ai";
// 👆 ToolSet — the AI SDK type for "an object of tools" (name -> tool)

// How long we wait for the MCP server to answer when connecting (milliseconds).
// A sleeping Render server can be slow. After this time we give up and go on without MCP.
const MCP_CONNECT_TIMEOUT_MS = 8000;

// The result of trying to connect. The caller always gets this same shape.
export type McpConnection = {
    available: boolean;
    // 👆 true = connected and tools loaded | false = MCP is down, use database tools only
    tools: ToolSet;
    // 👆 the MCP tools (empty object {} when MCP is not available)
    close: () => Promise<void>;
    // 👆 releases the connection. Safe to call always. It never throws.
};

// Closes a client and swallows any error (we only log it).
// Why: a failing close() must never hide a good answer from the user.
async function closeClientQuietly(mcpClient: MCPClient): Promise<void> {
    try {
        await mcpClient.close();
    } catch (closeError) {
        console.error(
            "MCP client close failed:",
            closeError instanceof Error ? closeError.message : closeError
            // 👆 we log only the message, not the whole error (it can contain the server URL)
        );
    }
}

// What we return when MCP cannot be used: no tools, nothing to close.
function createUnavailableConnection(): McpConnection {
    return {
        available: false,
        tools: {},
        close: async () => { },
    };
}

// ⭐ MAIN FUNCTION — tries to connect to the remote MCP server. It NEVER throws.
// Purpose: if the MCP server is down, Agent Chat still works with the database tools.
export async function connectToMcpTools(): Promise<McpConnection> {
    const mcpServerUrl = process.env.REMOTE_MCP_URL;
    // 👆 no "!" here — we check it ourselves

    if (!mcpServerUrl) {
        console.warn("REMOTE_MCP_URL is not set. Continuing without MCP tools.");
        return createUnavailableConnection();
    }

    let mcpClient: MCPClient | null = null;
    // 👆 kept outside try, so the catch block can close it if tools() fails after connecting

    try {
        mcpClient = await createMCPClient({
            transport: {
                type: "http",
                url: mcpServerUrl,
            },
            initializationOptions: { timeout: MCP_CONNECT_TIMEOUT_MS },
            // 👆 stops waiting for the handshake after 8 seconds
        });

        const mcpTools = await mcpClient.tools();
        // 👆 discovers get_location and get_weather from the server

        const connectedClient = mcpClient;
        return {
            available: true,
            tools: mcpTools,
            close: () => closeClientQuietly(connectedClient),
        };
    } catch (connectError) {
        console.error(
            "MCP server unavailable. Continuing without MCP tools:",
            connectError instanceof Error ? connectError.message : connectError
        );

        if (mcpClient) {
            await closeClientQuietly(mcpClient);
            // 👆 we connected but tools() failed — release the connection
        }
        return createUnavailableConnection();
    }
}
