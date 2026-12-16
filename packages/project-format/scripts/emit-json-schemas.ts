import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REGISTERED_SCHEMAS } from "../src/schema-registry.js";

const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema";
const schemasDirectory = path.resolve(import.meta.dirname, "../schemas");
const writtenFiles: string[] = [];

for (const { kind, version, schema } of REGISTERED_SCHEMAS) {
    const directory = path.join(schemasDirectory, kind);
    mkdirSync(directory, { recursive: true });
    const filePath = path.join(directory, `${version}.json`);
    writeFileSync(filePath, `${JSON.stringify({ $schema: DRAFT_2020_12, ...schema }, null, 4)}\n`);
    writtenFiles.push(filePath);
}

execFileSync("oxfmt", ["--write", ...writtenFiles], { stdio: "inherit" });
