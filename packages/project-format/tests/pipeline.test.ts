import {
    parseProjectFileWith,
    CATALOG_UPGRADE_STEPS,
    CURRENT_CATALOG_FORMAT_VERSION,
    CURRENT_PROJECT_FORMAT_VERSION,
    PROJECT_FORMAT_CATALOG_VERSION,
    PROJECT_UPGRADE_STEPS,
    parseProjectFile,
} from "../src/pipeline.js";
import { findOversizedProperty, schemaErrorsToIssues } from "../src/issues.js";
import fullProject from "./fixtures/v1/project-full.json" with { type: "json" };
import { legacyV3Export } from "./builders/legacy-v3.js";

function mutated(mutate: (project: any) => void): unknown {
    const project = structuredClone(fullProject);
    mutate(project);
    return project;
}

function expectFailure(input: unknown, reason: string, stage: string) {
    const result = parseProjectFile(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
        expect({ reason: result.reason, stage: result.stage }).toEqual({ reason, stage });
    }
    return result;
}

describe("parseProjectFile", () => {
    it("accepts the full fixture without upgrade", () => {
        const result = parseProjectFile(fullProject);
        expect(result).toMatchObject({ ok: true, upgradedFrom: null });
    });

    it.each([["text"], [null], [[]], [42]])("rejects the non-object %j at identify", (input) => {
        expectFailure(input, "invalidFile", "identify");
    });

    it("reports a newer project version", () => {
        expectFailure({ $schema: "https://threatsea.invalid/schemas/project/2.json" }, "newerVersion", "identify");
    });

    it.each([[4], [2]])("reports datamodelVersion %s as unsupported", (version) => {
        expectFailure({ datamodelVersion: version }, "unsupportedVersion", "identify");
    });

    it("upgrades a legacy v3 export", () => {
        const result = parseProjectFile(legacyV3Export());
        expect(result).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
        expect(result.ok && result.file.components.map((component) => component.key)).toEqual(["C-1", "C-2"]);
    });

    it("reports a legacy upgrade failure at the upgrade stage", () => {
        const { threats: _threats, ...withoutThreats } = legacyV3Export();
        const result = expectFailure(withoutThreats, "invalidFile", "upgrade");
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/threats", message: expect.stringMatching(/threats/) },
        ]);
    });

    it.each([
        { stage: "integrity", mutate: (legacy: any) => (legacy.threats[0].pointOfAttackId = "poa-missing") },
        { stage: "schema", mutate: (legacy: any) => (legacy.threats[0].probability = 99) },
    ])("marks a legacy $stage failure as referring to the upgraded document", ({ stage, mutate }) => {
        const legacy: any = legacyV3Export();
        mutate(legacy);
        const result = expectFailure(legacy, "invalidFile", stage);
        expect(result).toMatchObject({ upgradedFrom: "legacy-v3" });
    });

    it("does not mark an upgrade-stage failure, whose message refers to the original file", () => {
        const { threats: _threats, ...withoutThreats } = legacyV3Export();
        expect(expectFailure(withoutThreats, "invalidFile", "upgrade")).not.toHaveProperty("upgradedFrom");
    });

    it("does not mark a failure of a current-format file", () => {
        expect(
            expectFailure(
                mutated((project) => (project.extra = 1)),
                "invalidFile",
                "schema"
            )
        ).not.toHaveProperty("upgradedFrom");
    });

    it("never mutates a legacy v3 input", () => {
        const input = legacyV3Export();
        parseProjectFile(input);
        expect(input).toEqual(legacyV3Export());
    });

    it("rejects an unknown datamodelVersion type as unsupported", () => {
        expectFailure({ datamodelVersion: "3" }, "unsupportedVersion", "identify");
    });

    it.each([["https://example.com/x.json"], [5], ["https://threatsea.invalid/schemas/project/0.json"]])(
        "rejects $schema %j as invalidFile",
        (schema) => {
            expectFailure({ $schema: schema }, "invalidFile", "identify");
        }
    );

    it("rejects a file with both $schema and datamodelVersion", () => {
        const result = expectFailure(
            mutated((project) => (project.datamodelVersion = 3)),
            "invalidFile",
            "identify"
        );
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/datamodelVersion", message: 'a file cannot have both "$schema" and "datamodelVersion"' },
        ]);
    });

    it.each([
        [4, 'unsupported datamodelVersion "4"'],
        ["x", 'unsupported datamodelVersion "x"'],
        [{ toString: 1 }, "unsupported datamodelVersion of an object"],
        [[3], "unsupported datamodelVersion of a list"],
    ])("quotes the unsupported datamodelVersion %j", (version, message) => {
        const result = expectFailure({ datamodelVersion: version }, "unsupportedVersion", "identify");
        expect(result.ok === false && result.issues).toEqual([{ pointer: "/datamodelVersion", message }]);
    });

    it("does not clone a current-version file", () => {
        const clone = vi.spyOn(globalThis, "structuredClone");
        try {
            expect(parseProjectFile(fullProject)).toMatchObject({ ok: true });
            expect(clone).not.toHaveBeenCalled();
        } finally {
            clone.mockRestore();
        }
    });

    it("does not clone a Legacy Export that needs no upgrade step after the legacy upgrade", () => {
        const clone = vi.spyOn(globalThis, "structuredClone");
        try {
            expect(parseProjectFile(legacyV3Export())).toMatchObject({ ok: true });
            expect(clone).not.toHaveBeenCalled();
        } finally {
            clone.mockRestore();
        }
    });

    it("upgrades a deeply frozen Legacy Export, so the legacy upgrade never writes to its input", () => {
        const deepFreeze = (value: unknown): unknown => {
            if (typeof value === "object" && value !== null) {
                Object.values(value).forEach(deepFreeze);
                Object.freeze(value);
            }
            return value;
        };
        expect(parseProjectFile(deepFreeze(legacyV3Export()))).toEqual(parseProjectFile(legacyV3Export()));
    });

    it.each([
        [8, false],
        [9, true],
    ])("lists %i unknown properties in objects of their own and says whether more exist", (count, hasMoreIssues) => {
        const input = mutated((project) => {
            const holders = [...project.assets, ...project.threats, ...project.genericThreats, ...project.measures];
            expect(holders.length).toBeGreaterThanOrEqual(count);
            holders.slice(0, count).forEach((holder, index) => (holder[`extra${index}`] = index));
        });
        const result = expectFailure(input, "invalidFile", "schema");
        expect(result.ok === false && result.issues).toHaveLength(8);
        expect(result.ok === false && result.hasMoreIssues).toBe(hasMoreIssues);
    });

    it("lists eight of ten unknown properties, each in an object of its own", () => {
        const input = mutated((project) => {
            const holders = [...project.assets, ...project.threats, ...project.genericThreats, ...project.measures];
            expect(holders.length).toBeGreaterThanOrEqual(10);
            holders.slice(0, 10).forEach((holder, index) => (holder[`extra${index}`] = index));
        });
        const result = expectFailure(input, "invalidFile", "schema");
        expect(result.ok === false && result.issues).toHaveLength(8);
        expect(
            result.ok === false && result.issues.every((issue) => /^unknown property "extra\d"$/.test(issue.message))
        ).toBe(true);
        expect(result.ok === false && result.hasMoreIssues).toBe(true);
    });

    it("lets an unexpected exception in an upgrade step escape", () => {
        const chains = {
            projectSteps: [
                {
                    from: 1,
                    to: 2,
                    upgrade: () => {
                        throw new Error("boom");
                    },
                },
            ],
            catalogSteps: [],
            currentProjectVersion: 2,
            catalogVersionByProjectVersion: { 1: 1, 2: 1 },
        };
        expect(() => parseProjectFileWith(fullProject, chains)).toThrow("boom");
    });

    it("still reports a LegacyUpgradeError as an issue", () => {
        const { threats: _threats, ...withoutThreats } = legacyV3Export();
        expect(parseProjectFile(withoutThreats)).toMatchObject({
            ok: false,
            stage: "upgrade",
            issues: [{ pointer: "/threats" }],
        });
    });

    it("rejects objects with neither marker", () => {
        expectFailure({}, "invalidFile", "identify");
    });

    it("reports a schema violation with its pointer", () => {
        const result = expectFailure(
            mutated((project) => (project.assets[0].key = "bad")),
            "invalidFile",
            "schema"
        );
        expect(result.ok === false && result.issues.map((issue) => issue.pointer)).toContain("/assets/0/key");
    });

    it("reports an integrity violation", () => {
        expectFailure(
            mutated((project) => (project.assets[1].key = "A-1")),
            "invalidFile",
            "integrity"
        );
    });

    it("a failed parse says whether issues were cut off", () => {
        const withDuplicates = (count: number) =>
            mutated((project) => {
                project.assets = Array.from({ length: count + 1 }, () => ({ ...project.assets[0], key: "A-1" }));
            });
        expect(parseProjectFile(withDuplicates(3))).toMatchObject({ ok: false, hasMoreIssues: false });
        expect(parseProjectFile(withDuplicates(60))).toMatchObject({ ok: false, hasMoreIssues: true });
        expect(parseProjectFile({ nothing: 1 })).toMatchObject({ ok: false, hasMoreIssues: false });
    });

    it("caps reported issues at 50", () => {
        const input = mutated((project) => {
            project.assets = Array.from({ length: 200 }, () => ({ ...project.assets[0], key: "A-1" }));
        });
        const result = expectFailure(input, "invalidFile", "integrity");
        expect(result.ok === false && result.issues).toHaveLength(50);
    });

    it("reports a schema failure of a 2,000,000-element array through the size guard with one issue", () => {
        const input = mutated((project) => (project.annotations = Array.from({ length: 2_000_000 }, () => 0)));
        const result = expectFailure(input, "invalidFile", "schema");
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/annotations", message: expect.stringMatching(/too large to check in detail/) },
        ]);
        expect(result.ok === false && result.hasMoreIssues).toBe(false);
    });

    it("reports a schema failure of a huge nested array through the size guard with one issue", () => {
        const input = mutated(
            (project) => (project.pointsOfAttack[0].assets = Array.from({ length: 2_000_000 }, () => 0))
        );
        const result = expectFailure(input, "invalidFile", "schema");
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/pointsOfAttack", message: expect.stringMatching(/too large to check in detail/) },
        ]);
        expect(result.ok === false && result.hasMoreIssues).toBe(false);
    });

    it("reports an invalid object body with millions of keys through the guard", () => {
        const keys: Record<string, number> = {};
        for (let index = 0; index < 3_000_000; index++) {
            keys[`k${index}`] = 0;
        }
        const input = mutated((project) => (project.extra = keys));
        expect(findOversizedProperty(input)).toBe("/extra");
        const result = expectFailure(input, "invalidFile", "schema");
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/extra", message: expect.stringMatching(/too large to check in detail/) },
        ]);
    }, 20_000);

    it("still accepts a valid file that is above the error-report budget", () => {
        const input = mutated(
            (project) => (project.connections[0].waypoints = Array.from({ length: 300_000 }, () => 1))
        );
        expect(parseProjectFile(input)).toMatchObject({ ok: true });
    });

    it("never mutates the input", () => {
        const input = structuredClone(fullProject);
        parseProjectFile(input);
        expect(input).toEqual(fullProject);
    });
});

