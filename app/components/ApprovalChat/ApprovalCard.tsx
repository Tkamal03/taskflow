"use client";
// ─── ApprovalCard.tsx ────────────────────────────────────────────────────────
// Shows what the AI wants to do and two buttons: Approve and Reject.
// It only draws. The page gives it the data and the click handlers.

import type { ApprovalAction, ApprovalForUi } from "./useApprovalChat";

type ApprovalCardProps = {
    approval: ApprovalForUi;                     // the pending approval from the server
    isBusy: boolean;                             // true while a request is running
    onDecision: (approved: boolean) => void;     // called with true (Approve) or false (Reject)
};

// ── Turn one action into short, clear text for the user ──────────────────────
function describeAction(action: ApprovalAction): { heading: string; details: string[]; isDanger: boolean } {
    const args = action.toolArguments;
    const taskName = action.taskTitle ? `"${action.taskTitle}"` : "this task";

    if (action.toolName === "create_task") {
        const details: string[] = [];
        if (typeof args.priority === "string") details.push(`Priority: ${args.priority}`);
        if (typeof args.status === "string") details.push(`Status: ${args.status}`);
        if (typeof args.description === "string") details.push(`Description: ${args.description}`);
        return { heading: `Create task "${String(args.title ?? "")}"`, details, isDanger: false };
    }

    if (action.toolName === "update_task") {
        const details: string[] = [];
        if (typeof args.status === "string") details.push(`New status: ${args.status}`);
        if (typeof args.priority === "string") details.push(`New priority: ${args.priority}`);
        if (typeof args.description === "string") details.push(`New description: ${args.description}`);
        return { heading: `Update ${taskName}`, details, isDanger: false };
    }

    if (action.toolName === "delete_task") {
        return { heading: `Delete ${taskName}`, details: ["This cannot be undone."], isDanger: true };
    }

    // Unknown tool name: show it as it is (safe fallback)
    return { heading: action.toolName, details: [JSON.stringify(args)], isDanger: false };
}

export default function ApprovalCard({ approval, isBusy, onDecision }: ApprovalCardProps) {
    return (
        <div className="flex justify-start">
            <div className="max-w-[85%] w-full rounded-2xl rounded-bl-sm border border-amber-300 bg-amber-50 px-4 py-3">
                <p className="text-xs font-semibold text-amber-800 mb-2">
                    The AI wants your approval
                </p>

                {/* One block per action */}
                <ul className="flex flex-col gap-2 mb-3">
                    {approval.actions.map((action) => {
                        const { heading, details, isDanger } = describeAction(action);
                        return (
                            <li key={action.toolCallId} className="text-sm text-[#1E293B]">
                                <p className={isDanger ? "font-semibold text-red-700" : "font-semibold"}>
                                    {heading}
                                </p>
                                {details.map((detailLine) => (
                                    <p key={detailLine} className="text-xs text-[#64748B]">
                                        {detailLine}
                                    </p>
                                ))}
                            </li>
                        );
                    })}
                </ul>

                {/* Buttons: disabled while a request is running (no double click) */}
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => onDecision(true)}
                        disabled={isBusy}
                        className="px-4 py-1.5 rounded-lg bg-[#4C3D8F] hover:bg-[#3D2F7F] text-white text-sm disabled:opacity-40 transition-colors"
                    >
                        Approve
                    </button>
                    <button
                        type="button"
                        onClick={() => onDecision(false)}
                        disabled={isBusy}
                        className="px-4 py-1.5 rounded-lg bg-white border border-[#E8E5FF] hover:bg-[#F3F0FF] text-[#4C3D8F] text-sm disabled:opacity-40 transition-colors"
                    >
                        Reject
                    </button>
                </div>
            </div>
        </div>
    );
}
