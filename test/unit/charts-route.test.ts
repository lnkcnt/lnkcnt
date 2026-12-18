import { beforeEach, describe, expect, test, vi } from "vitest";

const chartsState = vi.hoisted(() => ({
    clickRows: [] as Array<{ date: Date }>,
}));

vi.mock("@/src/db", () => ({
    db: {
        select: vi.fn(() => ({
            from: vi.fn(() => ({
                innerJoin: vi.fn(() => ({
                    where: vi.fn(() => ({
                        orderBy: vi.fn(async () => chartsState.clickRows),
                    })),
                })),
            })),
        })),
    },
}));

// lte 호출 인자를 기록하기 위해 실제 구현을 유지한 채 mock으로 감싼다.
vi.mock("drizzle-orm", async (importOriginal) => {
    const actual = await importOriginal<typeof import("drizzle-orm")>();
    return {
        ...actual,
        lte: vi.fn(actual.lte),
    };
});

vi.mock("@/src/lib/rate", () => ({
    isRateLimited: () => false,
    tooManyRequestsResponse: () =>
        NextResponse.json(
            {
                success: false,
                message: "Too Many Requests. Try again later.",
                reportId: undefined,
            },
            { status: 429 },
        ),
}));

import { GET } from "@/src/app/api/charts/route";
import { lte } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

function createRequest(query: Record<string, string>) {
    const searchParams = new URLSearchParams(query);
    return {
        nextUrl: {
            searchParams,
        },
    } as NextRequest;
}

describe("GET /api/charts", () => {
    beforeEach(() => {
        chartsState.clickRows = [];
        vi.clearAllMocks();
    });

    test("returns bad request payload when id is missing", async () => {
        const response = await GET(
            createRequest({ startYear: "2026", startMonth: "1" }) as never,
        );
        const payload = (await response.json()) as {
            success: boolean;
            message: string;
        };

        expect(response.status).toBe(400);
        expect(payload.success).toBe(false);
        expect(payload.message).toBe("Bad Request: id required");
    });

    test("returns bad request payload when startYear or startMonth is missing", async () => {
        const response = await GET(createRequest({ id: "abc123" }) as never);
        const payload = (await response.json()) as {
            success: boolean;
            message: string;
        };

        expect(response.status).toBe(400);
        expect(payload.success).toBe(false);
        expect(payload.message).toBe(
            "Bad Request: startYear and startMonth is required",
        );
    });

    test("aggregates clicks by day", async () => {
        chartsState.clickRows = [
            { date: new Date(2026, 0, 1, 10, 0, 0, 0) },
            { date: new Date(2026, 0, 1, 23, 0, 0, 0) },
            { date: new Date(2026, 0, 2, 5, 0, 0, 0) },
        ];

        const response = await GET(
            createRequest({
                id: "abc123",
                startYear: "2026",
                startMonth: "1",
                endYear: "2026",
                endMonth: "1",
            }) as never,
        );
        const payload = (await response.json()) as {
            data: Array<{ date: string; sum: number }>;
        };

        expect(payload.data).toEqual([
            { date: "2026-01-01", sum: 2 },
            { date: "2026-01-02", sum: 1 },
        ]);
    });

    test("returns bad request payload when startMonth is out of range", async () => {
        const response = await GET(
            createRequest({
                id: "abc123",
                startYear: "2026",
                startMonth: "13",
            }) as never,
        );
        const payload = (await response.json()) as {
            success: boolean;
            message: string;
        };

        expect(response.status).toBe(400);
        expect(payload.success).toBe(false);
        expect(payload.message).toBe(
            "Bad Request: invalid startYear or startMonth",
        );
    });

    test("returns bad request payload when startYear is not numeric", async () => {
        const response = await GET(
            createRequest({
                id: "abc123",
                startYear: "abcd",
                startMonth: "1",
            }) as never,
        );
        const payload = (await response.json()) as {
            success: boolean;
            message: string;
        };

        expect(response.status).toBe(400);
        expect(payload.success).toBe(false);
        expect(payload.message).toBe(
            "Bad Request: invalid startYear or startMonth",
        );
    });

    test("uses the last millisecond of endMonth as the upper bound", async () => {
        const response = await GET(
            createRequest({
                id: "abc123",
                startYear: "2026",
                startMonth: "1",
                endYear: "2026",
                endMonth: "1",
            }) as never,
        );

        expect(response.status).toBe(200);
        expect(lte).toHaveBeenCalledTimes(1);
        expect(vi.mocked(lte).mock.calls[0]?.[1]).toEqual(
            new Date(2026, 0, 31, 23, 59, 59, 999),
        );
    });
});
