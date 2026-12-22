// ─── lib/approvalChatStream.ts ───────────────────────────────────────────────
// Runs the graph and sends the result to the browser as a stream of small lines.
// Each line is one JSON object (this format is called NDJSON):
//   {"type":"token","text":"Hel"}                       a piece of the AI answer
//   {"type":"final","messages":[...],"pendingApproval":...}   the saved chat (always last)
//   {"type":"error","message":"..."}                     something failed
// The "final" line is the same data the GET route returns, so the server stays
// the single source of truth.

import { Command } from "@langchain/langgraph";
import type { HumanMessage } from "@langchain/core/messages";
import type { buildTaskGraph } from "@/lib/taskGraph";
import { buildChatSnapshot, type ThreadConfig } from "@/lib/approvalChatHelpers";

type TaskGraph = ReturnType<typeof buildTaskGraph>;

// What we give to the graph: a new user message, or the user's decision
export type GraphInput = { messages: HumanMessage[] } | Command;

// ── Get the plain text of one streamed piece ─────────────────────────────────
// A piece can be a string, or a list of content blocks. We keep only the text.
function getChunkText(content: unknown): string {
    if (typeof content === "string") {
        return content;
    }
    if (Array.isArray(content)) {
        return content
            .filter((contentBlock) => (contentBlock as { type?: string }).type === "text")
            .map((contentBlock) => (contentBlock as { text?: string }).text ?? "")
            .join("");
    }
    return "";
}

export function createApprovalChatStream(params: {
    userId: string;
    taskGraph: TaskGraph;
    threadConfig: ThreadConfig;
    graphInput: GraphInput;
    requestStartTime?: number; // TEMPORARY: for timing logs
}): ReadableStream<Uint8Array> {
    const { userId, taskGraph, threadConfig, graphInput, requestStartTime } = params;
    // TEMPORARY timing: milliseconds since the request started
    const logTime = (label: string) => {
        if (requestStartTime !== undefined) {
            console.log(`[timing] ${label}: ${Math.round(performance.now() - requestStartTime)} ms`);
        }
    };
    const textEncoder = new TextEncoder();

    return new ReadableStream<Uint8Array>({
        async start(streamController) {
            // Write one JSON line to the browser
            const writeLine = (eventObject: unknown) => {
                streamController.enqueue(textEncoder.encode(JSON.stringify(eventObject) + "\n"));
            };

            try {
                logTime("before graph starts (login + database checks)");
                // "messages" = the AI words, "updates" = step results (the pause shows here)
                const graphStream = await taskGraph.stream(graphInput as never, {
                    ...threadConfig,
                    streamMode: ["messages", "updates"],
                });

                let hasLoggedFirstToken = false; // TEMPORARY
                for await (const [streamMode, streamChunk] of graphStream) {
                    if (streamMode !== "messages") {
                        continue; // we do not need the "updates" lines
                    }
                    const [messageChunk, chunkMetadata] = streamChunk as [
                        { content: unknown },
                        { langgraph_node?: string },
                    ];
                    // Only the words written by the "model" node (not tool results)
                    if (chunkMetadata?.langgraph_node !== "model") {
                        continue;
                    }
                    const tokenText = getChunkText(messageChunk.content);
                    if (tokenText) {
                        if (!hasLoggedFirstToken) {
                            hasLoggedFirstToken = true;
                            logTime("first word from the model");
                        }
                        writeLine({ type: "token", text: tokenText });
                    }
                }

                logTime("graph finished");
                // The run is finished or paused. Send the saved chat as the last line.
                const chatSnapshot = await buildChatSnapshot(userId, taskGraph, threadConfig);
                writeLine({ type: "final", ...chatSnapshot });
                logTime("final line sent");
            } catch (error) {
                console.error("approval-chat stream error:", error);
                writeLine({ type: "error", message: "Something went wrong." });
            } finally {
                streamController.close();
            }
        },
    });
}