describe("schemaErrorsToIssues", () => {
    it("names the unknown property and drops the parent additionalProperties error", () => {
        const issues = schemaErrorsToIssues([
            { keyword: "boolean", instancePath: "/project/extra", message: "schema is false" },
            {
                keyword: "additionalProperties",
                instancePath: "/project",
                message: "must not have additional properties",
            },
            { keyword: "type", instancePath: "/other", message: "bad" },
        ]);
        expect(issues).toEqual([
            { pointer: "/project/extra", message: 'unknown property "extra"' },
            { pointer: "/other", message: "bad" },
        ]);
    });

    it("unescapes the property name of an unknown property", () => {
        const issues = schemaErrorsToIssues([
            { keyword: "boolean", instancePath: "/a~1b~0c", message: "schema is false" },
            { keyword: "additionalProperties", instancePath: "", message: "must not have additional properties" },
        ]);
        expect(issues).toEqual([{ pointer: "/a~1b~0c", message: 'unknown property "a/b~c"' }]);
    });

    it("points at the top-level property that exceeds the value budget", () => {
        expect(findOversizedProperty({ "a/b": [[1, 2], [3]], c: [] }, 10)).toBeUndefined();
        expect(
            findOversizedProperty(
                {
                    c: [],
                    "a/b": [
                        [1, 2],
                        [3, 4, 5, 6],
                    ],
                },
                5
            )
        ).toBe("/a~1b");
        expect(findOversizedProperty([1, 2, 3], 2)).toBe("");
    });

    it("counts object properties against the budget", () => {
        expect(findOversizedProperty({ outer: { a: 1, b: 2, c: 3 } }, 3)).toBe("/outer");
    });

    it("keeps the pointer short for deeply nested input", () => {
        let nested: unknown = [1, 2, 3, 4];
        for (let depth = 0; depth < 50_000; depth++) {
            nested = { k: nested };
        }
        expect(findOversizedProperty({ deep: nested }, 1000)).toBe("/deep");
        expect(findOversizedProperty(nested, 1000)).toBe("/k");
        expect(findOversizedProperty({ deep: nested }, 100_000)).toBeUndefined();
    });

    it("stops consuming the errors once the limit is reached", () => {
        let consumed = 0;
        function* endlessErrors() {
            while (true) {
                consumed += 1;
                yield { keyword: "type", instancePath: `/${consumed}`, message: "bad" };
            }
        }
        expect(schemaErrorsToIssues(endlessErrors(), 3)).toHaveLength(3);
        expect(consumed).toBe(4);
    });

    it("reports an unknown property exactly once through the pipeline", () => {
        const result = parseProjectFile(mutated((project) => (project.extra = 1)));
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/extra", message: 'unknown property "extra"' },
        ]);
    });
});

