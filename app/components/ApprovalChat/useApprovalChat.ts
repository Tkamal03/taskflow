"use client";
// ─── useApprovalChat.ts ──────────────────────────────────────────────────────
// The "brain" of the approval chat page.
// The server is the single source of truth: after every call we copy
// `messages` and `pendingApproval` from the server answer.

import { useCallback, useEffect, useRef, useState } from "react";

// ── Types (same shape as the API route answer) ───────────────────────────────
export type ChatMessageForUi = {
    role: "user" | "assistant";
    content: string;
};

export type ApprovalAction = {
    toolCallId: string;
    toolName: string;
    toolArguments: Record<string, unknown>;
    taskTitle: string | null; // title of the task (update/delete only)
};

export type ApprovalForUi = {
    type: string;
    actions: ApprovalAction[];
};

// The 3 states of the chat (the state machine)
export type ChatStatus = "idle" | "sending" | "waiting_for_approval";

const API_URL = "/api/ai/langgraph-approval-chat";
const STORAGE_KEY = "approvalChatId"; // sessionStorage key (one chat per browser tab)

// ── Read the saved chatId, or make a new one ─────────────────────────────────
function getOrCreateChatId(): string {
    let savedChatId: string | null = null;
    try {
        savedChatId = window.sessionStorage.getItem(STORAGE_KEY);
    } catch {
        // sessionStorage can be blocked; we simply make a new id
    }
    if (savedChatId) {
        return savedChatId;
    }
    const newChatId = crypto.randomUUID(); // 36 chars, matches the server rule
    try {
        window.sessionStorage.setItem(STORAGE_KEY, newChatId);
    } catch {
        // ignore
    }
    return newChatId;
}

export function useApprovalChat() {
    // ── State: what the page needs to draw ───────────────────────────────────
    const [messages, setMessages] = useState<ChatMessageForUi[]>([]);
    const [pendingApproval, setPendingApproval] = useState<ApprovalForUi | null>(null);
    const [status, setStatus] = useState<ChatStatus>("idle");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isLoadingChat, setIsLoadingChat] = useState(true);
    const [chatId, setChatId] = useState<string | null>(null);

    // Always holds the newest chatId.
    // We use it to ignore a late server answer that belongs to an OLD chat.
    const activeChatIdRef = useRef<string | null>(null);

    // ── Copy the server answer into our state ────────────────────────────────
    const applyServerState = useCallback(
        (serverData: { messages: ChatMessageForUi[]; pendingApproval: ApprovalForUi | null }) => {
            setMessages(serverData.messages);
            setPendingApproval(serverData.pendingApproval);
            // The server decides: a pending approval means we must wait for the user
            setStatus(serverData.pendingApproval ? "waiting_for_approval" : "idle");
        },
        []
    );

    // ── Load the saved chat from the server (GET) ────────────────────────────
    const loadChat = useCallback(
        async (chatIdToLoad: string) => {
            setIsLoadingChat(true);
            setErrorMessage(null);
            try {
                const response = await fetch(`${API_URL}?chatId=${encodeURIComponent(chatIdToLoad)}`);
                const serverData = await response.json();
                if (activeChatIdRef.current !== chatIdToLoad) return; // old chat, ignore
                if (!response.ok || !serverData.success) {
                    throw new Error(serverData.message ?? "Could not load the chat.");
                }
                applyServerState(serverData);
            } catch (error) {
                if (activeChatIdRef.current !== chatIdToLoad) return;
                setErrorMessage(error instanceof Error ? error.message : "Could not load the chat.");
            } finally {
                if (activeChatIdRef.current === chatIdToLoad) setIsLoadingChat(false);
            }
        },
        [applyServerState]
    );

    // ── When the page opens: find the chatId, then load the saved chat ───────
    // This runs in useEffect (not during render) to avoid a server/browser mismatch.
    useEffect(() => {
        const currentChatId = getOrCreateChatId();
        activeChatIdRef.current = currentChatId;
        setChatId(currentChatId);
        void loadChat(currentChatId);
    }, [loadChat]);

    // ── Send one POST to the server (used by message and by decision) ────────
    const postToServer = useCallback(
        // Returns true when the call worked (or its chat is old), false when it failed
        async (requestBody: { message?: string; approved?: boolean }, statusOnError: ChatStatus): Promise<boolean> => {
            if (!chatId) return true;
            const chatIdAtStart = chatId;
            setStatus("sending");
            setErrorMessage(null);
            try {
                const response = await fetch(API_URL, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ chatId: chatIdAtStart, ...requestBody }),
                });
                const serverData = await response.json();
                if (activeChatIdRef.current !== chatIdAtStart) return true; // user started a new chat
                if (!response.ok || !serverData.success) {
                    throw new Error(serverData.message ?? "Something went wrong.");
                }
                applyServerState(serverData);
                return true;
            } catch (error) {
                if (activeChatIdRef.current !== chatIdAtStart) return true;
                setErrorMessage(error instanceof Error ? error.message : "Something went wrong.");
                setStatus(statusOnError); // go back to the state before the call
                return false;
            }
        },
        [chatId, applyServerState]
    );

    // ── Action 1: send a chat message ────────────────────────────────────────
    const sendMessage = useCallback(
        async (messageText: string) => {
            const cleanText = messageText.trim();
            if (!cleanText || status !== "idle") return; // only when idle
            // Show the user's bubble at once (the server answer will replace the list)
            const messagesBefore = messages;
            setMessages([...messagesBefore, { role: "user", content: cleanText }]);
            const wasSuccessful = await postToServer({ message: cleanText }, "idle");
            // If the call failed, take the user's bubble back
            // (on success the server list already replaced it)
            if (!wasSuccessful) {
                setMessages(messagesBefore);
            }
        },
        [messages, status, postToServer]
    );

    // ── Action 2: Approve (true) or Reject (false) ───────────────────────────
    const decideApproval = useCallback(
        async (approved: boolean) => {
            if (status !== "waiting_for_approval") return; // only when a card is shown
            await postToServer({ approved }, "waiting_for_approval");
        },
        [status, postToServer]
    );

    // ── Action 3: new chat ───────────────────────────────────────────────────
    const startNewChat = useCallback(() => {
        const newChatId = crypto.randomUUID();
        try {
            window.sessionStorage.setItem(STORAGE_KEY, newChatId);
        } catch {
            // ignore
        }
        activeChatIdRef.current = newChatId; // late answers from the old chat are ignored now
        setChatId(newChatId);
        setMessages([]);
        setPendingApproval(null);
        setStatus("idle");
        setErrorMessage(null);
        setIsLoadingChat(false);
    }, []);

    return {
        messages,
        pendingApproval,
        status,
        errorMessage,
        isLoadingChat,
        sendMessage,
        decideApproval,
        startNewChat,
    };
}
