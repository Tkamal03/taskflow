// app/api/ai/suggest-priority/route.ts
// Suggests a priority (High, Medium, Low) for a new task.
// Phase 3: the AI answer is now checked by a Zod schema (structured output).

import { NextResponse } from "next/server";
//  Helper for JSON responses in Next.js route handlers

import { generateText, Output, NoObjectGeneratedError, APICallError, RetryError } from "ai";
//  generateText = one AI call
//  Output = tells generateText what shape we want back (Output.object)
//  NoObjectGeneratedError = thrown when the AI could not make a valid object
//  APICallError and RetryError = used below to find a "rate limit" (429) error

import { openai } from "@ai-sdk/openai";
//  The OpenAI provider for the AI SDK (same import as agent-chat/route.ts)

import { auth } from "@/auth";
//  Login check. Always verify the user first.

import { prioritySuggestionSchema } from "@/lib/prioritySuggestionSchema";
//  The schema from step 1: priority = High | Medium | Low, plus reason

// The prompt only explains HOW to choose a priority.
// We no longer explain the JSON shape here. The schema does that now.
const SYSTEM_PROMPT = `You are a task priority analyzer for TaskFlow, a task management app.
Your job is to read a task and choose its priority.

Priority guidelines:
- High: Urgent tasks, blocking other work, has a deadline, affects others, critical bugs
- Medium: Important but not urgent, regular project work, improvements
- Low: Nice to have, minor improvements, no deadline, does not block anything

Rules:
- The reason must be under 15 words.
- Never ask for more information. Always decide from what you have.`;

// Returns true when the error means "too many requests" (HTTP 429).
// The SDK retries 2 times by default. After that it wraps the last error in a RetryError.
function isRateLimitError(error: unknown): boolean {
    const realError = RetryError.isInstance(error) ? error.lastError : error;
    //  If it is a RetryError, look at the last real error inside it
    return APICallError.isInstance(realError) && realError.statusCode === 429;
    //  APICallError has a statusCode (the HTTP status from OpenAI)
}

export async function POST(request: Request) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json(
                { success: false, message: "Not authenticated" },
                { status: 401 }
            );
        }

        const { title, description } = await request.json();
        //  title = task title the user typed, description = optional

        if (!title) {
            return NextResponse.json(
                { success: false, message: "Task title is required" },
                { status: 400 }
            );
        }

        // ── One AI call. The result is already checked against the schema. ──
        const { output: prioritySuggestion } = await generateText({
            model: openai("gpt-4o-mini"),
            //  Same cheap model as before

            output: Output.object({ schema: prioritySuggestionSchema }),
            //  THE KEY LINE: the answer must match the schema, or an error is thrown

            system: SYSTEM_PROMPT,
            prompt: `Task title: "${title}"
Description: "${description || "No description provided"}"`,

            maxOutputTokens: 80,
            //  Small limit, because our answer is tiny (same as before)

            temperature: 0.2,
            //  Low = the same task gets the same priority (same as before)

            timeout: 10000,
            //  Stop after 10 seconds (same as before)
        });

        return NextResponse.json({
            success: true,
            priority: prioritySuggestion.priority,
            //  TypeScript knows this is exactly "High" | "Medium" | "Low"
            reason: prioritySuggestion.reason,
        });
    } catch (error) {
        console.error("Priority suggestion error:", error);

        if (NoObjectGeneratedError.isInstance(error)) {
            //  The AI answered, but not in the shape of our schema
            return NextResponse.json(
                { success: false, message: "The AI did not return a valid priority. Please try again." },
                { status: 502 }
            );
        }

        if (isRateLimitError(error)) {
            return NextResponse.json(
                { success: false, message: "Rate limit reached. Please try again." },
                { status: 429 }
            );
        }

        return NextResponse.json(
            { success: false, message: "Failed to suggest priority" },
            { status: 500 }
        );
    }
}
