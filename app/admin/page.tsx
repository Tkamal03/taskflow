// app/admin/page.tsx
// Page at /admin — ADMIN only.
// Purpose: an admin can see all users, their roles, and their task counts.
// This is a Server Component: it runs on the server and reads the database directly.

import Link from "next/link";
import { redirect } from "next/navigation";
// 👆 redirect — sends the visitor to another page (runs on the server)
import { auth } from "@/auth";
import prisma from "@/lib/prisma";

export default async function AdminPage() {
    const session = await auth();
    // 👆 Reads the logged-in user from the cookie

    if (!session?.user) redirect("/login");
    // 👆 Not logged in → login page

    if (session.user.role !== "ADMIN") redirect("/dashboard");
    // 👆 Logged in but NOT admin → back to the dashboard. No data is read.

    const users = await prisma.user.findMany({
        select: {
            id: true,
            name: true,
            email: true,
            role: true,
            createdAt: true,
            // 👆 We never select "password"
            _count: { select: { tasks: true } },
            // 👆 Number of tasks for each user
        },
        orderBy: { createdAt: "desc" },
    });

    return (
        <main className="min-h-screen bg-gradient-to-br from-[#EEF4FC] via-[#E3EDFA] to-[#DCE9FA] p-7">
            <div className="max-w-[1040px] mx-auto">

                {/* Page title + link back to the dashboard */}
                <div className="flex items-center justify-between mb-6">
                    <h1 className="text-2xl font-semibold text-[#1E3A5F] font-display">
                        Admin — Users
                    </h1>
                    <Link
                        href="/dashboard"
                        className="text-sm text-[#4C3D8F] hover:underline"
                    >
                        ← Back to dashboard
                    </Link>
                </div>

                {/* Users table */}
                <div className="bg-white/70 backdrop-blur-md border border-white/70 rounded-2xl overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-[#F1F5F9] text-left text-[#64748B]">
                            <tr>
                                <th className="px-4 py-3 font-medium">Name</th>
                                <th className="px-4 py-3 font-medium">Email</th>
                                <th className="px-4 py-3 font-medium">Role</th>
                                <th className="px-4 py-3 font-medium">Tasks</th>
                                <th className="px-4 py-3 font-medium">Joined</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((user) => (
                                <tr key={user.id} className="border-t border-[#E2E8F0]">
                                    <td className="px-4 py-3 text-[#1E3A5F]">{user.name}</td>
                                    <td className="px-4 py-3 text-[#64748B]">{user.email}</td>
                                    <td className="px-4 py-3">
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-xs font-medium ${user.role === "ADMIN"
                                                    ? "bg-[#4C3D8F] text-white"
                                                    : "bg-[#E2E8F0] text-[#475569]"
                                                }`}
                                        >
                                            {user.role}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-[#1E3A5F]">{user._count.tasks}</td>
                                    <td className="px-4 py-3 text-[#64748B]">
                                        {user.createdAt.toLocaleDateString()}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </main>
    );
}
