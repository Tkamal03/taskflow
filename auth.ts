import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
// 👆 GitHub login. Reads AUTH_GITHUB_ID and AUTH_GITHUB_SECRET from .env.local by itself
import Google from "next-auth/providers/google";
// 👆 Google login. Reads AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET by itself
import { PrismaAdapter } from "@auth/prisma-adapter";
// 👆 The adapter saves OAuth users and their provider accounts in our database
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
// 👆 bcryptjs — for comparing hashed passwords during login

export const { handlers, signIn, signOut, auth } = NextAuth({
    adapter: PrismaAdapter(prisma),
    // ⭐ NEW — OAuth users are saved in our User table, and the link to GitHub / Google
    // is saved in the Account table

    session: { strategy: "jwt" },
    // ⭐ NEW — must be written down. With an adapter, Auth.js would use "database" sessions.
    // We keep JWT, because our roles and proxy.ts depend on it.

    providers: [
        GitHub,
        // ⭐ NEW — "Continue with GitHub"
        Google,
        // ⭐ NEW — "Continue with Google"
        Credentials({
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" }
            },
            async authorize(credentials) {
                // 👆 authorize — runs when user tries to login with email + password
                // Returns user object if valid, null if invalid

                const { email, password } = credentials as {
                    email: string;
                    password: string;
                };

                // Find user in REAL database
                const user = await prisma.user.findUnique({
                    where: { email }
                    // 👆 findUnique — finds one user by email
                    // Returns null if not found
                });

                if (!user) return null;
                // 👆 User not found — login fails

                if (!user.password) return null;
                // ⭐ NEW — this user signed up with GitHub or Google. They have NO password,
                // so password login must fail. (Also fixes the TypeScript error: password can be null.)

                // Compare password with stored hash
                const passwordMatch = await bcrypt.compare(password, user.password);
                // 👆 bcrypt.compare:
                // First param — what user typed
                // Second param — hash stored in DB
                // Returns true if they match!

                if (!passwordMatch) return null;
                // 👆 Wrong password — login fails

                // Return user data — stored in session
                return {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    // 👆 "USER" or "ADMIN", read from the database
                };
            }
        })
    ],
    callbacks: {
        async jwt({ token, user }) {
            // 👆 jwt callback — runs when token is created
            // "user" exists ONLY at login time. After that, only "token" is available.
            if (user) {
                token.id = user.id;
                // 👆 Store user ID in token
                token.role = user.role;
                // 👆 Store the role in the token.
                // For GitHub / Google, "user" comes from the adapter (our database row),
                // so it has the role too (default USER).
            }
            return token;
        },
        async session({ session, token }) {
            // 👆 session callback — runs when session is accessed
            // Add token data to session here
            if (session.user) {
                session.user.id = token.id ?? "";
                // 👆 "??" gives "" if an old token has no id.
                session.user.role = token.role ?? "USER";
                // 👆 Old tokens (made before roles existed) have no role.
                // We give them the LOWEST role, USER. Never ADMIN by default.
            }
            return session;
        }
    },
    pages: {
        signIn: "/login",
        // 👆 Use our custom login page
        error: "/login",
        // ⭐ NEW — if OAuth fails (for example OAuthAccountNotLinked), come back to our login
        // page with ?error=... in the address. We show a friendly message there in Step 5.
    }
});
