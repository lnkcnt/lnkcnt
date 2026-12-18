import { ExpireOptions } from "@valkey/valkey-glide";
import { getValkey } from "./valkey";
import { getConfig } from "./config";
import { NextResponse } from "next/server";

export function tooManyRequestsResponse() {
    return NextResponse.json(
        {
            success: false,
            message: "Too Many Requests. Try again later.",
            reportId: undefined,
        },
        { status: 429 },
    );
}

/**
 * Count a request in the global fixed window of the given bucket and check the limit.
 * The counter is incremented atomically. The window expires only when the key has no expiry yet,
 * so the window is not extended by later requests.
 * @param bucket Limit bucket: `write` for shorten/report/delete, `read` for redirect/manage/charts.
 * @returns `true` when the request exceeds the configured max for the bucket.
 */
export async function isRateLimited(
    bucket: "write" | "read",
): Promise<boolean> {
    const valkey = await getValkey();
    const { max, window_seconds } = getConfig().rate_limit[bucket];
    const key = `rl:${bucket}`;

    const count = await valkey.incr(key);
    await valkey.expire(key, window_seconds, {
        expireOption: ExpireOptions.HasNoExpiry,
    });

    return count > max;
}
