import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { loadConfig } from "@/src/lib/config";

const DEFAULT_CONFIG = {
    rate_limit: {
        write: { max: 30, window_seconds: 3600 },
        read: { max: 300, window_seconds: 60 },
    },
};

let tempDir: string;

/**
 * Write a config file into the test temp directory.
 * @param name File name to create.
 * @param content File body.
 * @returns Absolute path of the created file.
 */
function writeConfigFile(name: string, content: string): string {
    const filePath = path.join(tempDir, name);
    writeFileSync(filePath, content);
    return filePath;
}

describe("loadConfig", () => {
    beforeAll(() => {
        tempDir = mkdtempSync(path.join(os.tmpdir(), "lnkcnt-config-"));
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    test("loads values from a valid file", () => {
        const filePath = writeConfigFile(
            "valid.toml",
            [
                "[rate_limit.write]",
                "max = 5",
                "window_seconds = 60",
                "",
                "[rate_limit.read]",
                "max = 50",
                "window_seconds = 30",
            ].join("\n"),
        );

        expect(loadConfig(filePath)).toEqual({
            rate_limit: {
                write: { max: 5, window_seconds: 60 },
                read: { max: 50, window_seconds: 30 },
            },
        });
    });

    test("returns defaults without error when the file is missing", () => {
        const errorSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => undefined);

        const config = loadConfig(path.join(tempDir, "missing.toml"));

        expect(config).toEqual(DEFAULT_CONFIG);
        expect(errorSpy).not.toHaveBeenCalled();
    });

    test("returns defaults and logs an error when a value is invalid", () => {
        const errorSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => undefined);
        const filePath = writeConfigFile(
            "invalid-value.toml",
            ["[rate_limit.write]", "max = 0", "window_seconds = 60"].join("\n"),
        );

        expect(loadConfig(filePath)).toEqual(DEFAULT_CONFIG);
        expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    test("returns defaults and logs an error when the TOML is malformed", () => {
        const errorSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => undefined);
        const filePath = writeConfigFile("malformed.toml", "[rate_limit");

        expect(loadConfig(filePath)).toEqual(DEFAULT_CONFIG);
        expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    test("fills entries missing from a partial file with defaults", () => {
        const filePath = writeConfigFile(
            "partial.toml",
            ["[rate_limit.write]", "max = 7", "window_seconds = 120"].join(
                "\n",
            ),
        );

        expect(loadConfig(filePath)).toEqual({
            rate_limit: {
                write: { max: 7, window_seconds: 120 },
                read: { max: 300, window_seconds: 60 },
            },
        });
    });
});
