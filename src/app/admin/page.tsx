import { auth } from "@/lib/auth";
import { Button } from "@/src/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/src/components/ui/card";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { JSX } from "react";
import { AdminPageClient } from "./admin-page";
import { db } from "@/src/db";
import { links, urlBlacklist, urlManagePage, urlReport } from "@/src/db/schema";
import { desc, eq } from "drizzle-orm";
import { invalidateCache } from "@/src/lib/valkey";

interface ReportItem {
    reportId: number;
    id: string;
    reason: string;
    message: string;
    createdAt: Date;
    redirectUrl: string;
}

interface LinkItem {
    id: string;
    redirectUrl: string;
    managePage: string | null;
}

interface BlacklistItem {
    blacklistId: number;
    pattern: string;
    note: string | null;
    createdAt: Date;
}

/**
 * Sign in an admin user with Better Auth email/password auth.
 * @param formData - The submitted form data from the admin sign-in form.
 */
async function signIn(formData: FormData): Promise<void> {
    "use server";

    /** Submitted email value from the sign-in form. */
    const email = formData.get("email");
    /** Submitted password value from the sign-in form. */
    const password = formData.get("password");

    if (typeof email !== "string" || typeof password !== "string") {
        return;
    }

    try {
        await auth.api.signInEmail({
            body: {
                email,
                password,
            },
            headers: await headers(),
        });
    } catch {
        return;
    }

    redirect("/admin");
}

/**
 * Fetch reports from database.
 * @returns List of reports ordered by latest first.
 */
async function getReports(): Promise<ReportItem[]> {
    try {
        const reports = await db
            .select({
                reportId: urlReport.reportId,
                id: links.id,
                reason: urlReport.reason,
                message: urlReport.message,
                createdAt: urlReport.createdAt,
                redirect_url: links.redirectUrl,
            })
            .from(urlReport)
            .innerJoin(links, eq(urlReport.id, links.id))
            .orderBy(desc(urlReport.createdAt))
            .limit(30);

        return reports.map((report) => ({
            reportId: report.reportId,
            id: report.id,
            reason: report.reason,
            message: report.message,
            createdAt: report.createdAt,
            redirectUrl: report.redirect_url,
        }));
    } catch (error) {
        console.error("Failed to fetch reports:", error);
        return [];
    }
}

/**
 * Fetch shortened links from database.
 * @returns List of shortened links with click counts.
 */
async function getLinks(): Promise<LinkItem[]> {
    try {
        const lnks = await db
            .select({
                id: links.id,
                redirect_url: links.redirectUrl,
                managePage: urlManagePage.managePage,
            })
            .from(links)
            .innerJoin(urlManagePage, eq(links.id, urlManagePage.id))
            .limit(50)
            .orderBy(desc(links.id));

        return lnks.map((link) => ({
            id: link.id,
            redirectUrl: link.redirect_url,
            managePage: link.managePage ?? null,
        }));
    } catch (error) {
        console.error("Failed to fetch links:", error);
        return [];
    }
}

/**
 * Fetch URL blacklist entries from database.
 * @returns List of URL blacklist entries ordered by latest first.
 */
async function getBlacklistEntries(): Promise<BlacklistItem[]> {
    try {
        const entries = await db
            .select()
            .from(urlBlacklist)
            .limit(100)
            .orderBy(desc(urlBlacklist.createdAt));

        return entries.map((entry) => ({
            blacklistId: entry.blacklistId,
            pattern: entry.pattern,
            note: entry.note,
            createdAt: entry.createdAt,
        }));
    } catch (error) {
        console.error("Failed to fetch blacklist entries:", error);
        return [];
    }
}

/**
 * Ensure the current request has an authenticated admin session.
 * @throws Error when no session exists.
 */
async function requireSession(): Promise<void> {
    /** Current Better Auth session for this request. */
    const session = await auth.api.getSession({
        headers: await headers(),
    });

    if (!session) {
        throw new Error("Unauthorized");
    }
}

async function deleteReport(reportId: number): Promise<void> {
    "use server";

    await requireSession();

    try {
        await db.delete(urlReport).where(eq(urlReport.reportId, reportId));
    } catch (error) {
        console.error("Failed to delete report:", error);
        throw new Error("Failed to delete report", { cause: error });
    }
}

