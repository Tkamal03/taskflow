import type { BaseMessage } from "@langchain/core/messages";

// ─── Helper: Extract plain text from any LangChain agent message ─────────────
// LangChain message content can be a plain string OR an array of content blocks.
// This helper always returns a clean, readable string — no matter which format comes back.
// Use this wherever you call agent.invoke() in the project.

export function extractAgentResponseText(agentMessage: BaseMessage | undefined): string {

    // Safety check — if no message came back at all, return fallback
    if (!agentMessage) {
        return "No response";
    }

    // Case 1: content is already a plain string — return it directly
    if (typeof agentMessage.content === "string") {
        return agentMessage.content;
    }

    // Case 2: content is an array of content blocks — extract only "text" type blocks
    if (Array.isArray(agentMessage.content)) {
        return agentMessage.content
            .filter((contentBlock) => (contentBlock as { type: string }).type === "text")
            .map((contentBlock) => (contentBlock as { text: string }).text)
            .join("");
    }

    // Case 3: unknown format — return fallback
    return "No response";
}
