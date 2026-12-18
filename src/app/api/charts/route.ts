import { db } from "@/src/db";
import { linkClickCount, urlManagePage } from "@/src/db/schema";
import { isRateLimited, tooManyRequestsResponse } from "@/src/lib/rate";
import { ChartsResponse } from "@/src/types";
import { and, eq, gte, lte } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";

/** Year/month query pair validator (year: 1970-9999, month: 1-12). */
const periodValidator = z.object({
    year: z
        .string()
        .regex(/^\d+$/)
        .transform(Number)
        .pipe(z.int().min(1970).max(9999)),
    month: z
        .string()
        .regex(/^\d+$/)
        .transform(Number)
        .pipe(z.int().min(1).max(12)),
});

/**
 * Return daily click aggregates for a link within a date range.
 *
 * Route: `GET /api/charts`
 * Query parameters:
 * - `id` (required): management id
 * - `startYear` and `startMonth` (required): start period, year 1970-9999 and month 1-12
 * - `endYear` and `endMonth` (optional, used only when both are given): end period, year 1970-9999 and month 1-12
 *
 * Returns:
 * - 200 with `{ data: Array<{ date: string, sum: number }> }`
 * - 400 when required query parameters are missing or invalid
 *
 * @param request Incoming Next.js request containing chart query parameters.
 * @returns JSON response with aggregated click data.
 */
export async function GET(
    request: NextRequest,
): Promise<NextResponse<ChartsResponse>> {
    if (await isRateLimited("read")) {
        return tooManyRequestsResponse();
    }

    const searchParams = request.nextUrl.searchParams;
    const startYear = searchParams.get("startYear");
    const startMonth = searchParams.get("startMonth");
    const endYear = searchParams.get("endYear");
    const endMonth = searchParams.get("endMonth");
    const id = searchParams.get("id");

    let startDate: Date;

    if (!id) {
        return NextResponse.json(
            {
                success: false,
                message: "Bad Request: id required",
            },
            { status: 400 },
        );
    }

    if (startYear && startMonth) {
        const startPeriod = periodValidator.safeParse({
            year: startYear,
            month: startMonth,
        });
        if (!startPeriod.success) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Bad Request: invalid startYear or startMonth",
                },
                { status: 400 },
            );
        }

        // 시작일 계산
        startDate = new Date(
            startPeriod.data.year,
            startPeriod.data.month - 1,
            1,
        );
    } else {
        return NextResponse.json(
            {
                success: false,
                message: "Bad Request: startYear and startMonth is required",
            },
            { status: 400 },
        );
    }

    let endDate: Date;

    if (endYear && endMonth) {
        const endPeriod = periodValidator.safeParse({
            year: endYear,
            month: endMonth,
        });
        if (!endPeriod.success) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Bad Request: invalid endYear or endMonth",
                },
                { status: 400 },
            );
        }

        // 해당 월의 마지막 순간 (day 0은 전월 마지막 날을 의미하므로 1-based month를 그대로 사용)
        endDate = new Date(
            endPeriod.data.year,
            endPeriod.data.month,
            0,
            23,
            59,
            59,
            999,
        );
    } else {
        const currentDate = new Date();
        endDate = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth(),
            currentDate.getDate(),
            23,
            59,
            59,
            999,
        );
    }

    // ORM을 사용하여 기간 내의 모든 클릭 데이터 가져오기
    const clicks = await db
        .select({ date: linkClickCount.date })
        .from(linkClickCount)
        .innerJoin(urlManagePage, eq(linkClickCount.id, urlManagePage.id))
        .where(
            and(
                eq(urlManagePage.managePage, id),
                gte(linkClickCount.date, startDate),
                lte(linkClickCount.date, endDate),
            ),
        )
        .orderBy(linkClickCount.date);

    // JavaScript로 일별 그룹화 및 집계
    const dailyData = new Map<string, number>();

    clicks.forEach((click) => {
        const date = new Date(click.date);

        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        const dayKey = `${year}-${month}-${day}`;

        dailyData.set(dayKey, (dailyData.get(dayKey) || 0) + 1);
    });

    // Map을 배열로 변환하고 날짜순 정렬
    const data = Array.from(dailyData.entries())
        .map(([date, sum]) => ({ date, sum }))
        .sort((a, b) => a.date.localeCompare(b.date));
    // 정리된 데이터를 NextResponse로 반환
    return NextResponse.json({
        success: true,
        message: "Successful.",
        data,
    });
}