/**
 * Add a URL pattern to the blocklist.
 * @param pattern - The URL pattern to block.
 * @param note - Optional note about why this pattern is blocked.
 */
async function blockURL(
    pattern: string,
    note?: string | null,
): Promise<BlacklistItem> {
    "use server";

    await requireSession();

    const trimmedPattern = pattern.trim().toLowerCase();
    const trimmedNote = (note ?? "").trim();

    if (!trimmedPattern) {
        throw new Error("Pattern is required");
    }

    if (trimmedPattern.length > 255) {
        throw new Error("Pattern must be 255 characters or fewer");
    }

    if (trimmedNote && trimmedNote.length > 255) {
        throw new Error("Note must be 255 characters or fewer");
    }

    try {
        await db
            .insert(urlBlacklist)
            .values({ pattern: trimmedPattern, note: trimmedNote || null });
        await invalidateCache("cache:blacklist");

        const entry = (
            await db
                .select()
                .from(urlBlacklist)
                .where(eq(urlBlacklist.pattern, trimmedPattern))
        ).at(0);

        if (!entry) {
            throw new Error();
        }

        return {
            blacklistId: entry.blacklistId,
            pattern: entry.pattern,
            note: entry.note,
            createdAt: entry.createdAt,
        };
    } catch (error) {
        console.error("Failed to add pattern to blocklist:", error);
        throw new Error("Failed to add pattern to blocklist", { cause: error });
    }
}

/**
 * Remove a URL pattern from the blocklist.
 * @param blacklistId - The blacklist entry ID.
 */
async function removeBlockedURL(blacklistId: number): Promise<void> {
    "use server";

    await requireSession();

    if (!Number.isInteger(blacklistId) || blacklistId <= 0) {
        throw new Error("Invalid blacklist entry ID");
    }

    try {
        await db
            .delete(urlBlacklist)
            .where(eq(urlBlacklist.blacklistId, blacklistId));
        await invalidateCache("cache:blacklist");
    } catch (error) {
        console.error("Failed to remove pattern from blocklist:", error);
        throw new Error("Failed to remove pattern from blocklist", {
            cause: error,
        });
    }
}

/**
 * Delete a shortened link.
 * @param linkId - The ID of the link to delete.
 */
async function deleteLink(linkId: string): Promise<void> {
    "use server";

    await requireSession();

    if (!linkId || linkId.trim().length === 0) {
        throw new Error("Link ID is required");
    }

    try {
        await db.delete(links).where(eq(links.id, linkId.trim()));
        await invalidateCache(`cache:url:${linkId.trim()}`);
    } catch (error) {
        console.error("Failed to delete link:", error);
        throw new Error("Failed to delete link", { cause: error });
    }
}

/**
 * Admin route entry page.
 * Shows admin content when authenticated, otherwise shows the login form.
 * @returns A protected admin page or sign-in UI.
 */
export default async function SignInPage(): Promise<JSX.Element> {
    /** Current Better Auth session for this request. */
    const session = await auth.api.getSession({
        headers: await headers(),
    });

    if (session) {
        const [reports, links, blacklistEntries] = await Promise.all([
            getReports(),
            getLinks(),
            getBlacklistEntries(),
        ]);

        return (
            <AdminPageClient
                initialReports={reports}
                initialLinks={links}
                initialBlacklistEntries={blacklistEntries}
                blockURL={blockURL}
                removeBlockedURL={removeBlockedURL}
                deleteLink={deleteLink}
                deleteReport={deleteReport}
            />
        );
    } else {
        return (
            <main className="container mx-auto flex min-h-[70dvh] items-center justify-center px-4 py-10">
                <Card className="w-full max-w-md">
                    <CardHeader>
                        <CardTitle>Admin Page Sign-In</CardTitle>
                        <CardDescription>
                            Sign in to access the admin dashboard.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={signIn} className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="email">Email</Label>
                                <Input
                                    id="email"
                                    name="email"
                                    type="email"
                                    placeholder="admin@example.com"
                                    autoComplete="email"
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="password">Password</Label>
                                <Input
                                    id="password"
                                    name="password"
                                    type="password"
                                    autoComplete="current-password"
                                    required
                                />
                            </div>
                            <Button type="submit" className="w-full">
                                Sign In
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </main>
        );
    }
}
