// ─── lib/taskGraph.ts ────────────────────────────────────────────────────────
// The TaskFlow agent as a hand-built LangGraph StateGraph with an approval gate.
//
// Graph shape:
//   START → model ─┬─ no tool calls ───────────────────────→ END
//                  ├─ only read tool calls ─→ tools ─→ model
//                  └─ any write tool call ──→ approval ─┬─ approved ─→ tools ─→ model
//                                                       └─ rejected ─→ model

import { ChatOpenAI } from "@langchain/openai";
import { tool } from "langchain";
import { z } from "zod";
import { AIMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import {
    Command,
    END,
    START,
    StateGraph,
    MessagesAnnotation,
    interrupt,
    type BaseCheckpointSaver,
} from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import {
    getTaskStats,
    getRecentTasks,
    findTasksByTitle,
    createTask,
    updateTask,
    deleteTask,
    type TaskPriority,
    type TaskStatus,
} from "@/lib/taskService";

// ─── Which tools need the user's approval? ───────────────────────────────────
// These 3 change data, so they must pass through the approval node.
const WRITE_TOOL_NAMES: string[] = ["create_task", "update_task", "delete_task"];

// ─── System prompt ───────────────────────────────────────────────────────────
const SYSTEM_PROMPT = [
    "You are a helpful task management assistant for TaskFlow.",
    "You have access to the user's real task data through tools.",
    "",
    "Rules:",
    "- Always call a tool to get real data before answering questions about tasks.",
    "- To update or delete a task you need its id. Call find_tasks_by_title first to find it.",
    "- If more than one task matches, ask the user which one they mean. Do not guess.",
    "- For create, update and delete: call the tool directly. The app asks the user to approve. Do not ask for confirmation in text.",
    "- If the user rejects an action, say clearly that nothing was changed.",
    "- Keep answers short and friendly.",
].join("\n");

// ─── Default model ───────────────────────────────────────────────────────────
function createDefaultChatModel(): ChatOpenAI {
    // temperature 0 = consistent answers
    return new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 });
}

