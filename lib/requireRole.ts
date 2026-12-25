// lib/requireRole.ts
// Checks "is the user logged in, and do they have the right role?" for API routes.
// Returns either the session (allowed) or a ready-made error response (not allowed).

import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import type { Role } from "@prisma/client";
// 👆 Role = "USER" | "ADMIN" (type only, no runtime code)
import { auth } from "@/auth";

// The result is ONE of two shapes. "ok" tells us which one.
type RoleCheckResult =
    | { ok: true; session: Session }
    // 👆 Allowed. We return the session so the route can use the user id.
    | { ok: false; response: NextResponse };
// 👆 Not allowed. We return the error response, ready to send back.

export async function requireRole(requiredRole: Role): Promise<RoleCheckResult> {
    const session = await auth();
    // 👆 Reads the logged-in user from the cookie (null if not logged in)

    if (!session?.user) {
        // Not logged in at all → 401
        return {
            ok: false,
            response: NextResponse.json(
                { success: false, message: "Not authenticated" },
                { status: 401 }
            ),
        };
    }

    if (session.user.role !== requiredRole) {
        // Logged in, but the role is wrong → 403
        return {
            ok: false,
            response: NextResponse.json(
                { success: false, message: "Forbidden" },
                { status: 403 }
            ),
        };
    }

    return { ok: true, session };
    // 👆 All good. The route continues.
}
