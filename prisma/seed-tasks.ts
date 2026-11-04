// ── TaskFlow Seed Script ─────────────────────────────────────────────────────
// Purpose:
//   1. Delete ALL existing tasks for the user (clears embeddings, task-tags too)
//   2. Insert 1000 realistic tasks assigned to the given userId
//
// Run with:
//   npx ts-node --compiler-options '{"module":"CommonJS"}' prisma/seed-tasks.ts
//                              or
//   npx ts-node --compiler-options "{\"module\":\"CommonJS\"}" prisma/seed-tasks.ts
// ─────────────────────────────────────────────────────────────────────────────

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// ── Target user ──────────────────────────────────────────────────────────────
// This is the userId from the User table — all 1000 tasks will belong to this user
const TARGET_USER_ID = "cmqgoclja00002tjdcj5v1twc";

// ── Realistic task data pools ─────────────────────────────────────────────────
// Mixed across categories: work, dev, design, personal, learning, meetings, bugs

const taskTitles: string[] = [
    // Development tasks
    "Set up CI/CD pipeline for staging environment",
    "Fix memory leak in dashboard component",
    "Implement JWT refresh token rotation",
    "Add rate limiting to public API endpoints",
    "Migrate user auth from v4 to NextAuth v5",
    "Write unit tests for taskService functions",
    "Refactor pagination logic in task list",
    "Upgrade Node.js from v18 to v22",
    "Fix CORS issue on production API",
    "Add TypeScript strict mode to tsconfig",
    "Implement optimistic UI updates for task creation",
    "Debug slow query on task search endpoint",
    "Add Redis caching for user session data",
    "Create reusable Button component with variants",
    "Set up Prisma connection pooling for Neon DB",
    "Fix broken mobile layout on dashboard",
    "Add error boundary to AI chat components",
    "Implement dark mode toggle",
    "Write API documentation for all routes",
    "Add input validation with Zod to all forms",
    "Fix hydration mismatch in server components",
    "Implement task bulk delete feature",
    "Add keyboard shortcut for creating new task",
    "Set up Sentry for error tracking",
    "Optimize bundle size with dynamic imports",
    "Add infinite scroll to task list",
    "Fix date timezone issue in createdAt display",
    "Implement task activity feed",
    "Add CSV export for task data",
    "Create admin dashboard with user analytics",

    // AI / ML tasks
    "Integrate Claude API as alternative to OpenAI",
    "Improve RAG chunk size for better retrieval",
    "Add streaming support to agent-chat route",
    "Test LangGraph agent with 100+ concurrent users",
    "Fine-tune system prompt for task creation agent",
    "Add fallback when OpenAI rate limit is hit",
    "Implement conversation history persistence",
    "Evaluate GPT-4o vs GPT-4o-mini response quality",
    "Add token usage tracking per user",
    "Build vector similarity threshold tuning tool",
    "Implement hybrid search — vector + keyword",
    "Add AI-generated task priority suggestions",
    "Test embedding model accuracy on task data",
    "Implement MCP tool for Google Calendar sync",
    "Add LangSmith tracing to LangGraph agent",

    // Design tasks
    "Create onboarding flow wireframes",
    "Design empty state for task list",
    "Update color palette to match brand guidelines",
    "Design mobile-first task card component",
    "Create loading skeleton for dashboard",
    "Review accessibility of AI chat interface",
    "Design notification system UI",
    "Update typography scale in Tailwind config",
    "Create icon set for task priority levels",
    "Design settings page layout",

    // Testing tasks
    "Write E2E tests for login flow with Playwright",
    "Add integration tests for RAG chat route",
    "Test task CRUD operations with Supertest",
    "Set up test database with Docker",
    "Write snapshot tests for task card component",
    "Test AI agent with edge case prompts",
    "Add load testing with k6 for API routes",
    "Fix flaky test in pagination component",
    "Write tests for NextAuth session handling",
    "Add coverage reporting to CI pipeline",

    // DevOps / deployment
    "Set up staging environment on Vercel",
    "Configure custom domain for production",
    "Add health check endpoint for monitoring",
    "Set up automated database backups",
    "Configure environment variables in Vercel dashboard",
    "Set up GitHub Actions for automated testing",
    "Add Docker support for local development",
    "Monitor Neon DB connection limits",
    "Set up log aggregation with Datadog",
    "Review and rotate all API keys",

    // Meetings / planning
    "Prepare demo for portfolio showcase",
    "Write project retrospective document",
    "Plan Phase 5 deliverables and timeline",
    "Review Phase 4 completion checklist",
    "Schedule mock interview with mentor",
    "Update resume with new AI skills",
    "Prepare answers for LangGraph interview questions",
    "Review RAG vs Agent tradeoffs for interview",
    "Create portfolio presentation slides",
    "Write blog post about MCP implementation",

    // Personal / learning
    "Complete LangChain JS course on DeepLearning.AI",
    "Read Vercel AI SDK v7 changelog",
    "Study pgvector indexing strategies",
    "Watch Next.js 15 release talk",
    "Review TypeScript generics deep dive",
    "Practice system design — AI app architecture",
    "Read about LangGraph multi-agent patterns",
    "Study prompt injection attack prevention",
    "Learn about vector database alternatives",
    "Research job openings for Full Stack AI Engineer",
];

