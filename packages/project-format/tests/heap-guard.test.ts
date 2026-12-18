import { spawnSync } from "node:child_process";
import { join } from "node:path";

const SCRIPT = join(import.meta.dirname, "fixtures", "heap-guard.script.ts");
const TSX = join(import.meta.dirname, "..", "node_modules", ".bin", "tsx");

describe("parseProjectFile memory", () => {
    it("parses a valid file with millions of waypoints within a small heap", () => {
        const child = spawnSync(TSX, [SCRIPT], {
            env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=256" },
            encoding: "utf8",
            timeout: 55_000,
        });
        expect({ status: child.status, stdout: child.stdout }).toEqual({ status: 0, stdout: "ok" });
    }, 60_000);
});
