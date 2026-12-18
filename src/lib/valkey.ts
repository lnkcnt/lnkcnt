import { GlideClient } from "@valkey/valkey-glide";

const clientPromise = GlideClient.createClient({
    addresses: [
        {
            host: process.env.VALKEY_HOST ?? "localhost",
            port: Number(process.env.VALKEY_PORT ?? 6379),
        },
    ],
    credentials: {
        username: process.env.VALKEY_USERNAME,
        password: process.env.VALKEY_PASSWORD ?? "",
    },
});

export function getValkey() {
    return clientPromise;
}

/**
 * Remove a cached value from Valkey. Errors are logged, not thrown.
 * @param key Cache key to delete.
 */
export async function invalidateCache(key: string): Promise<void> {
    try {
        const valkey = await getValkey();
        await valkey.del([key]);
    } catch (error) {
        console.error("Failed to invalidate cache:", error);
    }
}
