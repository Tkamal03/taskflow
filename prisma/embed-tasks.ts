// ── TaskFlow Embedding Script ─────────────────────────────────────────────────
// Purpose:
//   Find all tasks with NULL embedding and generate vectors for them
//   Uses the EXACT same pattern as taskService.ts createTask / updateTask
//
// Run with (in Command Prompt — not PowerShell):
//   npx ts-node --compiler-options "{\"module\":\"CommonJS\"}" prisma/embed-tasks.ts
// ─────────────────────────────────────────────────────────────────────────────

// Load OPENAI_API_KEY from .env.local BEFORE importing anything else
// Using require instead of dotenv package — no install needed
const path = require("path");
require("dotenv").config({ path: path.resolve(process.cwd(), ".env.local") });
// 👆 Reads .env.local from project root — same folder where you run the command

import { PrismaClient } from "@prisma/client";
import OpenAI from "openai";

const prisma = new PrismaClient();

const openaiClient = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    // 👆 Read from .env.local
});

// ── Type for a task row returned from raw SQL query ───────────────────────────
type TaskRow = {
    id: string;
    title: string;
    description: string | null;
    priority: string | null;
    status: string | null;
};

// ── Generate a vector for a piece of text ────────────────────────────────────
// Exact copy from lib/embeddings.ts
async function generateEmbedding(text: string): Promise<number[]> {
    const response = await openaiClient.embeddings.create({
        model: "text-embedding-3-small",
        // 👆 Same model as the app — 1536 dimensions
        input: text,
    });
    return response.data[0].embedding;
}

// ── Build the text to embed ───────────────────────────────────────────────────
// Exact copy from lib/embeddings.ts
function buildTaskText(
    title: string,
    description?: string | null,
    priority?: string | null,
    status?: string | null
): string {
    const parts = [title];
    if (priority) parts.push(`Priority: ${priority}`);
    if (status) parts.push(`Status: ${status}`);
    if (description) parts.push(description);
    return parts.join(". ");
    // 👆 Example: "Fix login bug. Priority: High. Status: Todo. Users can't sign in"
}

// ── Main function ─────────────────────────────────────────────────────────────
async function main() {
    console.log("🔍 Finding tasks with no embedding...");

    // Use raw SQL to find tasks where embedding IS NULL
    // We must use raw SQL because Prisma does not support filtering
    // on Unsupported("vector(1536)") type columns
    const tasksWithoutEmbedding = await prisma.$queryRaw<TaskRow[]>`
        SELECT id, title, description, priority, status
        FROM "Task"
        WHERE embedding IS NULL
    `;

    const totalTasksToEmbed = tasksWithoutEmbedding.length;
    console.log(`   Found ${totalTasksToEmbed} tasks to embed\n`);

    if (totalTasksToEmbed === 0) {
        console.log("✅ All tasks already have embeddings. Nothing to do.");
        return;
    }

    let successCount = 0;
    let errorCount = 0;

    for (let index = 0; index < tasksWithoutEmbedding.length; index++) {
        const currentTask = tasksWithoutEmbedding[index];

        try {
            // Build the text — combines title + priority + status + description
            const textToEmbed = buildTaskText(
                currentTask.title,
                currentTask.description,
                currentTask.priority,
                currentTask.status
            );

            // Call OpenAI — returns 1536 numbers
            const embeddingVector = await generateEmbedding(textToEmbed);

            // Save to DB — exact same pattern as taskService.ts
            await prisma.$executeRaw`
                UPDATE "Task"
                SET embedding = ${`[${embeddingVector.join(",")}]`}::vector
                WHERE id = ${currentTask.id}
            `;

            successCount++;

            // Log progress every 50 tasks
            if (successCount % 50 === 0 || index === totalTasksToEmbed - 1) {
                console.log(`   ✅ Embedded ${successCount} / ${totalTasksToEmbed} tasks...`);
            }

        } catch (error) {
            errorCount++;
            console.error(`   ❌ Failed: "${currentTask.title}"`, error);
            // Continue with next task even if one fails
        }

        // Pause 2 seconds every 100 tasks — avoids OpenAI rate limit
        if ((index + 1) % 100 === 0 && index < totalTasksToEmbed - 1) {
            console.log("   ⏳ Short pause to respect OpenAI rate limits...");
            await new Promise((resolve) => setTimeout(resolve, 2000));
        }
    }

    console.log("\n🎉 Embedding complete!");
    console.log(`   Successfully embedded: ${successCount}`);
    if (errorCount > 0) {
        console.log(`   Failed:               ${errorCount} (run script again to retry)`);
    }
}

// ── Run and disconnect ────────────────────────────────────────────────────────
main()
    .catch((error) => {
        console.error("❌ Script failed:", error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });