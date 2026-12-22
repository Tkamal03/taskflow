"use client";

// ─── Imports ──────────────────────────────────────────────────────────────────
import ReactMarkdown from "react-markdown";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApprovalChat } from "@/app/components/ApprovalChat/useApprovalChat";
import ApprovalCard from "@/app/components/ApprovalChat/ApprovalCard";

// ─── LangGraph Approval Chat Page ─────────────────────────────────────────────
// Page at /langgraph-approvals
// The AI can read tasks freely. For create / update / delete it stops and
// asks for your approval first. The page only draws what the hook gives it.

export default function LangGraphApprovalsPage() {
    // All the logic lives in the hook. The page stays small.
    const {
        messages,
        pendingApproval,
        status,
        errorMessage,
        isLoadingChat,
        streamingText,
        sendMessage,
        decideApproval,
        startNewChat,
    } = useApprovalChat();

    // inputText — what the user is typing right now
    const [inputText, setInputText] = useState<string>("");

    // Ref to the scroll area, so we can scroll to the bottom
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    // Scroll down when messages, the card, the status, or the live text change
    useEffect(() => {
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }
    }, [messages, pendingApproval, status, streamingText]);

    // isSending — a request is running (show dots, disable buttons)
    const isSending = status === "sending";
    // isInputLocked — the user cannot type: loading, sending, or waiting for approval
    const isInputLocked = isLoadingChat || status !== "idle";

    // ── Form submit: send the typed message ──────────────────────────────────
    function handleFormSubmit(formEvent: React.FormEvent) {
        formEvent.preventDefault();
        const trimmedInput = inputText.trim();
        if (!trimmedInput || isInputLocked) return;
        void sendMessage(trimmedInput);
        setInputText("");
    }

    // ── New chat: clear the screen and the typed text ────────────────────────
    function handleNewChat() {
        startNewChat();
        setInputText("");
    }

    // Starter questions on the empty screen
    const suggestionChips = [
        "How many tasks do I have?",
        "Create a task called Review approvals",
        "Delete the task called Review approvals",
    ];

    return (
        <div className="flex flex-col h-screen bg-gradient-to-br from-[#EEF4FC] via-[#E3EDFA] to-[#DCE9FA]">

            {/* ── Header ───────────────────────────────────────────────────── */}
            <div className="bg-white/55 backdrop-blur-md border-b border-white/70 px-6 py-3.5 flex items-center justify-between flex-shrink-0">
                <div>
                    <h1 className="text-sm font-semibold text-[#1E293B]">Approval Chat</h1>
                    <p className="text-xs text-[#64748B]">The AI asks before it changes your tasks</p>
                </div>

                <div className="flex items-center gap-2">
                    {/* New chat button */}
                    <button
                        type="button"
                        onClick={handleNewChat}
                        className="px-3 py-1.5 rounded-lg bg-white/60 hover:bg-white/90 text-xs text-[#4C3D8F] transition-colors"
                    >
                        New chat
                    </button>

                    {/* Back to dashboard */}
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
            </div>

            {/* ── Messages Scroll Area ──────────────────────────────────────── */}
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-6">
                <div className="max-w-2xl mx-auto">

                    {/* Loading the saved chat */}
                    {isLoadingChat && (
                        <p className="text-sm text-[#64748B] text-center py-20">Loading chat...</p>
                    )}

                    {/* Empty state */}
                    {!isLoadingChat && messages.length === 0 && !pendingApproval && (
                        <div className="flex flex-col items-center justify-center py-20 text-center">
                            <h2 className="text-lg font-semibold text-[#1E293B] mb-2">Approval Chat Ready</h2>
                            <p className="text-sm text-[#64748B] max-w-sm mb-6">
                                Ask about your tasks. When I want to create, update or delete, I will ask you first.
                            </p>
                            <div className="flex flex-wrap justify-center gap-2">
                                {suggestionChips.map((chipText) => (
                                    <button
                                        key={chipText}
                                        type="button"
                                        onClick={() => void sendMessage(chipText)}
                                        disabled={isInputLocked}
                                        className="px-3 py-1.5 rounded-full bg-white/70 border border-[#E8E5FF] text-xs text-[#4C3D8F] hover:bg-[#F3F0FF] disabled:opacity-50 transition-colors"
                                    >
                                        {chipText}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Message bubbles */}
                    <div className="flex flex-col gap-4">
                        {messages.map((chatMessage, messageIndex) => (
                            <div
                                key={`${messageIndex}-${chatMessage.role}`}
                                className={`flex ${chatMessage.role === "user" ? "justify-end" : "justify-start"}`}
                            >
                                <div
                                    className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${chatMessage.role === "user"
                                        ? "bg-[#4C3D8F] text-white rounded-br-sm"
                                        : "bg-white/80 text-[#1E293B] border border-[#E8E5FF] rounded-bl-sm"
                                        }`}
                                >
                                    {chatMessage.role === "user" ? (
                                        <p className="whitespace-pre-wrap">{chatMessage.content}</p>
                                    ) : (
                                        <div className="
                                            [&_p]:my-1
                                            [&_ul]:my-1 [&_ul]:pl-4 [&_ul]:list-disc
                                            [&_ol]:my-1 [&_ol]:pl-4 [&_ol]:list-decimal
                                            [&_li]:my-0.5
                                            [&_strong]:font-semibold [&_strong]:text-[#1E293B]
                                            [&_code]:bg-[#E8E5FF] [&_code]:px-1 [&_code]:rounded [&_code]:text-[12px]
                                        ">
                                            <ReactMarkdown>{chatMessage.content}</ReactMarkdown>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}

                        {/* Approval card: shown only while the server waits for a decision */}
                        {pendingApproval && (
                            <ApprovalCard
                                approval={pendingApproval}
                                isBusy={isSending}
                                onDecision={(approved) => void decideApproval(approved)}
                            />
                        )}

                        {/* Live answer: the AI words appear here while the answer is arriving.
                            When the saved chat arrives, this bubble disappears and the
                            same text shows as a normal message. */}
                        {streamingText && (
                            <div className="flex justify-start">
                                <div className="max-w-[80%] px-4 py-2.5 rounded-2xl rounded-bl-sm text-sm leading-relaxed bg-white/80 text-[#1E293B] border border-[#E8E5FF]">
                                    <div className="
                                        [&_p]:my-1
                                        [&_ul]:my-1 [&_ul]:pl-4 [&_ul]:list-disc
                                        [&_ol]:my-1 [&_ol]:pl-4 [&_ol]:list-decimal
                                        [&_li]:my-0.5
                                        [&_strong]:font-semibold [&_strong]:text-[#1E293B]
                                        [&_code]:bg-[#E8E5FF] [&_code]:px-1 [&_code]:rounded [&_code]:text-[12px]
                                    ">
                                        <ReactMarkdown>{streamingText}</ReactMarkdown>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Thinking dots: only while we wait for the FIRST word */}
                        {isSending && !streamingText && (
                            <div className="flex justify-start">
                                <div className="bg-white/80 border border-[#E8E5FF] rounded-2xl rounded-bl-sm px-4 py-3">
                                    <div className="flex items-center gap-1.5">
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

                    {/* Error text from the server */}
                    {errorMessage && (
                        <p className="text-xs text-red-600 mb-2 text-center" role="alert">
                            {errorMessage}
                        </p>
                    )}

                    <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
                        <input
                            type="text"
                            value={inputText}
                            onChange={(changeEvent) => setInputText(changeEvent.target.value)}
                            placeholder={
                                status === "waiting_for_approval"
                                    ? "Approve or reject the action above first"
                                    : "Ask about your tasks..."
                            }
                            maxLength={500}
                            disabled={isInputLocked}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-[#E8E5FF] bg-white/80 text-sm text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#4C3D8F]/20 focus:border-[#4C3D8F] disabled:opacity-50 transition-all"
                        />
                        <button
                            type="submit"
                            disabled={isInputLocked || !inputText.trim()}
                            className="w-10 h-10 rounded-xl bg-[#4C3D8F] hover:bg-[#3D2F7F] disabled:opacity-40 flex items-center justify-center transition-colors flex-shrink-0"
                            aria-label="Send message"
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
                                <path d="M22 2L11 13M22 2L15 22L11 13L2 9L22 2Z" />
                            </svg>
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