const descriptions: string[] = [
    "This is a high priority item that needs immediate attention.",
    "Blocked by infrastructure team — waiting for access.",
    "Part of the Q4 performance improvement initiative.",
    "Required before the next production release.",
    "Carry over from last sprint — needs to be closed this week.",
    "Quick win — estimated 2 hours to complete.",
    "Needs design review before implementation starts.",
    "Dependency for 3 other tasks in the backlog.",
    "Research spike — output is a decision document.",
    "Technical debt item — improve code maintainability.",
    "User reported this bug in production last week.",
    "Required for GDPR compliance audit.",
    "Performance issue affecting users with 500+ tasks.",
    "New feature requested by beta testers.",
    "Security hardening task from last pentest report.",
    "Needs unit tests before merge.",
    "Improvement based on AI chat user feedback.",
    "Part of the RAG accuracy improvement plan.",
    "Recommended by Vercel support for optimization.",
    "Identified during code review session.",
    "",   // Some tasks have no description — that is realistic
    "",
    "",
    "",
    "",
];

const statuses: string[] = ["Todo", "InProgress", "Done"];
const priorities: string[] = ["High", "Medium", "Low"];

// ── Status distribution: roughly 60% Todo, 20% InProgress, 20% Done ──────────
// This gives a realistic task board feel
function getWeightedStatus(): string {
    const randomNumber = Math.random();
    if (randomNumber < 0.60) return "Todo";
    if (randomNumber < 0.80) return "InProgress";
    return "Done";
}

// ── Priority distribution: 20% High, 50% Medium, 30% Low ────────────────────
function getWeightedPriority(): string {
    const randomNumber = Math.random();
    if (randomNumber < 0.20) return "High";
    if (randomNumber < 0.70) return "Medium";
    return "Low";
}

// ── Pick a random item from any array ────────────────────────────────────────
function pickRandom<T>(array: T[]): T {
    return array[Math.floor(Math.random() * array.length)];
}

// ── Generate a random past date within the last 6 months ─────────────────────
function getRandomPastDate(): Date {
    const now = new Date();
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(now.getMonth() - 6);
    const randomTimestamp =
        sixMonthsAgo.getTime() +
        Math.random() * (now.getTime() - sixMonthsAgo.getTime());
    return new Date(randomTimestamp);
}

// ── Main seed function ────────────────────────────────────────────────────────
async function main() {
    console.log("🗑️  Step 1: Deleting all existing tasks for user...");

    // Delete TaskTag records first (foreign key dependency)
    const deletedTaskTags = await prisma.taskTag.deleteMany({
        where: {
            task: {
                userId: TARGET_USER_ID,
            },
        },
    });
    console.log(`   ✅ Deleted ${deletedTaskTags.count} task-tag records`);

    // Delete all tasks — cascade also clears embeddings (they are columns on Task)
    const deletedTasks = await prisma.task.deleteMany({
        where: {
            userId: TARGET_USER_ID,
        },
    });
    console.log(`   ✅ Deleted ${deletedTasks.count} tasks (including embeddings)`);

    console.log("\n🌱 Step 2: Seeding 1000 new tasks...");

    // Build array of 1000 task objects
    const tasksToCreate = Array.from({ length: 1000 }, (_, index) => {
        // Cycle through titles so we get variety — also add index number to make unique
        const baseTitleIndex = index % taskTitles.length;
        const cycleNumber = Math.floor(index / taskTitles.length) + 1;
        const title =
            cycleNumber === 1
                ? taskTitles[baseTitleIndex]
                : `${taskTitles[baseTitleIndex]} (${cycleNumber})`;
        // 👆 First cycle: "Fix memory leak in dashboard component"
        // Second cycle: "Fix memory leak in dashboard component (2)"
        // This keeps titles realistic but avoids exact duplicates

        const createdAt = getRandomPastDate();
        // 👆 Spread tasks across last 6 months — not all on same day

        return {
            title,
            description: pickRandom(descriptions) || null,
            status: getWeightedStatus(),
            priority: getWeightedPriority(),
            userId: TARGET_USER_ID,
            createdAt,
            updatedAt: createdAt,
        };
    });

    // Insert in batches of 100 — avoids hitting DB connection limits
    const BATCH_SIZE = 100;
    let totalInserted = 0;

    for (let batchIndex = 0; batchIndex < tasksToCreate.length; batchIndex += BATCH_SIZE) {
        const batch = tasksToCreate.slice(batchIndex, batchIndex + BATCH_SIZE);

        await prisma.task.createMany({
            data: batch,
        });

        totalInserted += batch.length;
        console.log(`   ✅ Inserted ${totalInserted} / 1000 tasks...`);
    }

    // ── Final summary ─────────────────────────────────────────────────────────
    const finalCount = await prisma.task.count({
        where: { userId: TARGET_USER_ID },
    });

    const todoCount = await prisma.task.count({
        where: { userId: TARGET_USER_ID, status: "Todo" },
    });
    const inProgressCount = await prisma.task.count({
        where: { userId: TARGET_USER_ID, status: "InProgress" },
    });
    const doneCount = await prisma.task.count({
        where: { userId: TARGET_USER_ID, status: "Done" },
    });

    console.log("\n🎉 Seed complete!");
    console.log(`   Total tasks: ${finalCount}`);
    console.log(`   Todo:        ${todoCount}`);
    console.log(`   InProgress:  ${inProgressCount}`);
    console.log(`   Done:        ${doneCount}`);
}

// ── Run and disconnect ────────────────────────────────────────────────────────
main()
    .catch((error) => {
        console.error("❌ Seed failed:", error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