describe("upgrade chains", () => {
    function expectContiguous(steps: { from: number; to: number }[], current: number) {
        let reached = 1;
        for (const step of [...steps].sort((left, right) => left.from - right.from)) {
            expect(step.from).toBe(reached);
            expect(step.to).toBe(step.from + 1);
            reached = step.to;
        }
        expect(reached).toBe(current);
    }

    it("has a contiguous project chain ending at the current version", () => {
        expectContiguous(PROJECT_UPGRADE_STEPS, CURRENT_PROJECT_FORMAT_VERSION);
    });

    it("has a contiguous catalog chain ending at the current version", () => {
        expectContiguous(CATALOG_UPGRADE_STEPS, CURRENT_CATALOG_FORMAT_VERSION);
    });

    it("runs a legacy v3 upgrade through the project and catalog chains", () => {
        const seen: { project?: unknown; catalog?: unknown } = {};
        const result = parseProjectFileWith(legacyV3Export(), {
            projectSteps: [
                {
                    from: 1,
                    to: 2,
                    upgrade: (file) => {
                        seen.project = file;
                        return file;
                    },
                },
            ],
            catalogSteps: [
                {
                    from: 1,
                    to: 2,
                    upgrade: (catalog) => {
                        seen.catalog = catalog;
                        return catalog;
                    },
                },
            ],
            currentProjectVersion: 2,
            catalogVersionByProjectVersion: { 1: 1, 2: 2 },
        });
        expect(result).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
        expect(seen.project).toMatchObject({ $schema: expect.stringContaining("/project/1.json") });
        expect(seen.catalog).toMatchObject({ name: "Legacy catalog", language: "EN" });
    });

    describe("with an injected chain", () => {
        let order: string[] = [];
        beforeEach(() => {
            order = [];
        });
        const step = (from: number) => ({
            from,
            to: from + 1,
            upgrade: (file: unknown) => {
                order.push(`${from}->${from + 1}`);
                return file;
            },
        });
        const chainsOf = (projectSteps: ReturnType<typeof step>[]) => ({
            projectSteps,
            catalogSteps: [],
            currentProjectVersion: 3,
            catalogVersionByProjectVersion: { 1: 1, 2: 1, 3: 1 },
        });
        const olderFile = () => mutated(() => {});

        it("runs the steps in order from the file version to the current version", () => {
            const result = parseProjectFileWith(olderFile(), chainsOf([step(2), step(1)]));
            expect(result).toMatchObject({ ok: true });
            expect(order).toEqual(["1->2", "2->3"]);
        });

        it("lets a gap in the chain escape, as it is a defect in the chain and no problem of the file", () => {
            expect(() => parseProjectFileWith(olderFile(), chainsOf([step(1)]))).toThrow(
                "no project upgrade step from version 2"
            );
        });
    });

    it("maps every project version to a catalog version", () => {
        for (let version = 1; version <= CURRENT_PROJECT_FORMAT_VERSION; version++) {
            expect(PROJECT_FORMAT_CATALOG_VERSION[version]).toBeGreaterThanOrEqual(1);
        }
    });

    it("has a contiguous catalog chain to the catalog version the current project version references", () => {
        const referenced = PROJECT_FORMAT_CATALOG_VERSION[CURRENT_PROJECT_FORMAT_VERSION];
        expect(referenced).toBe(CURRENT_CATALOG_FORMAT_VERSION);
        expectContiguous(CATALOG_UPGRADE_STEPS, referenced as number);
    });

    it("upgrades the catalog to the catalog version the target project version references", () => {
        const catalogCalls: unknown[] = [];
        const result = parseProjectFileWith(fullProject, {
            projectSteps: [{ from: 1, to: 2, upgrade: (file) => file }],
            catalogSteps: [
                {
                    from: 1,
                    to: 2,
                    upgrade: (catalog) => {
                        catalogCalls.push(catalog);
                        return catalog;
                    },
                },
            ],
            currentProjectVersion: 2,
            catalogVersionByProjectVersion: { 1: 1, 2: 2 },
        });
        expect(result).toMatchObject({ ok: true });
        expect(catalogCalls).toEqual([fullProject.catalog]);
    });

    it("leaves the catalog alone when the target project version references the same catalog version", () => {
        const result = parseProjectFileWith(fullProject, {
            projectSteps: [{ from: 1, to: 2, upgrade: (file) => file }],
            catalogSteps: [
                {
                    from: 1,
                    to: 2,
                    upgrade: () => {
                        throw new Error("catalog step must not run");
                    },
                },
            ],
            currentProjectVersion: 2,
            catalogVersionByProjectVersion: { 1: 1, 2: 1 },
        });
        expect(result).toMatchObject({ ok: true });
    });

    it("accepts a project version the injected chain makes current", () => {
        const result = parseProjectFileWith(
            { $schema: "https://threatsea.invalid/schemas/project/2.json" },
            {
                projectSteps: [],
                catalogSteps: [],
                currentProjectVersion: 2,
                catalogVersionByProjectVersion: { 1: 1, 2: 1 },
            }
        );
        expect(result).toMatchObject({ ok: false, stage: "schema" });
    });

    it("treats a $schema version of many digits as newer without converting it", () => {
        const digits = "9".repeat(100_000);
        const start = performance.now();
        const result = parseProjectFile({ $schema: `https://threatsea.invalid/schemas/project/${digits}.json` });
        const elapsed = performance.now() - start;
        expect(result).toMatchObject({ ok: false, reason: "newerVersion", stage: "identify" });
        expect(elapsed).toBeLessThan(1000);
    });

    it("reports a 400-digit project version as newer, pointing at $schema and without Infinity", () => {
        const digits = "9".repeat(400);
        const result = parseProjectFile({ $schema: `https://threatsea.invalid/schemas/project/${digits}.json` });
        expect(result).toMatchObject({ ok: false, reason: "newerVersion", stage: "identify" });
        if (!result.ok) {
            expect(result.issues).toEqual([
                { pointer: "/$schema", message: `project format version "${"9".repeat(63)}…" is newer` },
            ]);
        }
    });

    it("points a newer project version, a bad $schema and an unsupported datamodelVersion at the property", () => {
        const pointerOf = (input: unknown) => {
            const result = parseProjectFile(input);
            return result.ok ? undefined : result.issues[0]?.pointer;
        };
        expect(pointerOf({ $schema: "https://threatsea.invalid/schemas/project/2.json" })).toBe("/$schema");
        expect(pointerOf({ $schema: "nonsense" })).toBe("/$schema");
        expect(pointerOf({ datamodelVersion: 9 })).toBe("/datamodelVersion");
        expect(pointerOf({ other: 1 })).toBe("");
    });
});

