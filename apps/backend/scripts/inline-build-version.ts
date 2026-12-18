/**
 * Writes the app version into the compiled backend, the way Vite's `define` does for the frontend. The release build
 * passes APP_VERSION; the running backend never reads it from the environment.
 *
 * Usage: tsx scripts/inline-build-version.ts <compiled build-version.js>
 */
import { existsSync, writeFileSync } from "node:fs";

const compiledModule = process.argv[2];
if (!compiledModule || !existsSync(compiledModule)) {
    // A moved or renamed source module must fail the build instead of shipping without a version.
    throw new Error(`Cannot inline the build version: compiled module "${compiledModule}" does not exist`);
}

const version = process.env["APP_VERSION"];
const literal = version ? JSON.stringify(version) : "undefined";
writeFileSync(compiledModule, `export const BUILD_VERSION = ${literal};\n`);
