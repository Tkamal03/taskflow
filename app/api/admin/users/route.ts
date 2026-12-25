// app/api/admin/users/route.ts
// GET /api/admin/users — returns all users. ADMIN only.

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";

export async function GET() {
    const roleCheck = await requireRole("ADMIN");
    // 👆 Not logged in → 401. Logged in but not ADMIN → 403.
    if (!roleCheck.ok) return roleCheck.response;
    // 👆 If not allowed, send the error response and stop here

    try {
        const users = await prisma.user.findMany({
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
                // 👆 "select" = pick ONLY these columns.
                // We never select "password". The hash must never leave the server.
                _count: { select: { tasks: true } },
                // 👆 Counts each user's tasks. SQL idea: COUNT(*) per user.
            },
            orderBy: { createdAt: "desc" },
            // 👆 Newest users first
        });

        return NextResponse.json({ success: true, users });
    } catch (error) {
        console.error("Admin users error:", error);
        return NextResponse.json(
            { success: false, message: "Failed to load users" },
            { status: 500 }
        );
    }
}