describe("schema-stage reporting", () => {
    it("says more issues exist when TypeBox stopped at its error maximum", () => {
        const input = mutated((project) => {
            project.assets = project.assets.map((asset: any) => ({ ...asset, name: 1, description: 1 }));
            project.threats = project.threats.map((threat: any) => ({ ...threat, name: 1, description: 1 }));
        });
        expect(parseProjectFile(input)).toMatchObject({ ok: false, stage: "schema", hasMoreIssues: true });
    });

    it("says no more issues exist for a single schema error", () => {
        const input = mutated((project) => (project.project.name = 1));
        const result = parseProjectFile(input);
        expect(result).toMatchObject({ ok: false, stage: "schema", hasMoreIssues: false });
        expect(result.ok === false && result.issues).toHaveLength(1);
    });

    it("reports a non-matching annotation once, at the annotation", () => {
        const input = mutated((project) => (project.annotations[0].strokeWidth = "x"));
        const result = parseProjectFile(input);
        expect(result.ok).toBe(false);
        if (result.ok) {
            return;
        }
        // Its six branches use up TypeBox's error maximum, so errors past it may be hidden.
        expect(result.hasMoreIssues).toBe(true);
        const messages = result.issues.map((issue) => issue.message).join("\n");
        expect(messages).not.toMatch(/unknown property "(width|height)"|radius/);
        const atAnnotation = result.issues.filter((issue) => issue.pointer === "/annotations/0");
        expect(atAnnotation).toHaveLength(1);
        expect(atAnnotation[0]!.message).toMatch(/rect.*circle.*line.*arrow.*freehand.*text/);
    });

    it("lists an enum failure and the issue after it, and says no more exist", () => {
        const input = mutated((project) => {
            project.project.lineOfToleranceGreen = 7;
            project.assets[0].key = "bad";
        });
        const result = parseProjectFile(input);
        // The enum's 16 errors plus the key's fit the budget with its lookahead, so the list is known to be complete.
        expect(result).toMatchObject({ ok: false, stage: "schema", hasMoreIssues: false });
        expect(result.ok === false && result.issues.map((issue) => issue.pointer)).toEqual([
            "/project/lineOfToleranceGreen",
            "/assets/0/key",
        ]);
        const enumIssue =
            result.ok === false && result.issues.find((issue) => issue.pointer === "/project/lineOfToleranceGreen");
        expect(enumIssue && enumIssue.message).toMatch(/^must be one of 0, 1, 2, .*, …$/);
    });

    it("lists the allowed numbers of a numeric enum unquoted and in ascending order", () => {
        const input = mutated((project) => (project.project.lineOfToleranceRed = 7));
        const result = parseProjectFile(input);
        const enumIssue =
            result.ok === false && result.issues.find((issue) => issue.pointer === "/project/lineOfToleranceRed");
        expect(enumIssue && enumIssue.message).toMatch(/^must be one of 1, 2, 3, 4, 5, 6, 8, 9, 10, 12, …$/);
    });

    it("names every allowed value of a short enum", () => {
        const input = mutated((project) => (project.catalog.language = "XX"));
        expect(parseProjectFile(input)).toMatchObject({
            ok: false,
            stage: "schema",
            issues: [{ pointer: "/catalog/language", message: 'must be one of "EN", "DE"' }],
        });
    });

    it("says more issues exist when two annotation failures used up TypeBox's error maximum", () => {
        const input = mutated((project) => {
            project.annotations[0].x = "x";
            project.annotations[1].y = "y";
        });
        expect(parseProjectFile(input)).toMatchObject({ ok: false, stage: "schema", hasMoreIssues: true });
    });

    it("cuts every segment of an unknown property's pointer to 64 characters", () => {
        const name = "p".repeat(100_000);
        const input = mutated((project) => (project[name] = 1));
        const result = parseProjectFile(input);
        const pointer = result.ok === false ? result.issues[0]!.pointer : "";
        expect(pointer.length).toBeLessThanOrEqual(70);
        expect(pointer.endsWith("…")).toBe(true);
    });

    it("reports a failed non-annotation union once at the union", () => {
        const input = mutated((project) => (project.measureImpacts[0].damage = "x"));
        const result = parseProjectFile(input);
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/measureImpacts/0/damage", message: "must match one of the allowed shapes" },
        ]);
    });
});

