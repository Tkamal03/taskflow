"use client";

import { useState, useRef } from "react";
import { Message } from "./AiMessageList";
// 👆 Import Message type from AiMessageList — single source of truth

export type ChatMode = "rag" | "agent";
// 👆 Two modes:
// "rag"   → calls /api/ai/rag-chat   (semantic search, finds similar tasks)
// "agent" → calls /api/ai/agent-chat (function calling, exact DB queries + CRUD)

export function useAiChat(initialMessages: Message[] = [], initialMode: ChatMode = "rag") {
    // ⭐ Custom hook — ALL shared AI chat logic lives here
    // Both dashboard panel AND ai-chat page use this hook

    const [messages, setMessages] = useState<Message[]>(initialMessages);
    const [prompt, setPrompt] = useState("");
    const [loading, setLoading] = useState(false);
    const [mode, setMode] = useState<ChatMode>(initialMode);
    // 👆 Track which mode is active — rag or agent
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    // Decide which API endpoint to call based on current mode
    const apiEndpoint = mode === "agent"
        ? "/api/ai/agent-chat"
        : "/api/ai/rag-chat";
    // 👆 Agent mode = function calling (stats, CRUD)
    // RAG mode = semantic search (find similar tasks)

    // ── Reads a streamed RAG answer and shows it word by word ──────────
    async function readStreamedAnswer(
        streamResponse: Response,          // the response from fetch
        messagesBeforeAnswer: Message[]    // chat messages BEFORE this answer
    ) {
        if (!streamResponse.body) return;
        // 👆 No body = nothing to read

        // ── 1. Badge data comes from the headers (sent first) ──
        const badgeFields = {
            ragType: streamResponse.headers.get("x-rag-type") ?? undefined,
            chunkType: streamResponse.headers.get("x-chunk-type") ?? undefined,
            relevantTasksFound: Number(streamResponse.headers.get("x-relevant-tasks-found") ?? 0),
            highestSimilarity: Number(streamResponse.headers.get("x-highest-similarity") ?? 0),
            // 👆 Headers are always text, so Number(...) changes them back to numbers
        };

        // ── 2. Show an empty assistant message right away (with the badge) ──
        setMessages([
            ...messagesBeforeAnswer,
            { role: "assistant", content: "", ...badgeFields },
        ]);

        // ── 3. Read the body piece by piece ──
        const streamReader = streamResponse.body.getReader();  // reads pieces
        const textDecoder = new TextDecoder();                 // bytes → text
        let answerText = "";                                   // all text so far

        while (true) {
            const { done, value } = await streamReader.read();
            if (done) break;                                   // stream finished

            answerText += textDecoder.decode(value, { stream: true });
            // 👆 stream: true = if a character is cut between two pieces,
            //    keep the half bytes and join them with the next piece

            setMessages([
                ...messagesBeforeAnswer,
                { role: "assistant", content: answerText, ...badgeFields },
            ]);
            // 👆 Replace the last message with the longer text
            //    React re-renders, so the user sees the new words
        }

        // ── 4. Empty answer = the model failed before sending any word ──
        if (!answerText.trim()) {
            setMessages([
                ...messagesBeforeAnswer,
                { role: "assistant", content: "No response from AI. Please try again." },
            ]);
        }
    }

    async function sendMessage(textToSend?: string) {
        const content = textToSend || prompt;

        if (!content.trim() || loading) return;

        const userMessage: Message = { role: "user", content };
        const updatedMessages = [...messages, userMessage];

        setMessages(updatedMessages);
        setPrompt("");
        setLoading(true);

        try {
            const res = await fetch(apiEndpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    prompt: content,
                    history: messages,
                }),
            });

            if (mode === "rag" && res.ok) {
                // ⭐ RAG mode + success = a stream of text, not JSON
                await readStreamedAnswer(res, updatedMessages);
            } else {
                // ⭐ Agent mode, OR any error (401, 400, 500) = JSON
                //    This is your old code, unchanged
                const data = await res.json();

                setMessages([
                    ...updatedMessages,
                    {
                        role: "assistant",
                        content: data.success
                            ? data.message
                            : data.message || "Something went wrong. Please try again.",
                        ragType: data.ragType,
                        chunkType: data.chunkType,
                        relevantTasksFound: data.relevantTasksFound,
                        highestSimilarity: data.highestSimilarity,
                    },
                ]);
            }
        } catch {
            setMessages([
                ...updatedMessages,
                { role: "assistant", content: "Failed to connect to AI. Please try again." },
            ]);
        } finally {
            setLoading(false);
        }
    }

    function clearMessages() {
        setMessages([]);
        setPrompt("");
        // 👆 Also clear sessionStorage if it exists (used by ai-chat page)
        if (typeof window !== "undefined") {
            sessionStorage.removeItem("aiChatHistory");
        }
    }

    return {
        messages,
        setMessages,
        // 👆 setMessages exposed so ai-chat page can restore from sessionStorage
        prompt,
        setPrompt,
        loading,
        scrollContainerRef,
        sendMessage,
        clearMessages,
        mode,
        setMode,
        // 👆 Expose mode + setMode so AiPanel can render the toggle button
    };
}
