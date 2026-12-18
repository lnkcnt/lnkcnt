import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "smol-toml";
import * as z from "zod";

/**
 * Request limit rule for one rate limit bucket.
 */
export type RateLimitRule = {
    /** Maximum number of requests allowed per window. */
    max: number;
    /** Window length in seconds. */
    window_seconds: number;
};

/**
 * Parsed server configuration loaded from `lnkcnt.toml`.
 */
export type LnkcntConfig = {
    rate_limit: {
        write: RateLimitRule;
        read: RateLimitRule;
    };
};

const CONFIG_FILE_NAME = "lnkcnt.toml";

/** Defaults used when the file, an entry, or a value is missing or invalid. */
const DEFAULT_CONFIG: LnkcntConfig = {
    rate_limit: {
        write: { max: 30, window_seconds: 3600 },
        read: { max: 300, window_seconds: 60 },
    },
};

const positiveIntegerSchema = z.number().int().positive();

const rateLimitRuleSchema = z.object({
    max: positiveIntegerSchema,
    window_seconds: positiveIntegerSchema,
});

const configFileSchema = z.object({
    rate_limit: z
        .object({
            write: rateLimitRuleSchema.optional(),
            read: rateLimitRuleSchema.optional(),
        })
        .optional(),
});

/**
 * Load and validate a config file. Missing entries fall back to defaults silently.
 * A malformed file or an invalid value is logged and the whole config falls back to defaults.
 * @param filePath Path to the TOML config file.
 * @returns Validated config with defaults applied for missing entries.
 */
export function loadConfig(filePath: string): LnkcntConfig {
    if (!existsSync(filePath)) {
        return structuredClone(DEFAULT_CONFIG);
    }

    let raw: unknown;
    try {
        raw = parse(readFileSync(filePath, "utf8"));
    } catch (error) {
        console.error(
            `Failed to parse ${filePath}. Using default config.`,
            error,
        );
        return structuredClone(DEFAULT_CONFIG);
    }

    const parsed = configFileSchema.safeParse(raw);
    if (!parsed.success) {
        console.error(
            `Invalid config in ${filePath}. Using default config.`,
            parsed.error,
        );
        return structuredClone(DEFAULT_CONFIG);
    }

    const rateLimit = parsed.data.rate_limit;
    return {
        rate_limit: {
            write: rateLimit?.write ?? DEFAULT_CONFIG.rate_limit.write,
            read: rateLimit?.read ?? DEFAULT_CONFIG.rate_limit.read,
        },
    };
}

/** Config cached after the first load. */
let cachedConfig: LnkcntConfig | undefined;

/**
 * Return the server config loaded from `lnkcnt.toml` in the working directory.
 * The file is read once and cached for the lifetime of the process.
 * @returns Cached config object.
 */
export function getConfig(): LnkcntConfig {
    cachedConfig ??= loadConfig(path.join(process.cwd(), CONFIG_FILE_NAME));
    return cachedConfig;
}