describe("annotations of Format Version 1", () => {
    it("stay strict about properties a legacy upgrade would drop", () => {
        const input = mutated((project) => {
            project.annotations[0].selected = true;
            project.annotations[0].fill = null;
        });
        expect(parseProjectFile(input)).toMatchObject({ ok: false, reason: "invalidFile", stage: "schema" });
    });
});

describe("a legacy export without catalog", () => {
    function withoutCatalog(mutate?: (legacy: any) => void) {
        const legacy: any = legacyV3Export({ catalog: null });
        mutate?.(legacy);
        return legacy;
    }

    it("asks for the catalog the project used", () => {
        const result = parseProjectFile(withoutCatalog());
        expect(result).toMatchObject({
            ok: false,
            reason: "catalogRequired",
            stage: "upgrade",
            hasMoreIssues: false,
        });
        expect(result.ok === false && result.issues).toEqual([
            { pointer: "/catalog", message: expect.stringMatching(/choose the catalog/) },
        ]);
    });

    it("upgrades with the chosen catalog's name and language and the file's catalog threats", () => {
        const result = parseProjectFile(withoutCatalog(), { legacyCatalog: { name: "Base", language: "EN" } });
        expect(result).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
        if (result.ok) {
            expect(result.file.catalog.name).toBe("Base");
            expect(result.file.catalog.language).toBe("EN");
            expect(result.file.catalog.threats.map((threat) => threat.name)).toEqual([
                "Credential stuffing",
                "Injection",
            ]);
        }
    });

    it("passes the chosen catalog through parseProjectFileWith", () => {
        const chains = {
            projectSteps: [],
            catalogSteps: [],
            currentProjectVersion: CURRENT_PROJECT_FORMAT_VERSION,
            catalogVersionByProjectVersion: PROJECT_FORMAT_CATALOG_VERSION,
        };
        expect(parseProjectFileWith(withoutCatalog(), chains)).toMatchObject({ reason: "catalogRequired" });
        expect(
            parseProjectFileWith(withoutCatalog(), chains, { legacyCatalog: { name: "Base", language: "EN" } })
        ).toMatchObject({ ok: true });
    });

    it("reports another upgrade error first, so no catalog is asked for in vain", () => {
        const result = parseProjectFile(withoutCatalog((legacy) => (legacy.system.data.components[0].type = true)));
        expect(result).toMatchObject({ ok: false, reason: "invalidFile", stage: "upgrade" });
        expect(result.ok === false && result.issues[0]!.pointer).toBe("/system/data/components/0/type");
    });

    it("reports an upgrade error found after the catalog is read first", () => {
        const result = parseProjectFile(withoutCatalog((legacy) => (legacy.measureImpacts[0].threatId = 9999)));
        expect(result).toMatchObject({ ok: false, reason: "invalidFile", stage: "upgrade" });
    });

    it("reports schema and integrity errors first", () => {
        expect(parseProjectFile(withoutCatalog((legacy) => (legacy.project.name = 1)))).toMatchObject({
            ok: false,
            reason: "invalidFile",
            stage: "schema",
        });
        expect(
            parseProjectFile(withoutCatalog((legacy) => (legacy.threats[0].pointOfAttackId = "poa-missing")))
        ).toMatchObject({ ok: false, reason: "invalidFile", stage: "integrity" });
    });

    it("still rejects a catalog that is neither an object nor null", () => {
        const result = parseProjectFile(legacyV3Export({ catalog: "Base" }));
        expect(result).toMatchObject({ ok: false, reason: "invalidFile", stage: "upgrade" });
    });
});

