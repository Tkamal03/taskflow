"use client";
// ─── useApprovalChat.ts ──────────────────────────────────────────────────────
// The "brain" of the approval chat page.
// The server is the single source of truth: after every call we copy
// `messages` and `pendingApproval` from the server answer.
// The answer arrives as a stream of small lines (see lib/approvalChatStream.ts).
// We show the answer text at a steady speed (smooth reveal), not in bursts.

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
    taskTitle: string | null;
};

export type ApprovalForUi = {
    type: string;
    actions: ApprovalAction[];
};

export type ChatStatus = "idle" | "sending" | "waiting_for_approval";

// One line of the stream from the server (see lib/approvalChatStream.ts)
type StreamEvent =
    | { type: "token"; text: string }
    | { type: "final"; messages: ChatMessageForUi[]; pendingApproval: ApprovalForUi | null }
    | { type: "error"; message: string };

// ── Smooth reveal settings (change these numbers to tune the feel) ───────────
// The shown text moves at: backlog (letters waiting) x CATCH_UP_FACTOR letters per second,
// but never slower than MIN_LETTERS_PER_SECOND and never faster than MAX_LETTERS_PER_SECOND.
const MIN_LETTERS_PER_SECOND = 80;   // short answers: calm, readable speed
const MAX_LETTERS_PER_SECOND = 1500; // long answers: fast, so we do not fall far behind
const CATCH_UP_FACTOR = 4;           // more waiting text = faster reveal
const REVEAL_TICK_MS = 16;           // how often we update the screen (about 60 times a second)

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
    // The assistant answer while it is still arriving (word by word).
    // When the "final" line comes, it is cleared and the saved chat takes over.
    const [streamingText, setStreamingText] = useState("");
    const [chatId, setChatId] = useState<string | null>(null);

    // Always holds the newest chatId.
    // We use it to ignore a late server answer that belongs to an OLD chat.
    const activeChatIdRef = useRef<string | null>(null);

    // ── Smooth reveal: "arrived" text vs "shown" text ────────────────────────
    const arrivedTextRef = useRef("");                 // all text that came from the server
    const shownLengthRef = useRef(0);                  // how many letters we show now (can be a fraction)
    const lastTickTimeRef = useRef(0);                 // time of the last timer tick
    const revealTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const drainWaitersRef = useRef<Array<() => void>>([]); // code waiting until all text is shown

    // Wake up everyone who waits for the reveal to finish
    const resolveDrainWaiters = useCallback(() => {
        const waiters = drainWaitersRef.current;
        drainWaitersRef.current = [];
        waiters.forEach((resolveWaiter) => resolveWaiter());
    }, []);

    // Stop the timer
    const stopRevealTimer = useCallback(() => {
        if (revealTimerRef.current) {
            clearInterval(revealTimerRef.current);
            revealTimerRef.current = null;
        }
    }, []);

    // Clear everything: used for a new request, a new chat, an error, and the end
    const resetReveal = useCallback(() => {
        stopRevealTimer();
        arrivedTextRef.current = "";
        shownLengthRef.current = 0;
        setStreamingText("");
        resolveDrainWaiters(); // do not leave anyone waiting forever
    }, [stopRevealTimer, resolveDrainWaiters]);

    // One tick of the timer: show a few more letters
    const revealTick = useCallback(() => {
        const nowTime = performance.now();
        const elapsedMs = nowTime - lastTickTimeRef.current;
        lastTickTimeRef.current = nowTime;

        const arrivedLength = arrivedTextRef.current.length;
        const waitingLetters = arrivedLength - shownLengthRef.current;

        if (waitingLetters <= 0) {
            // Everything is shown. Stop and tell the waiters.
            stopRevealTimer();
            resolveDrainWaiters();
            return;
        }

        // More waiting text = faster speed (but between the min and the max)
        const lettersPerSecond = Math.min(
            MAX_LETTERS_PER_SECOND,
            Math.max(MIN_LETTERS_PER_SECOND, waitingLetters * CATCH_UP_FACTOR)
        );
        const lettersToAdd = (lettersPerSecond * elapsedMs) / 1000;

        const previousWholeLength = Math.floor(shownLengthRef.current);
        shownLengthRef.current = Math.min(arrivedLength, shownLengthRef.current + lettersToAdd);
        const newWholeLength = Math.floor(shownLengthRef.current);

        // Update the screen only when at least one new letter is shown
        if (newWholeLength !== previousWholeLength) {
            setStreamingText(arrivedTextRef.current.slice(0, newWholeLength));
        }
    }, [stopRevealTimer, resolveDrainWaiters]);

    // Start the timer (if it is not running)
    const startRevealTimer = useCallback(() => {
        if (revealTimerRef.current) return;
        lastTickTimeRef.current = performance.now();
        revealTimerRef.current = setInterval(revealTick, REVEAL_TICK_MS);
    }, [revealTick]);

    // A promise that is done when all arrived text is shown
    const waitUntilAllShown = useCallback((): Promise<void> => {
        if (shownLengthRef.current >= arrivedTextRef.current.length) {
            return Promise.resolve();
        }
        return new Promise<void>((resolveWaiter) => {
            drainWaitersRef.current.push(resolveWaiter);
        });
    }, []);

    // Stop the timer when the page closes
    useEffect(() => stopRevealTimer, [stopRevealTimer]);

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
            resetReveal();
            try {
                const response = await fetch(API_URL, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ chatId: chatIdAtStart, ...requestBody }),
                });

                // Errors BEFORE the stream (401, 400, 409) come as normal JSON
                if (!response.ok || !response.body) {
                    const errorData = await response.json().catch(() => null);
                    throw new Error(errorData?.message ?? "Something went wrong.");
                }

                // ── Read the stream line by line ─────────────────────────────
                const streamReader = response.body.getReader();
                const textDecoder = new TextDecoder();
                let lineBuffer = ""; // text that is not a full line yet
                let finalEvent: Extract<StreamEvent, { type: "final" }> | null = null;

                // Handle ONE line (one JSON object)
                const handleLine = (lineText: string) => {
                    if (!lineText.trim()) return;
                    const streamEvent = JSON.parse(lineText) as StreamEvent;
                    if (activeChatIdRef.current !== chatIdAtStart) return; // old chat, ignore

                    if (streamEvent.type === "token") {
                        // Put the new piece in the "arrived" text. The timer shows it smoothly.
                        arrivedTextRef.current += streamEvent.text;
                        startRevealTimer();
                    } else if (streamEvent.type === "final") {
                        // Keep it. We apply it after all text is shown.
                        finalEvent = streamEvent;
                    } else if (streamEvent.type === "error") {
                        throw new Error(streamEvent.message);
                    }
                };

                while (true) {
                    const { done, value } = await streamReader.read();
                    if (done) break;
                    if (activeChatIdRef.current !== chatIdAtStart) {
                        await streamReader.cancel(); // user started a new chat: stop reading
                        return true;
                    }
                    lineBuffer += textDecoder.decode(value, { stream: true });
                    const completeLines = lineBuffer.split("\n");
                    lineBuffer = completeLines.pop() ?? ""; // the last piece may be half a line
                    for (const completeLine of completeLines) {
                        handleLine(completeLine);
                    }
                }
                handleLine(lineBuffer); // anything left at the end

                if (activeChatIdRef.current !== chatIdAtStart) return true;
                if (!finalEvent) {
                    // The stream ended without the saved chat
                    throw new Error("The answer was cut. Please refresh the page.");
                }

                // Wait until the shown text has caught up with the arrived text.
                // This way the live bubble never jumps when the saved chat takes over.
                await waitUntilAllShown();
                if (activeChatIdRef.current !== chatIdAtStart) return true;

                // Same moment: save the server chat AND remove the live bubble,
                // so the answer never shows twice
                applyServerState(finalEvent);
                resetReveal();
                return true;
            } catch (error) {
                if (activeChatIdRef.current !== chatIdAtStart) return true;
                resetReveal();
                setErrorMessage(error instanceof Error ? error.message : "Something went wrong.");
                setStatus(statusOnError); // go back to the state before the call
                return false;
            }
        },
        [chatId, applyServerState, resetReveal, startRevealTimer, waitUntilAllShown]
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
        resetReveal();
        setStatus("idle");
        setErrorMessage(null);
        setIsLoadingChat(false);
    }, [resetReveal]);

    return {
        messages,
        pendingApproval,
        status,
        errorMessage,
        isLoadingChat,
        streamingText,
        sendMessage,
        decideApproval,
        startNewChat,
    };
}
