# TaskFlow — AI-Powered Task Management App

> A full-stack task management app with 3 different AI integrations — RAG, AI Agent, and LangGraph streaming agent.

🔗 **Live Demo:** [taskflow-two-sooty.vercel.app](https://taskflow-two-sooty.vercel.app)

---

## What is TaskFlow?

TaskFlow is a production-ready task management app where you can create, track, and manage your tasks — and talk to an AI assistant that actually understands your real data.

Built as a **Full Stack AI Engineer** portfolio project. It covers the full journey from a basic CRUD app to a production AI-integrated application.

---

## ✨ Key Features

- ✅ Create, update, delete and track tasks with status and priority
- ✅ Pagination, search and filter tasks
- ✅ Secure login with NextAuth v5 (email + password)
- ✅ 3 different AI chat modes — RAG, Agent, LangGraph
- ✅ Real-time streaming AI responses
- ✅ Remote MCP server with live location + weather tools
- ✅ Fully deployed on Vercel + Neon DB (PostgreSQL)

---

## 🤖 AI Features — 3 Different Approaches

This is the core learning of this project — 3 different ways to integrate AI, each solving a different problem.

### 1. RAG Chat (Retrieval Augmented Generation)
> *"Find tasks that match what I mean, not just what I typed"*

- Converts your question into a vector (numbers that represent meaning)
- Searches your tasks database using **semantic similarity** (pgvector)
- Passes the matching tasks to OpenAI → gets a contextual answer
- Streams the answer word by word with **Vercel AI SDK v7** `streamText` + `smoothStream`
- The answer is sent as a plain text stream. The match info (RAG type, tasks found, best match) travels in response headers, and the chat screen reads the stream with `fetch`
- **Best for:** "Show me tasks related to design work" — finds meaning, not keywords

### 2. AI Agent Chat (Function Calling)
> *"Let AI call your real database functions to get exact answers"*

- AI decides which tool to call — `getTaskStats`, `createTask`, `updateTask`, `deleteTask`
- Calls your actual Prisma DB functions and gets real data
- Also connected to a **Remote MCP Server** for live location + weather
- Built with **Vercel AI SDK v7** — `generateText`, `createMCPClient`, `stopWhen`
- **Best for:** "How many tasks are done this week?" — exact counts, CRUD actions

### 3. LangGraph Agent Chat (Graph-based Streaming Agent)
> *"Production-grade agent with full control over every reasoning step"*

- Built with **LangChain + LangGraph** — a proper graph framework
- Each step (Think → Act → Observe → Answer) is a node in a graph
- Streams tokens word by word as the graph runs — real-time response
- Uses `agent.stream()` with `toUIMessageStream` from `@ai-sdk/langchain`
- **Best for:** Complex multi-step reasoning with full visibility into agent decisions

---

## 🛠 Tech Stack

| Category | Technologies |
|----------|-------------|
| Frontend | Next.js 15, React 18, TypeScript, TailwindCSS |
| Backend | Next.js API Routes, REST APIs |
| Database | PostgreSQL (Neon DB), Prisma ORM, pgvector |
| Auth | NextAuth v5 |
| AI APIs | OpenAI GPT-4o-mini |
| AI Frameworks | LangChain, LangGraph, Vercel AI SDK v7 |
| AI Concepts | RAG, AI Agents, MCP, Function Calling, Streaming |
| MCP Server | Custom Remote MCP Server (Render) — location + weather tools |
| Deployment | Vercel (frontend + API), Neon DB (PostgreSQL) |

---

## 🏗 Project Architecture

```
taskflow/
├── app/
│   ├── api/ai/
│   │   ├── agent-chat/      → Vercel AI SDK agent (function calling)
│   │   ├── rag-chat/        → RAG with pgvector semantic search
│   │   └── langgraph-chat/  → LangGraph ReAct streaming agent
│   ├── dashboard/           → Main task management page
│   ├── langgraph-chat/      → Standalone LangGraph chat page
│   └── components/
│       ├── AiChat/          → Shared AI chat hook + components
│       └── Dashboard/       → Task list, header, AI panel
├── lib/
│   ├── taskService.ts       → All DB operations (Prisma)
│   ├── embeddings.ts        → Vector embedding pipeline
│   └── langchainHelpers.ts  → LangChain message converter
└── prisma/
    └── schema.prisma        → DB schema with pgvector
```

---

## 🚀 Run Locally

```bash
# 1. Clone the repo
git clone https://github.com/Tkamal03/taskflow.git
cd taskflow

# 2. Install dependencies
npm install

# 3. Set up environment variables
cp .env.example .env.local
# Fill in your values (see below)

# 4. Run database migrations
npx prisma migrate dev

# 5. Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## 🔑 Environment Variables

```env
AUTH_SECRET=           # Generate: npx auth secret
NEXTAUTH_URL=          # http://localhost:3000 (dev) or your Vercel URL (prod)
DATABASE_URL=          # Neon PostgreSQL connection string
NEXT_PUBLIC_APP_NAME=  # Your app name
OPENAI_API_KEY=        # From platform.openai.com
REMOTE_MCP_URL=        # Your deployed MCP server URL
```

---

## 💡 What I Learned Building This

- How RAG works — embeddings, vector similarity, pgvector
- How AI Agents work — ReAct pattern, tool calling, multi-step reasoning
- How LangGraph works — graph nodes, edges, state management
- How MCP works — standard way for AI to use external tools
- Real streaming with Vercel AI SDK and LangGraph
- Production deployment with environment variables, Neon DB, and Vercel
