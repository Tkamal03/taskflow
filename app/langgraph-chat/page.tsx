"use client";

// ─── Imports ──────────────────────────────────────────────────────────────────
// useChat — the main hook that talks to our streaming API route
// UseChatHelpers — the return type from useChat (messages, sendMessage, status)
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "@ai-sdk/react";
import ReactMarkdown from "react-markdown";
// 👆 Renders **bold**, bullet points, etc. as real HTML — same as AiMessageList.tsx

// DefaultChatTransport — the built-in HTTP transport for useChat
// We pass it the URL of our streaming route
// This replaces the old `api: "..."` option that no longer exists in ai@7
import { DefaultChatTransport } from "ai";

import { useSession } from "next-auth/react";
import Link from "next/link";
import { useState, useEffect, useRef, useMemo } from "react";

// ─── LangGraph Agent Chat Page ────────────────────────────────────────────────
// Full-screen standalone page at /langgraph-chat
// Powers a streaming chat with our LangGraph ReAct agent.
//
// How it works:
//   1. User types a message and clicks Send (or presses Enter)
//   2. sendMessage() sends the message to /api/ai/langgraph-chat
//   3. The route runs the LangGraph agent and streams chunks back
//   4. useChat updates `messages` live as each chunk arrives
//   5. The UI re-renders so the user sees text appearing word by word

