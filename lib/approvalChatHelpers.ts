// ─── lib/approvalChatHelpers.ts ──────────────────────────────────────────────
// Small helper functions for the approval chat API route.
// They turn the saved LangGraph state into simple data for the browser.

import type { BaseMessage } from "@langchain/core/messages";
import { getTaskTitlesByIds } from "@/lib/taskService";
import { extractAgentResponseText } from "@/lib/langchainHelpers";
import type { buildTaskGraph } from "@/lib/taskGraph";

type TaskGraph = ReturnType<typeof buildTaskGraph>;
export type ThreadConfig = { configurable: { thread_id: string } };

// One chat bubble for the UI
export type ChatMessageForUi = {
    role: "user" | "assistant";
    content: string;
};

// One action the user must approve (the browser shows it on the card)
export type ApprovalAction = {
    toolCallId: string;
    toolName: string;
    toolArguments: Record<string, unknown>;
    taskTitle: string | null; // title of the task (update/delete only), added by us
};

export type ApprovalForUi = {
    type: string;
    actions: ApprovalAction[];
};

// ─── Saved messages → simple chat bubbles ────────────────────────────────────
// The saved state also holds tool calls and tool results. The user does not need them.
// We keep only: user messages, and assistant messages that have text and no tool calls.
export function toChatMessages(savedMessages: BaseMessage[]): ChatMessageForUi[] {
    const chatMessages: ChatMessageForUi[] = [];

    for (const savedMessage of savedMessages) {
        if (savedMessage.type === "human") {
            chatMessages.push({
                role: "user",
                content: extractAgentResponseText(savedMessage),
            });
        } else if (savedMessage.type === "ai") {
            const hasToolCalls =
                ((savedMessage as { tool_calls?: unknown[] }).tool_calls ?? []).length > 0;
            const text = extractAgentResponseText(savedMessage);
            if (!hasToolCalls && text.trim() !== "" && text !== "No response") {
                chatMessages.push({ role: "assistant", content: text });
            }
        }
        // "tool" and "system" messages are skipped
    }

    return chatMessages;
}

// ─── Is the graph waiting for an approval? (raw payload from LangGraph) ──────
export async function readPendingPayload(taskGraph: TaskGraph, threadConfig: ThreadConfig) {
    const snapshot = await taskGraph.getState(threadConfig);
    const pendingPayloads = snapshot.tasks.flatMap((graphTask) =>
        graphTask.interrupts.map((pendingInterrupt) => pendingInterrupt.value)
    );
    return pendingPayloads[0] ?? null;
}

// ─── Add the task title to each update/delete action ─────────────────────────
// This is a READ-only lookup. The graph itself stays simple.
async function addTaskTitlesToApproval(
    userId: string,
    rawPayload: unknown
): Promise<ApprovalForUi | null> {
    if (!rawPayload) {
        return null;
    }

    const payload = rawPayload as {
        type: string;
        actions: Omit<ApprovalAction, "taskTitle">[];
    };

    // Collect the task ids from update/delete actions
    const taskIds = payload.actions
        .map((action) => action.toolArguments.taskId)
        .filter((taskId): taskId is string => typeof taskId === "string");

    // One database call for all ids (the function checks the userId too)
    const titlesById = await getTaskTitlesByIds(userId, taskIds);

    return {
        type: payload.type,
        actions: payload.actions.map((action) => {
            const taskId = action.toolArguments.taskId;
            return {
                ...action,
                taskTitle: typeof taskId === "string" ? titlesById[taskId] ?? null : null,
            };
        }),
    };
}

// ─── The full picture of one chat: messages + pending approval ───────────────
// GET and POST both return this, so the browser always shows what the server saved.
export async function buildChatSnapshot(
    userId: string,
    taskGraph: TaskGraph,
    threadConfig: ThreadConfig
) {
    const snapshot = await taskGraph.getState(threadConfig);

    // A brand new thread has no messages yet, so we use an empty list
    const savedMessages = (snapshot.values?.messages ?? []) as BaseMessage[];

    const pendingPayload = await readPendingPayload(taskGraph, threadConfig);
    const pendingApproval = await addTaskTitlesToApproval(userId, pendingPayload);

    return {
        messages: toChatMessages(savedMessages),
        pendingApproval,
    };
}
