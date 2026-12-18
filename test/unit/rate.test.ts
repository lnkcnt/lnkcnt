import { ExpireOptions } from "@valkey/valkey-glide";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { mockValkey } = vi.hoisted(() => ({
    mockValkey: {
        incr: vi.fn(async () => 1),
        expire: vi.fn(async () => true),
    },
}));

vi.mock("@/src/lib/valkey", () => ({
    getValkey: vi.fn(() => Promise.resolve(mockValkey)),
}));

vi.mock("@/src/lib/config", () => ({
    getConfig: () => ({
        rate_limit: {
            write: { max: 3, window_seconds: 100 },
            read: { max: 2, window_seconds: 10 },
        },
    }),
}));

import { isRateLimited } from "@/src/lib/rate";

describe("isRateLimited", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test("uses a separate key for each bucket", async () => {
        mockValkey.incr.mockResolvedValue(1);

        await isRateLimited("write");
        await isRateLimited("read");

        expect(mockValkey.incr).toHaveBeenNthCalledWith(1, "rl:write");
        expect(mockValkey.incr).toHaveBeenNthCalledWith(2, "rl:read");
    });

    test("allows requests up to max and blocks max + 1", async () => {
        mockValkey.incr.mockResolvedValueOnce(3);
        mockValkey.incr.mockResolvedValueOnce(4);

        expect(await isRateLimited("write")).toBe(false);
        expect(await isRateLimited("write")).toBe(true);
    });

    test("sets expiry with the configured window and only when no expiry exists", async () => {
        mockValkey.incr.mockResolvedValue(1);

        await isRateLimited("read");

        expect(mockValkey.expire).toHaveBeenCalledWith("rl:read", 10, {
            expireOption: ExpireOptions.HasNoExpiry,
        });
    });
});
