// types/next-auth.d.ts
// Tells TypeScript about the extra fields we add to the NextAuth session and token.
// This file has only types. It adds no code at runtime.

import type { DefaultSession } from "next-auth";
// 👆 DefaultSession = the normal session type (name, email, image). We add to it.

import type { Role } from "@prisma/client";
// 👆 Role = "USER" | "ADMIN". Prisma made this type from our enum in schema.prisma.

declare module "next-auth" {
    // 👆 "Add these fields to the types that live in next-auth"

    interface Session {
        user: {
            id: string;
            // 👆 The user's database id

            role: Role;
            // 👆 "USER" or "ADMIN"
        } & DefaultSession["user"];
        // 👆 "&" joins our fields with the normal ones (name, email, image)
    }

    interface User {
        role: Role;
        // 👆 The user object returned from authorize() must now have a role
    }
}

declare module "@auth/core/jwt" {
    // 👆 Was "next-auth/jwt". In next-auth 5.0.0-beta.31, "next-auth/jwt" only re-exports
    // the JWT type from "@auth/core/jwt". To change the type, we must target where it lives.

    interface JWT {
        id?: string;
        role?: Role;
        // 👆 "?" = optional. An old token (made before this change) has no role,
        // and the compiler now makes us handle that case.
    }
}