// ─── Build the graph ─────────────────────────────────────────────────────────
// userId       : the logged-in user. Every tool uses it, so a user only touches their own tasks.
// checkpointer : saves the state after every step (Postgres in the app).
// chatModel    : the LLM. We pass it in so tests can use a fake one.
export function buildTaskGraph(
    userId: string,
    checkpointer: BaseCheckpointSaver,
    chatModel: ChatOpenAI = createDefaultChatModel()
) {
    // ── Tools ────────────────────────────────────────────────────────────
    // READ tools: run straight away
    const getTaskStatsTool = tool(
        async () => JSON.stringify(await getTaskStats(userId)),
        {
            name: "get_task_stats",
            description: "Get total task count and breakdown by status. Use when the user asks how many tasks they have.",
            schema: z.object({}),
        }
    );

    const getRecentTasksTool = tool(
        async () => JSON.stringify(await getRecentTasks(userId, 5)),
        {
            name: "get_recent_tasks",
            description: "Get the 5 most recently created tasks.",
            schema: z.object({}),
        }
    );

    const findTasksByTitleTool = tool(
        async (toolInput) =>
            JSON.stringify(await findTasksByTitle(userId, toolInput.searchText)),
        {
            name: "find_tasks_by_title",
            description:
                "Find tasks whose title contains the search text. Returns at most 10 tasks, each with its id. Use it to find the task id before update or delete.",
            schema: z.object({
                searchText: z.string().min(1).describe("Part of the task title to search for"),
            }),
        }
    );

    // WRITE tools: only run after the user approves
    const createTaskTool = tool(
        async (toolInput) => {
            const newTask = await createTask(
                userId,
                toolInput.title,
                toolInput.description ?? "",
                (toolInput.priority ?? "Medium") as TaskPriority,
                "Todo"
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
    );

    const updateTaskTool = tool(
        async (toolInput) => {
            const updateResult = await updateTask(
                userId,
                toolInput.taskId,
                toolInput.status as TaskStatus | undefined,
                toolInput.priority as TaskPriority | undefined,
                toolInput.description
            );
            return JSON.stringify(updateResult);
        },
        {
            name: "update_task",
            description: "Update the status, priority or description of one task. Needs the task id.",
            schema: z.object({
                taskId: z.string().describe("The id of the task to update"),
                status: z.enum(["Todo", "InProgress", "Done"]).optional(),
                priority: z.enum(["Low", "Medium", "High"]).optional(),
                description: z.string().optional(),
            }),
        }
    );

    const deleteTaskTool = tool(
        async (toolInput) => {
            const deleteResult = await deleteTask(userId, toolInput.taskId);
            return JSON.stringify(deleteResult);
        },
        {
            name: "delete_task",
            description: "Permanently delete one task. Needs the task id.",
            schema: z.object({
                taskId: z.string().describe("The id of the task to delete"),
            }),
        }
    );

    const allTools = [
        getTaskStatsTool,
        getRecentTasksTool,
        findTasksByTitleTool,
        createTaskTool,
        updateTaskTool,
        deleteTaskTool,
    ];

    // The model must know the tools, so we "bind" them to it
    const modelWithTools = chatModel.bindTools(allTools);

    // The prebuilt node that runs the tool calls from the last AI message
    const toolNode = new ToolNode(allTools);

    // ── Node 1: model ────────────────────────────────────────────────────
    // Sends system prompt + all messages to the LLM. Adds the answer to the state.
    const callModel = async (state: typeof MessagesAnnotation.State) => {
        const modelResponse = await modelWithTools.invoke([
            new SystemMessage(SYSTEM_PROMPT),
            ...state.messages,
        ]);
        return { messages: [modelResponse] };
    };

    // ── Router: where to go after the model? ─────────────────────────────
    const routeAfterModel = (state: typeof MessagesAnnotation.State) => {
        const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
        const toolCalls = lastMessage.tool_calls ?? [];

        // No tool calls = the model gave its final answer
        if (toolCalls.length === 0) {
            return END;
        }

        // Any write call in this batch = ask the user first
        const hasWriteCall = toolCalls.some((toolCall) =>
            WRITE_TOOL_NAMES.includes(toolCall.name)
        );
        return hasWriteCall ? "approval" : "tools";
    };

    // ── Node 2: approval ─────────────────────────────────────────────────
    // WARNING: on resume this node runs again from its first line.
    // So before interrupt() we only READ. No database changes here.
    const approvalNode = (state: typeof MessagesAnnotation.State) => {
        const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
        const allToolCalls = lastMessage.tool_calls ?? [];

        // The write actions the user must approve
        const pendingActions = allToolCalls
            .filter((toolCall) => WRITE_TOOL_NAMES.includes(toolCall.name))
            .map((toolCall) => ({
                toolCallId: toolCall.id,
                toolName: toolCall.name,
                toolArguments: toolCall.args,
            }));

        // PAUSE here. The graph state is saved. This payload goes to the browser.
        // When we resume, the value we send becomes the return value of interrupt().
        const userDecision = interrupt({
            type: "approval_request",
            actions: pendingActions,
        }) as { approved?: boolean } | undefined;

        // Approved → run all the tool calls
        if (userDecision?.approved === true) {
            return new Command({ goto: "tools" });
        }

        // Rejected → the model made tool calls, and every tool call MUST get an answer message.
        // We answer them all with "rejected", then go back to the model.
        const rejectionMessages = allToolCalls.map(
            (toolCall) =>
                new ToolMessage({
                    tool_call_id: toolCall.id ?? "",
                    name: toolCall.name,
                    content: "The user rejected this action. Nothing was changed.",
                })
        );
        return new Command({ goto: "model", update: { messages: rejectionMessages } });
    };

    // ── Build and compile ────────────────────────────────────────────────
    return new StateGraph(MessagesAnnotation)
        .addNode("model", callModel)
        .addNode("tools", toolNode)
        // "ends" tells LangGraph where approvalNode can go (because it returns Command)
        .addNode("approval", approvalNode, { ends: ["tools", "model"] })
        .addEdge(START, "model")
        .addConditionalEdges("model", routeAfterModel, ["approval", "tools", END])
        .addEdge("tools", "model")
        .compile({ checkpointer });
}
