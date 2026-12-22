import { NextResponse } from "next/server";
import { z } from "zod";
import { HumanMessage } from "@langchain/core/messages";
import { Command } from "@langchain/langgraph";
import { auth } from "@/auth";
import { getCheckpointer } from "@/lib/langgraphCheckpointer";
import { buildTaskGraph } from "@/lib/taskGraph";
import { buildChatSnapshot, readPendingPayload } from "@/lib/approvalChatHelpers";
import { createApprovalChatStream, type GraphInput } from "@/lib/approvalChatStream";

// ─── Input rules ─────────────────────────────────────────────────────────────
// chatId: short, safe characters only (it becomes part of thread_id)
// message: a new user message   OR   approved: the user's decision (true / false)
const CHAT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;

const requestSchema = z.object({
    chatId: z.string().regex(CHAT_ID_PATTERN),
    message: z.string().min(1).max(500).optional(),
    approved: z.boolean().optional(),
});

// ─── Helper: graph + thread for this user and chat ───────────────────────────
// thread_id is built on the SERVER from the session user id.
// The browser sends only chatId, so it can never reach another user's thread.
async function prepareGraph(userId: string, chatId: string) {
    const checkpointer = await getCheckpointer();
    const taskGraph = buildTaskGraph(userId, checkpointer);
    const threadConfig = { configurable: { thread_id: `${userId}:${chatId}` } };
    return { taskGraph, threadConfig };
}

// ─── GET: load the chat (messages + pending approval) ────────────────────────
// The page calls this when it opens or refreshes.
export async function GET(request: Request) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ success: false, message: "Not authenticated" }, { status: 401 });
        }

        const chatId = new URL(request.url).searchParams.get("chatId") ?? "";
        if (!CHAT_ID_PATTERN.test(chatId)) {
            return NextResponse.json({ success: false, message: "Invalid chatId" }, { status: 400 });
        }

        const { taskGraph, threadConfig } = await prepareGraph(session.user.id, chatId);
        const chatSnapshot = await buildChatSnapshot(session.user.id, taskGraph, threadConfig);
        return NextResponse.json({ success: true, ...chatSnapshot });
    } catch (error) {
        console.error("approval-chat GET error:", error);
        return NextResponse.json({ success: false, message: "Something went wrong." }, { status: 500 });
    }
}

// ─── POST: send a message OR send an approval decision ───────────────────────
export async function POST(request: Request) {
    const requestStartTime = performance.now(); // TEMPORARY: for timing logs
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ success: false, message: "Not authenticated" }, { status: 401 });
        }

        const parsedBody = requestSchema.safeParse(await request.json());
        if (!parsedBody.success) {
            return NextResponse.json({ success: false, message: "Invalid input" }, { status: 400 });
        }
        const { chatId, message, approved } = parsedBody.data;

        // Exactly one of message / approved must be given
        if ((message === undefined) === (approved === undefined)) {
            return NextResponse.json(
                { success: false, message: "Send either message or approved" },
                { status: 400 }
            );
        }

        const { taskGraph, threadConfig } = await prepareGraph(session.user.id, chatId);
        const pendingBefore = await readPendingPayload(taskGraph, threadConfig);

        // This is what we give to the graph: a new message, or the user's decision
        let graphInput: GraphInput;

        if (message !== undefined) {
            // A new message while an approval is waiting is not allowed
            if (pendingBefore) {
                return NextResponse.json(
                    { success: false, message: "Approve or reject the pending action first" },
                    { status: 409 }
                );
            }
            graphInput = { messages: [new HumanMessage(message)] };
        } else {
            // A decision, but nothing is waiting
            if (!pendingBefore) {
                return NextResponse.json(
                    { success: false, message: "Nothing is waiting for approval" },
                    { status: 409 }
                );
            }
            // Resume the paused graph with the user's decision
            graphInput = new Command({ resume: { approved } });
        }

        // All checks passed. From here we STREAM the answer as small JSON lines.
        // The last line ("final") holds the saved chat, same data as GET.
        const responseStream = createApprovalChatStream({
            userId: session.user.id,
            taskGraph,
            threadConfig,
            graphInput,
            requestStartTime, // TEMPORARY
        });

        return new Response(responseStream, {
            headers: {
                "Content-Type": "application/x-ndjson; charset=utf-8",
                // Do not cache, and do not let a proxy change the stream
                "Cache-Control": "no-cache, no-transform",
            },
        });
    } catch (error) {
        console.error("approval-chat POST error:", error);
        return NextResponse.json({ success: false, message: "Something went wrong." }, { status: 500 });
    }
}