describe("nesting limit", () => {
    it("rejects nesting deeper than 64 levels before upgrading", () => {
        let nested: unknown = [];
        for (let level = 0; level < 5000; level++) {
            nested = [nested];
        }
        const input = legacyV3Export();
        (input as any).project = { ...(input as any).project, name: nested };
        const result = parseProjectFile(input);
        expect(result).toMatchObject({ ok: false, stage: "identify", reason: "invalidFile", hasMoreIssues: false });
        if (!result.ok) {
            expect(result.issues[0]!.message).toContain("nested deeper than 64 levels");
            expect(result.issues[0]!.message).not.toContain("Maximum call stack size exceeded");
            expect(result.issues[0]!.pointer).toMatch(/^\/project\/name(\/0)+$/);
        }
    });

    it("cuts every segment of the pointer to a deep value to 64 characters", () => {
        const key = "k".repeat(1000);
        let nested: unknown = 1;
        for (let level = 0; level < 70; level++) {
            nested = { [key]: nested };
        }
        const input = legacyV3Export();
        (input as any).project = { ...(input as any).project, name: nested };
        const result = parseProjectFile(input);
        expect(result.ok === false && result.issues[0]!.message).toContain("nested deeper than 64 levels");
        const segments = result.ok === false ? result.issues[0]!.pointer.split("/").slice(1) : [];
        expect(segments).toHaveLength(64);
        expect(segments.every((segment) => segment.length <= 64)).toBe(true);
    });
});
