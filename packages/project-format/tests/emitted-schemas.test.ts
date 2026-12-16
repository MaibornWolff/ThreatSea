import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { REGISTERED_SCHEMAS } from "../src/schema-registry.js";
import { parseProjectFile } from "../src/pipeline.js";
import fullProject from "./fixtures/v1/project-full.json" with { type: "json" };

const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema";

const addFormats = addFormatsModule as unknown as typeof addFormatsModule.default;
const packageRoot = path.resolve(import.meta.dirname, "..");
const readJson = (filePath: string): unknown => JSON.parse(readFileSync(filePath, "utf8"));

describe("emitted JSON Schemas", () => {
    it.each(REGISTERED_SCHEMAS)(
        "schemas/$kind/$version.json equals the TypeBox schema",
        ({ kind, version, schema }) => {
            expect(readJson(path.join(packageRoot, "schemas", kind, `${version}.json`))).toEqual({
                $schema: DRAFT_2020_12,
                ...JSON.parse(JSON.stringify(schema)),
            });
        }
    );

    it.each(REGISTERED_SCHEMAS)("schemas/$kind/$version.json declares draft 2020-12", ({ kind, version }) => {
        expect(readJson(path.join(packageRoot, "schemas", kind, `${version}.json`))).toMatchObject({
            $schema: DRAFT_2020_12,
        });
    });

    describe("Ajv and TypeBox agree on invalid files", () => {
        const ajv = new Ajv2020({ strict: true });
        addFormats(ajv);
        ajv.addSchema(readJson(path.join(packageRoot, "schemas/catalog/1.json")) as object);
        const validate = ajv.compile(readJson(path.join(packageRoot, "schemas/project/1.json")) as object);

        const invalidFiles: [string, (project: any) => void][] = [
            ["a space-separated exportedAt", (project) => (project.generator.exportedAt = "2024-06-30 12:00:00Z")],
            ["a missing $schema", (project) => delete project.$schema],
            ["an unknown property", (project) => (project.extra = 1)],
            [
                "a component type with COMMUNICATION_INTERFACES",
                (project) => (project.componentTypes[0].pointsOfAttack = ["COMMUNICATION_INTERFACES"]),
            ],
        ];

        it("accepts the unmodified fixture in both", () => {
            expect(validate(structuredClone(fullProject))).toBe(true);
            expect(parseProjectFile(structuredClone(fullProject)).ok).toBe(true);
        });

        it.each(invalidFiles)("rejects %s in both", (_name, mutate) => {
            const project = structuredClone(fullProject);
            mutate(project);
            expect(validate(project)).toBe(false);
            expect(parseProjectFile(project).ok).toBe(false);
        });
    });

    describe("dates without format assertion", () => {
        const ajv = new Ajv2020({ strict: true, validateFormats: false });
        ajv.addSchema(readJson(path.join(packageRoot, "schemas/catalog/1.json")) as object);
        const validate = ajv.compile(readJson(path.join(packageRoot, "schemas/project/1.json")) as object);

        it("accepts the unmodified fixture", () => {
            expect(validate(structuredClone(fullProject))).toBe(true);
        });

        it.each([
            ["scheduledAt with month 13", (project: any) => (project.measures[0].scheduledAt = "2026-13-01")],
            ["scheduledAt with day 32", (project: any) => (project.measures[0].scheduledAt = "2026-01-32")],
            ["scheduledAt in year 0000", (project: any) => (project.measures[0].scheduledAt = "0000-01-01")],
            ["exportedAt with hour 24", (project: any) => (project.generator.exportedAt = "2026-12-08T24:00:00Z")],
            ["exportedAt with minute 60", (project: any) => (project.generator.exportedAt = "2026-12-08T10:60:00Z")],
            ["exportedAt without seconds", (project: any) => (project.generator.exportedAt = "2026-12-08T10:00Z")],
        ])("rejects %s by pattern alone", (_name, mutate) => {
            const project = structuredClone(fullProject);
            mutate(project);
            expect(validate(project)).toBe(false);
        });

        it("accepts exportedAt with and without fractional seconds", () => {
            for (const exportedAt of ["2026-12-08T10:00:00Z", "2026-12-08T10:00:00.123456Z"]) {
                const project = structuredClone(fullProject);
                project.generator.exportedAt = exportedAt;
                expect(validate(project)).toBe(true);
            }
        });
    });

    describe.each([
        { kind: "catalog", prefix: "catalog" },
        { kind: "project", prefix: "project" },
    ])("$kind fixtures", ({ kind, prefix }) => {
        const fixturesDirectory = path.join(packageRoot, "tests/fixtures/v1");
        const fixtureNames = readdirSync(fixturesDirectory).filter(
            (name) => name.startsWith(`${prefix}-`) && name.endsWith(".json")
        );

        it("has at least one fixture", () => {
            expect(fixtureNames.length).toBeGreaterThan(0);
        });

        it.each(fixtureNames)(`%s validates against the emitted ${kind} schema`, (fixtureName) => {
            const ajv = new Ajv2020({ strict: true });
            addFormats(ajv);
            if (kind === "project") {
                ajv.addSchema(readJson(path.join(packageRoot, "schemas/catalog/1.json")) as object);
            }
            const validate = ajv.compile(readJson(path.join(packageRoot, `schemas/${kind}/1.json`)) as object);
            const valid = validate(readJson(path.join(fixturesDirectory, fixtureName)));
            expect(validate.errors).toBeNull();
            expect(valid).toBe(true);
        });
    });
});
