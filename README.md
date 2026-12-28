# TaskFlow — AI-Powered Task Management App

> A full-stack task management app with 3 AI chat modes: RAG, an AI Agent with tools, and a LangGraph agent with human approval.

**Live Demo:** [taskflow-two-sooty.vercel.app](https://taskflow-two-sooty.vercel.app)

---

## What is TaskFlow?

TaskFlow is a task management app where you can create, track and manage your tasks, and talk to an AI assistant that works with your real data.

It is a **Full Stack AI Engineer** portfolio project. It grows from a basic CRUD app into an AI-integrated app, and it is deployed to production on **Vercel + Neon (PostgreSQL)**.

---

## Key Features

**Tasks**
- Create, update and delete tasks with status and priority
- Search, filter by status, and pagination
- Tags on tasks, and bulk priority update

**Login and access**
- Email + password login, and GitHub and Google login (NextAuth v5 with the Prisma adapter)
- Roles: USER and ADMIN, with an admin-only `/admin` page
- If a Google or GitHub email is already registered another way, the app blocks the link on purpose and shows a friendly message

**AI**
- 3 AI chat modes: RAG, Agent and LangGraph approval chat
- Streaming answers
- Structured output for priority suggestions (zod schema)
- Download an AI chat as PDF or Excel
- Remote MCP server for live location and weather. If the server is down, the Agent keeps working with the database tools.

**Quality**
- 39 automated tests (Jest)
- Deployed on Vercel with a Neon PostgreSQL database

---

## AI Features — 3 Different Approaches

Three ways to add AI to an app. Each one solves a different problem.

### 1. RAG Chat (Retrieval Augmented Generation)
> *"Find tasks that match what I mean, not just what I typed"*

- Route: `app/api/ai/rag-chat/route.ts`
- Turns your question into an embedding (OpenAI `text-embedding-3-small`)
- Searches your tasks in PostgreSQL with **pgvector** (cosine similarity, top 5 matches above a minimum score)
- Sends the matching tasks to the model and streams the answer with **Vercel AI SDK v7** `streamText` + `smoothStream`
- Match info (badge, tasks found) travels in response headers, and the answer is a plain text stream
- **Best for:** "Show me tasks related to design work". It finds meaning, not only keywords.

### 2. AI Agent Chat (Function Calling)
> *"Let the AI call real database functions to get exact answers"*

- Route: `app/api/ai/agent-chat/route.ts`
- The model chooses from 7 database tools: `getTaskStats`, `getRecentTasks`, `getAllTasks`, `getTasksByStatus`, `createTask`, `updateTask`, `deleteTask`
- Tools call the real Prisma functions, so answers are exact
- It also loads tools from a **Remote MCP server** (live location and weather) with `createMCPClient`
- If the MCP server is down, the helper `lib/mcpTools.ts` never throws. The Agent keeps working with the database tools only, and the system prompt tells the model about it.
- Built with `generateText` and `stopWhen: isStepCount(5)` (a loop of up to 5 steps)
- **Best for:** "How many tasks are done?" Exact counts and actions.

### 3. LangGraph Approval Chat (Human-in-the-loop)
> *"The agent asks you before it changes your data"*

- Page: `/langgraph-approvals`, route: `app/api/ai/langgraph-approval-chat/route.ts`
- A hand-built **LangGraph `StateGraph`** in `lib/taskGraph.ts` with 3 nodes: `model`, `tools` and `approval`
- Read tools run directly. For `create_task`, `update_task` and `delete_task` the graph stops at `interrupt()` and waits for your Approve or Reject.
- Your decision resumes the graph with `Command({ resume })`. Reject sends a rejection back to the model.
- State is saved after every step in **Postgres** (`PostgresSaver`, separate `langgraph` schema), so a conversation can continue after a refresh
- The conversation id is built on the server from your user id, so users cannot reach each other's chats
- Streams tokens live with `taskGraph.stream()` (`messages` and `updates` modes)
- **Best for:** actions that change data and need a human decision

---

## Tech Stack

| Category | Technologies |
|----------|-------------|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend | Next.js Route Handlers (REST APIs), zod validation |
| Database | PostgreSQL (Neon), Prisma ORM 5, pgvector |
| Auth | NextAuth v5 (Auth.js) with the Prisma adapter, GitHub + Google OAuth, email + password (bcryptjs), JWT sessions, role-based access (USER / ADMIN) |
| AI APIs | OpenAI `gpt-4o-mini` (chat), `text-embedding-3-small` (embeddings) |
| AI Frameworks | Vercel AI SDK v7 (`ai`, `@ai-sdk/openai`, `@ai-sdk/mcp`), LangChain + LangGraph |
| AI Concepts | RAG, function calling, AI agents, human-in-the-loop approval, MCP, structured output, streaming |
| MCP Server | Separate repo: [remote-mcp-server](https://github.com/Tkamal03/remote-mcp-server) (Express + MCP SDK, Streamable HTTP), deployed on Vercel. Tools: location + weather. |
| Testing | Jest 30, React Testing Library |
| Deployment | Vercel (app + MCP server), Neon (PostgreSQL) |

---

## Project Architecture

```
taskflow/
├── auth.ts                      → NextAuth config (providers, callbacks, roles)
├── proxy.ts                     → Route protection (login + ADMIN-only pages)
├── app/
│   ├── api/
│   │   ├── tasks/               → Task CRUD, stats, tags, bulk priority
│   │   ├── tags/                → Tags
│   │   ├── admin/users/         → Admin-only user list
│   │   ├── account/delete/      → Delete own account
│   │   ├── register/            → Email + password sign-up
│   │   ├── auth/[...nextauth]/  → NextAuth handler
│   │   └── ai/
│   │       ├── rag-chat/                → RAG with pgvector semantic search
│   │       ├── agent-chat/              → AI SDK agent (function calling + MCP)
│   │       ├── langgraph-approval-chat/ → LangGraph agent with approval step
│   │       ├── suggest-priority/        → Structured output (zod schema)
│   │       ├── suggest-questions/       → Follow-up question chips
│   │       ├── improve-task/            → Improve a task description
│   │       ├── semantic-search/         → Search tasks by meaning
│   │       └── backfill-embeddings/     → Create embeddings for old tasks
│   ├── dashboard/               → Main task page
│   ├── langgraph-approvals/     → Approval chat page
│   ├── ai-chat/                 → Full-page AI chat
│   ├── admin/                   → Admin page
│   ├── login/  register/        → Auth pages
│   └── components/
│       ├── AiChat/              → Shared chat hook + components (also PDF/Excel download)
│       ├── ApprovalChat/        → Approval card + chat hook
│       └── Dashboard/           → Task list, header, AI panel, forms
├── lib/
│   ├── taskService.ts           → Database operations (Prisma)
│   ├── taskGraph.ts             → LangGraph StateGraph with approval node
│   ├── langgraphCheckpointer.ts → Postgres checkpointer (separate schema)
│   ├── approvalChatStream.ts    → Streams the graph to the browser
│   ├── mcpTools.ts              → Safe MCP connection (never throws)
│   ├── embeddings.ts            → Embedding helper
│   ├── requireRole.ts           → Role check for API routes
│   └── prioritySuggestionSchema.ts → zod schema for structured output
├── prisma/
│   └── schema.prisma            → User, Account, Task, Tag, TaskTag, ActivityLog
└── __tests__/                   → Jest tests (API, components, lib)
```

---

## Run Locally

```bash
# 1. Clone the repo
git clone https://github.com/Tkamal03/taskflow.git
cd taskflow

# 2. Install dependencies
npm install

# 3. Create your env files from the example
cp .env.example .env.local
# Fill in your values (see below)
# Prisma CLI reads ".env" and Next.js reads ".env.local",
# so put DATABASE_URL in both files.

# 4. Enable pgvector once in your Neon database (SQL editor)
#    CREATE EXTENSION IF NOT EXISTS vector;

# 5. Create the tables
npx prisma db push

# 6. Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

Run the tests with `npm test`.

---

## Environment Variables

Copy `.env.example` and fill in the values.

| Variable | Needed? | What it is |
|----------|---------|------------|
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string |
| `AUTH_SECRET` | Yes | Secret for sessions. Generate with `npx auth secret` |
| `NEXTAUTH_URL` | Yes | `http://localhost:3000` locally, your Vercel URL in production |
| `OPENAI_API_KEY` | Yes | From platform.openai.com (chat and embeddings) |
| `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` | Optional | GitHub login |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Optional | Google login |
| `REMOTE_MCP_URL` | Optional | URL of the remote MCP server (ends with `/mcp`). If it is missing or the server is down, Agent Chat uses the database tools only. |

Never commit real values. All `.env*` files are ignored by Git, except `.env.example`.

---

## What I Learned Building This

- **RAG:** embeddings, vector similarity with pgvector, and why a similarity cut-off matters
- **AI Agents:** function calling, a step-limited tool loop, and keeping answers exact by calling real database functions
- **LangGraph:** state, nodes and edges, `interrupt()` for human approval, and saving state in Postgres so a chat survives a restart
- **MCP:** a standard way for AI to use external tools, and how to keep the app working when the MCP server is down
- **Auth:** OAuth with GitHub and Google, why same-email account linking is blocked by default, and role-based access (USER / ADMIN)
- **Structured output:** getting a typed result from the model with a zod schema
- **Streaming:** `streamText` with `smoothStream` and graph streaming
- **Testing and deployment:** Jest tests, Neon branches for schema tests, and deploying on Vercel with environment variables
- **Real problems I fixed:** a host that blocked server-to-server calls (I moved the MCP server to Vercel), and a login that failed after an OAuth error
