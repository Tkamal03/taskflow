import { auth } from "@/auth";
import { createAgent, tool } from "langchain";
import { ChatOpenAI } from "@langchain/openai";
import { toBaseMessages, toUIMessageStream } from "@ai-sdk/langchain";
import { createUIMessageStreamResponse, UIMessage } from "ai";
import { z } from "zod";
import {
    getTaskStats,
    getRecentTasks,
    getAllTasks,
    createTask,
    type TaskPriority,
} from "@/lib/taskService";

// ─── System Prompt ───────────────────────────────────────────────────────────
// This tells the agent who it is and how to behave.
// Runs before every user message — like instructions to a new employee.

const SYSTEM_PROMPT = `You are a helpful task management assistant for TaskFlow.
You have access to the user's real task data through tools.

Rules:
- Always call a tool to get real data before answering questions about tasks.
- After getting tool results, give a clear and helpful answer.
- Keep answers short and friendly.`;

// ─── POST Handler ─────────────────────────────────────────────────────────────

export async function POST(request: Request) {
    try {
        // ── Step 1: Check if user is logged in ──────────────────────────────
        // auth() reads the session cookie.
        // If no session or no user ID — stop and return 401.
        const session = await auth();
        if (!session?.user?.id) {
            return new Response(
                JSON.stringify({ error: "Unauthorized" }),
                { status: 401 }
            );
        }

        // Save the logged-in user's ID.
        // Every tool uses this to fetch THAT user's tasks only.
        const userId = session.user.id;

        // ── Step 2: Read messages from request body ──────────────────────────
        // useChat() from @ai-sdk/react sends the full message history as an array.
        // Format: { messages: UIMessage[] }
        const requestBody = await request.json();
        const incomingMessages: UIMessage[] = requestBody.messages;

        if (!incomingMessages || incomingMessages.length === 0) {
            return new Response(
                JSON.stringify({ error: "Messages are required" }),
                { status: 400 }
            );
        }

        // ── Step 3: Convert UI messages to LangChain message format ─────────
        // useChat() uses Vercel AI SDK's UIMessage format.
        // LangGraph uses LangChain's BaseMessage format.
        // toBaseMessages() converts between the two formats.
        const langchainMessages = await toBaseMessages(incomingMessages);

        // ── Step 4: Define tools the agent can call ──────────────────────────
        // Each tool() has:
        //   1. async function — the actual work (calls our taskService)
        //   2. config object  — name, description, Zod schema for inputs
        // The agent reads the description to decide WHICH tool to use.

        const taskAgentTools = [

            // Tool 1: Get task statistics (total count + breakdown by status)
            // No inputs needed — userId is captured from outer scope.
            tool(
                async () => {
                    const taskStats = await getTaskStats(userId);
                    return JSON.stringify(taskStats);
                },
                {
                    name: "get_task_stats",
                    description: "Get total task count and breakdown by status (Todo, In Progress, Done). Use this when user asks how many tasks they have.",
                    schema: z.object({}),
                }
            ),

            // Tool 2: Get the 5 most recently created tasks
            // No inputs needed — always returns latest 5.
            tool(
                async () => {
                    const recentTasks = await getRecentTasks(userId, 5);
                    return JSON.stringify(recentTasks);
                },
                {
                    name: "get_recent_tasks",
                    description: "Get the 5 most recently created tasks. Use this when user asks about recent or latest tasks.",
                    schema: z.object({}),
                }
            ),

            // Tool 3: Get all tasks for the user
            // getAllTasks() only accepts userId — no status filter in taskService.
            tool(
                async () => {
                    const allTasks = await getAllTasks(userId);
                    return JSON.stringify(allTasks);
                },
                {
                    name: "get_all_tasks",
                    description: "Get all tasks for the user.",
                    schema: z.object({}),
                }
            ),

            // Tool 4: Create a new task
            // toolInput is typed by LangChain from the Zod schema below.
            tool(
                async (toolInput) => {
                    const newTask = await createTask(
                        userId,
                        toolInput.title,
                        toolInput.description ?? "",           // Default: empty string
                        (toolInput.priority ?? "Medium") as TaskPriority, // Default: Medium
                        "Todo"                                 // New tasks always start as Todo
                    );
                    return JSON.stringify(newTask);
                },
                {
                    name: "create_task",
                    description: "Create a new task. Requires a title. Priority can be Low, Medium, or High.",
                    schema: z.object({
                        title: z.string().describe("Task title"),
                        description: z.string().optional().describe("Task description"),
                        priority: z.enum(["Low", "Medium", "High"]).optional(),
                    }),
                }
            ),

        ];

        // ── Step 5: Set up the OpenAI model ─────────────────────────────────
        // temperature: 0 = consistent, predictable answers (no randomness).
        const openAIModel = new ChatOpenAI({
            model: "gpt-4o-mini",
            temperature: 0,
        });

        // ── Step 6: Create the LangGraph agent ──────────────────────────────
        // createAgent() builds a ReAct loop:
        //   Think → Pick tool → Call it → See result → Think again → Answer
        const taskFlowAgent = createAgent({
            model: openAIModel,
            tools: taskAgentTools,
            systemPrompt: SYSTEM_PROMPT,
        });

        // ── Step 7: Stream the agent response ───────────────────────────────
        // agent.stream() with streamMode: ["values", "messages"] — exactly 2 modes.
        // toUIMessageStream supports this exact combination from @ai-sdk/langchain docs.
        // No "tools" mode — that is not supported and breaks the stream.
        const agentStream = await taskFlowAgent.stream(
            { messages: langchainMessages },
            { streamMode: ["values", "messages"] }
        );

        // ── Step 8: Convert LangGraph stream → Vercel AI SDK stream ─────────
        // toUIMessageStream() detects ["values", "messages"] streamMode automatically.
        // createUIMessageStreamResponse() sends it as a proper HTTP streaming response.
        return createUIMessageStreamResponse({
            stream: toUIMessageStream(agentStream),
        });

    } catch (error) {
        console.error("LangGraph agent streaming error:", error);
        return new Response(
            JSON.stringify({ error: "Agent failed", details: String(error) }),
            { status: 500 }
        );
    }
}
