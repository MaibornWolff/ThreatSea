/**
 * The build writes the app version into the compiled JavaScript, so a container cannot be given another one at run time.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SCRIPT = join(import.meta.dirname, "..", "scripts", "inline-build-version.ts");
const TSX = join(import.meta.dirname, "..", "node_modules", ".bin", "tsx");

describe("inline-build-version", () => {
    let directory: string;
    let compiledModule: string;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "build-version-"));
        compiledModule = join(directory, "build-version.js");
        writeFileSync(compiledModule, "export const BUILD_VERSION = undefined;\n");
    });

    afterEach(() => {
        rmSync(directory, { recursive: true, force: true });
    });

    function runBuildStep(target: string, appVersion: string | undefined): void {
        const environment = { ...process.env };
        delete environment["APP_VERSION"];
        execFileSync(TSX, [SCRIPT, target], {
            env: appVersion === undefined ? environment : { ...environment, APP_VERSION: appVersion },
            stdio: "pipe",
        });
    }

    async function builtVersion(): Promise<string | undefined> {
        const module = (await import(/* @vite-ignore */ `${pathToFileURL(compiledModule).href}?${Date.now()}`)) as {
            BUILD_VERSION: string | undefined;
        };
        return module.BUILD_VERSION;
    }

    it("writes the version from APP_VERSION into the compiled module", async () => {
        runBuildStep(compiledModule, "2.1.0");

        expect(await builtVersion()).toBe("2.1.0");
    });

    it("writes the version as a string literal, so quotes in it cannot break the code", async () => {
        runBuildStep(compiledModule, '2.1.0"; process.exit(1); "');

        expect(await builtVersion()).toBe('2.1.0"; process.exit(1); "');
    });

    it.each([undefined, ""])("leaves the version undefined when the build has none (%j)", async (appVersion) => {
        runBuildStep(compiledModule, appVersion);

        expect(await builtVersion()).toBeUndefined();
    });

    it("fails the build when the compiled module is missing", () => {
        expect(() => runBuildStep(join(directory, "missing.js"), "2.1.0")).toThrow(/does not exist/);
    });

    it("has no version in the sources, so development and tests run without one", async () => {
        const { BUILD_VERSION } = await import("#config/build-version.js");

        expect(BUILD_VERSION).toBeUndefined();
    });
});