export default function LangGraphChatPage() {

    // session — get the logged-in user's name to show in the header
    const { data: session } = useSession();

    // scrollContainerRef — ref to the messages scroll area
    // We use it to auto-scroll to the bottom after each new message
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    // inputText — tracks what the user is currently typing in the input box
    // We manage this ourselves with useState because useChat v7 no longer
    // provides `input` or `handleInputChange` — we handle those manually
    const [inputText, setInputText] = useState<string>("");
    // ── Create transport once — useMemo ensures it is NOT recreated on every render
    // If we create new DefaultChatTransport() directly inside useChat(),
    // React creates a NEW transport object every re-render.
    // That resets the chat state and causes duplicate messages.
    const chatTransport = useMemo(
        () => new DefaultChatTransport({ api: "/api/ai/langgraph-chat" }),
        []
    );
    // ── useChat hook ─────────────────────────────────────────────────────────
    // transport: tells useChat WHERE to send messages (our streaming route)
    // DefaultChatTransport is the standard HTTP fetch transport in ai@7
    // In the old API: useChat({ api: "/api/ai/langgraph-chat" })
    // In the new API: useChat({ transport: new DefaultChatTransport({ url: "..." }) })
    //
    // messages: array of all messages in the conversation (user + assistant)
    // sendMessage: function to send a new message — triggers streaming
    // status: "idle" | "submitted" | "streaming" | "error"
    const {
        messages,
        sendMessage,
        status,
    } = useChat({
        transport: chatTransport,  // ← pass the variable, not a new instance
    });

    // ── Auto scroll to bottom when new messages arrive ───────────────────────
    // Every time `messages` changes (new message or streaming chunk),
    // we scroll the messages container to show the latest content
    useEffect(() => {
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }
    }, [messages]);

    // isAgentBusy — true while the agent is thinking or streaming a reply
    // We use this to disable the input and show the loading indicator
    const isAgentBusy = status === "streaming" || status === "submitted";

    // ── Handle form submit ───────────────────────────────────────────────────
    // Called when user presses Enter or clicks the Send button
    // sendMessage({ text: "..." }) is the new ai@7 way to send a message
    // It automatically adds the message to conversation history and triggers streaming
    function handleFormSubmit(formEvent: React.FormEvent) {
        formEvent.preventDefault(); // prevent browser page reload on form submit

        const trimmedInput = inputText.trim();
        if (!trimmedInput || isAgentBusy) return; // do nothing if empty or busy

        sendMessage({ text: trimmedInput }); // send the message to the agent
        setInputText(""); // clear the input box after sending
    }

    // ── Handle chip click ────────────────────────────────────────────────────
    // Suggestion chips send a message directly without typing
    function handleChipClick(chipText: string) {
        if (isAgentBusy) return;
        sendMessage({ text: chipText }); // send chip text as the message
    }

    // suggestionChips — quick starter questions shown on the empty state screen
    const suggestionChips = [
        "How many tasks do I have?",
        "Show my recent tasks",
        "Create a task called Review LangGraph",
        "Show all my tasks",
    ];

    return (
        <div className="flex flex-col h-screen bg-gradient-to-br from-[#EEF4FC] via-[#E3EDFA] to-[#DCE9FA]">

            {/* ── Header ───────────────────────────────────────────────────── */}
            <div className="bg-white/55 backdrop-blur-md border-b border-white/70 px-6 py-3.5 flex items-center justify-between flex-shrink-0">

                {/* Left side — icon and page title */}
                <div className="flex items-center gap-2">

                    {/* Small icon with graph nodes symbol */}
                    <div className="w-6 h-6 rounded-lg bg-[#4C3D8F] flex items-center justify-center">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                            <circle cx="5" cy="12" r="3" stroke="white" strokeWidth="2" />
                            <circle cx="19" cy="5" r="3" stroke="white" strokeWidth="2" />
                            <circle cx="19" cy="19" r="3" stroke="white" strokeWidth="2" />
                            <path d="M8 12h4M14 7l2 3M14 17l2-3" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                    </div>

                    <div>
                        {/* Page title */}
                        <h1 className="text-sm font-semibold text-[#1E293B]">
                            LangGraph Agent
                        </h1>
                        {/* Show user's name if logged in, otherwise show subtitle */}
                        <p className="text-xs text-[#64748B]">
                            {session?.user?.name
                                ? `Hello, ${session.user.name}`
                                : "Stateful AI agent for your tasks"
                            }
                        </p>
                    </div>
                </div>

                {/* Right side — back arrow to dashboard */}
                <Link
                    href="/dashboard"
                    className="w-8 h-8 rounded-lg bg-white/40 hover:bg-white/70 flex items-center justify-center transition-colors"
                    aria-label="Back to dashboard"
                    title="Back to dashboard"
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4C3D8F" strokeWidth="2" strokeLinecap="round">
                        <path d="M19 12H5M12 19l-7-7 7-7" />
                    </svg>
                </Link>
            </div>

            {/* ── Messages Scroll Area ──────────────────────────────────────── */}
            <div
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto px-4 py-6"
            >
                <div className="max-w-2xl mx-auto">

                    {/* Empty state — shown only when no messages exist yet */}
                    {messages.length === 0 && !isAgentBusy && (
                        <div className="flex flex-col items-center justify-center py-20 text-center">

                            {/* Large icon */}
                            <div className="w-14 h-14 rounded-2xl bg-[#4C3D8F] flex items-center justify-center mb-4">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                                    <circle cx="5" cy="12" r="3" stroke="white" strokeWidth="2" />
                                    <circle cx="19" cy="5" r="3" stroke="white" strokeWidth="2" />
                                    <circle cx="19" cy="19" r="3" stroke="white" strokeWidth="2" />
                                    <path d="M8 12h4M14 7l2 3M14 17l2-3" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
                                </svg>
                            </div>

                            <h2 className="text-lg font-semibold text-[#1E293B] mb-2">
                                LangGraph Agent Ready
                            </h2>
                            <p className="text-sm text-[#64748B] max-w-sm mb-6">
                                Ask me about your tasks. I can fetch stats, list tasks, or create new ones.
                            </p>

                            {/* Suggestion chips — click to send a starter message */}
                            <div className="flex flex-wrap justify-center gap-2">
                                {suggestionChips.map((chipText) => (
                                    <button
                                        key={chipText}
                                        onClick={() => handleChipClick(chipText)}
                                        className="px-3 py-1.5 rounded-full bg-white/70 border border-[#E8E5FF] text-xs text-[#4C3D8F] hover:bg-[#F3F0FF] transition-colors"
                                    >
                                        {chipText}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Message list — renders each message bubble */}
                    <div className="flex flex-col gap-4">
                        {messages.map((chatMessage: UIMessage) => {
                            // ── Collect all text parts first ───────────────────────────
                            // We gather text BEFORE rendering so we can skip empty bubbles.
                            // chatMessage.parts is an array — each part has a "type" field.
                            // We only want parts where type === "text" and join them together.
                            const textContent = chatMessage.parts
                                .filter((messagePart: { type: string }) => messagePart.type === "text")
                                .map((messagePart: { type: string; text?: string }) =>
                                    (messagePart as { type: "text"; text: string }).text
                                )
                                .join("");

                            // ── Skip empty assistant bubble ─────────────────────────────
                            // During streaming, assistant message starts with no text yet.
                            // Without this check: empty bubble renders → text fills in → layout shakes.
                            // With this check: bubble only appears once text actually arrives.
                            if (chatMessage.role === "assistant" && !textContent) return null;

                            return (
                                <div
                                    key={chatMessage.id}
                                    className={`flex ${chatMessage.role === "user" ? "justify-end" : "justify-start"}`}
                                >
                                    <div
                                        className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${chatMessage.role === "user"
                                            ? "bg-[#4C3D8F] text-white rounded-br-sm"
                                            : "bg-white/80 text-[#1E293B] border border-[#E8E5FF] rounded-bl-sm"
                                            }`}
                                    >
                                        {chatMessage.role === "user" ? (
                                            // User messages: plain text, no markdown needed
                                            <p className="whitespace-pre-wrap">{textContent}</p>
                                        ) : (
                                            // Assistant messages: render markdown
                                            // [&_p], [&_strong] etc. — Tailwind v4 way to style child elements
                                            // **bold** → <strong>, - item → <li>, etc.
                                            <div className="
                        [&_p]:my-1
                        [&_ul]:my-1 [&_ul]:pl-4 [&_ul]:list-disc
                        [&_ol]:my-1 [&_ol]:pl-4 [&_ol]:list-decimal
                        [&_li]:my-0.5
                        [&_strong]:font-semibold [&_strong]:text-[#1E293B]
                        [&_code]:bg-[#E8E5FF] [&_code]:px-1 [&_code]:rounded [&_code]:text-[12px]
                    ">
                                                <ReactMarkdown>{textContent}</ReactMarkdown>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}

                        {/* Streaming/thinking indicator — shown while agent is working */}
                        {isAgentBusy && (
                            <div className="flex justify-start">
                                <div className="bg-white/80 border border-[#E8E5FF] rounded-2xl rounded-bl-sm px-4 py-3">
                                    <div className="flex items-center gap-1.5">
                                        {/* Three animated bouncing dots */}
                                        <div className="w-1.5 h-1.5 rounded-full bg-[#4C3D8F] animate-bounce" style={{ animationDelay: "0ms" }} />
                                        <div className="w-1.5 h-1.5 rounded-full bg-[#4C3D8F] animate-bounce" style={{ animationDelay: "150ms" }} />
                                        <div className="w-1.5 h-1.5 rounded-full bg-[#4C3D8F] animate-bounce" style={{ animationDelay: "300ms" }} />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* ── Input Area ────────────────────────────────────────────────── */}
            <div className="flex-shrink-0 bg-white/55 backdrop-blur-md border-t border-white/70 px-4 py-4">
                <div className="max-w-2xl mx-auto">

                    {/* Form — handles Enter key and Send button */}
                    <form
                        onSubmit={handleFormSubmit}
                        className="flex items-center gap-2"
                    >
                        {/* Text input — user types here */}
                        <input
                            type="text"
                            value={inputText}
                            onChange={(changeEvent) => setInputText(changeEvent.target.value)}
                            placeholder="Ask about your tasks..."
                            disabled={isAgentBusy}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-[#E8E5FF] bg-white/80 text-sm text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#4C3D8F]/20 focus:border-[#4C3D8F] disabled:opacity-50 transition-all"
                        />

                        {/* Send button — disabled when input is empty or agent is busy */}
                        <button
                            type="submit"
                            disabled={isAgentBusy || !inputText.trim()}
                            className="w-10 h-10 rounded-xl bg-[#4C3D8F] hover:bg-[#3D2F7F] disabled:opacity-40 flex items-center justify-center transition-colors flex-shrink-0"
                            aria-label="Send message"
                        >
                            {/* Send / paper plane icon */}
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
                                <path d="M22 2L11 13M22 2L15 22L11 13L2 9L22 2Z" />
                            </svg>
                        </button>
                    </form>

                    {/* Status text — shown while agent is thinking */}
                    {isAgentBusy && (
                        <p className="text-xs text-[#94A3B8] mt-2 text-center">
                            LangGraph agent is thinking...
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
