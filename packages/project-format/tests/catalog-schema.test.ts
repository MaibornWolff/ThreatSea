import { Compile } from "typebox/compile";
import { MAX_NAME_LENGTH } from "../src/constraints.js";
import { CatalogFileV1Schema } from "../src/catalog/v1.schema.js";
import "../src/formats.js";
import minimalCatalog from "./fixtures/v1/catalog-minimal.json" with { type: "json" };

const validator = Compile(CatalogFileV1Schema);

function mutated(mutate: (catalog: any) => void): unknown {
    const catalog = structuredClone(minimalCatalog);
    mutate(catalog);
    return catalog;
}

describe("CatalogFileV1Schema", () => {
    it("accepts the minimal fixture", () => {
        expect(validator.Check(minimalCatalog)).toBe(true);
    });

    it("accepts a catalog without $schema and generator", () => {
        expect(
            validator.Check(
                mutated((catalog) => {
                    delete catalog.$schema;
                    delete catalog.generator;
                })
            )
        ).toBe(true);
    });

    it("accepts a generator without a version", () => {
        expect(validator.Check(mutated((catalog) => delete catalog.generator.version))).toBe(true);
    });

    it("accepts a measure with a null probability", () => {
        expect(validator.Check(mutated((catalog) => (catalog.measures[0].probability = null)))).toBe(true);
    });

    it.each([
        ["unknown property at root", (catalog: any) => (catalog.extra = 1), ""],
        ["probability above maximum", (catalog: any) => (catalog.threats[0].probability = 6), "/threats/0/probability"],
        [
            "unknown point of attack",
            (catalog: any) => (catalog.threats[0].pointOfAttack = "NOPE"),
            "/threats/0/pointOfAttack",
        ],
        [
            "generic threat key for a catalog threat",
            (catalog: any) => (catalog.threats[0].key = "T-1"),
            "/threats/0/key",
        ],
        ["empty catalog threat name", (catalog: any) => (catalog.threats[0].name = ""), "/threats/0/name"],
        ["empty catalog measure name", (catalog: any) => (catalog.measures[0].name = ""), "/measures/0/name"],
        ["too long name", (catalog: any) => (catalog.name = "x".repeat(MAX_NAME_LENGTH + 1)), "/name"],
        ["unsupported language", (catalog: any) => (catalog.language = "FR"), "/language"],
        ["wrong $schema", (catalog: any) => (catalog.$schema = "https://example.com/other.json"), "/$schema"],
        ["invalid exportedAt", (catalog: any) => (catalog.generator.exportedAt = "yesterday"), "/generator/exportedAt"],
        ["unknown property in a measure", (catalog: any) => (catalog.measures[0].extra = true), "/measures/0"],
    ])("rejects %s with the exact pointer", (_description, mutate, expectedPointer) => {
        // TypeBox first reports "schema is false" at the offending property, then the additionalProperties error at the object.
        const errors = validator.Errors(mutated(mutate)).filter((error) => error.keyword !== "boolean");
        expect(errors.length).toBeGreaterThan(0);
        expect(errors[0]?.instancePath).toBe(expectedPointer);
    });
});
