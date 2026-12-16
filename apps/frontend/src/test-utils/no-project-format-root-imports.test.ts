/**
 * @module no-project-format-root-imports - Keeps the Project File schemas out of the frontend bundle.
 *
 * The root of `@repo/project-format` re-exports the TypeBox schemas, whose modules register formats as a side
 * effect, so a value import from it bundles TypeBox and every schema. The frontend imports values only from a
 * schema-free subpath such as `@repo/project-format/standard-icons`, and types from the root via type-only imports.
 */

const sources = import.meta.glob(["/src/**/*.{ts,tsx}", "!/src/**/*.{test,spec}.{ts,tsx}", "!/src/**/*.d.ts"], {
    query: "?raw",
    import: "default",
    eager: true,
}) as Record<string, string>;

// Built from parts so this file's own source does not match the patterns.
const PACKAGE_ROOT = "@repo/" + "project-format";
const ROOT_SPECIFIER = String.raw`["'\`]` + PACKAGE_ROOT + String.raw`["'\`]`;
const STATEMENT_FROM_ROOT = new RegExp(String.raw`\b(?:import|export)\s+([^;]*?)\s*from\s*` + ROOT_SPECIFIER, "g");
const BARE_OR_DYNAMIC_IMPORT_OF_ROOT = new RegExp(String.raw`\bimport\s*(?:\(\s*)?` + ROOT_SPECIFIER);

// Type-only clauses are erased by the build, so only clauses naming at least one value pull in the schemas.
function isTypeOnlyClause(clause: string): boolean {
    if (/^type\s/.test(clause)) {
        return true;
    }
    const namedMembers = /^\{([^}]*)\}$/.exec(clause)?.[1];
    if (namedMembers === undefined) {
        return false;
    }
    const members = namedMembers
        .split(",")
        .map((member) => member.trim())
        .filter((member) => member !== "");
    return members.length > 0 && members.every((member) => /^type\s/.test(member));
}

function importsValueFromRoot(source: string): boolean {
    if (BARE_OR_DYNAMIC_IMPORT_OF_ROOT.test(source)) {
        return true;
    }
    return [...source.matchAll(STATEMENT_FROM_ROOT)].some(([, clause]) => !isTypeOnlyClause(clause!.trim()));
}

describe("frontend imports of the project format", () => {
    it.each([
        `import { STANDARD_ICON_DATA_URLS } from "${PACKAGE_ROOT}";`,
        `import {\n    first,\n    second,\n} from '${PACKAGE_ROOT}';`,
        `import { type ProjectFileV1, compileProjectFileV1 } from "${PACKAGE_ROOT}";`,
        `import * as projectFormat from "${PACKAGE_ROOT}";`,
        `import "${PACKAGE_ROOT}";`,
        `export { STANDARD_ICON_DATA_URLS } from "${PACKAGE_ROOT}";`,
        `export * from "${PACKAGE_ROOT}";`,
        `const projectFormat = await import("${PACKAGE_ROOT}");`,
        `const projectFormat = await import(\n    '${PACKAGE_ROOT}'\n);`,
    ])("detects a value import from the package root: %s", (source) => {
        expect(importsValueFromRoot(source)).toBe(true);
    });

    it.each([
        `import type { ProjectFileV1 } from "${PACKAGE_ROOT}";`,
        `import { type ProjectFileV1 } from "${PACKAGE_ROOT}";`,
        `import {\n    type ProjectFileV1,\n    type ProjectFileV1Component,\n} from "${PACKAGE_ROOT}";`,
        `export type { ProjectFileV1 } from "${PACKAGE_ROOT}";`,
        `import { first } from "${PACKAGE_ROOT}/standard-icons";`,
        `export { first } from "${PACKAGE_ROOT}/standard-icons";`,
        `const standardIcons = await import("${PACKAGE_ROOT}/standard-icons");`,
    ])("allows a type import or a subpath: %s", (source) => {
        expect(importsValueFromRoot(source)).toBe(false);
    });

    it("no frontend source imports a value from the package root", () => {
        const offenders = Object.entries(sources)
            .filter(([, source]) => importsValueFromRoot(source))
            .map(([filePath]) => filePath);

        expect(
            offenders,
            `These files import values from ${PACKAGE_ROOT}, which bundles TypeBox and every schema into the ` +
                `frontend. Import from a schema-free subpath such as ${PACKAGE_ROOT}/standard-icons instead.`
        ).toEqual([]);
    });
});

describe("the schema-free entry of the project format", () => {
    const packageSources = import.meta.glob("../../../../packages/project-format/src/**/*.ts", {
        query: "?raw",
        import: "default",
        eager: true,
    }) as Record<string, string>;
    const sourceOf = (fileName: string) =>
        Object.entries(packageSources).find(([filePath]) => filePath.endsWith(`/src/${fileName}`))?.[1];

    // The modules a source pulls in through relative imports, followed transitively.
    function reachableSources(entryFileName: string): Record<string, string> {
        const reached: Record<string, string> = {};
        const pending = [entryFileName];
        while (pending.length > 0) {
            const fileName = pending.pop()!;
            const source = sourceOf(fileName);
            if (source === undefined || fileName in reached) {
                continue;
            }
            reached[fileName] = source;
            for (const [, specifier] of source.matchAll(/\bfrom\s*["'](\.[^"']*)["']/g)) {
                pending.push(specifier!.replace(/^\.\//, "").replace(/\.js$/, ".ts"));
            }
        }
        return reached;
    }

    it("reaches no TypeBox and no schema module from the standard icons", () => {
        const reached = reachableSources("standard-icons.ts");

        expect(Object.keys(reached)).toContain("standard-icons.generated.ts");
        expect(Object.keys(reached).filter((fileName) => fileName.endsWith(".schema.ts"))).toEqual([]);
        expect(
            Object.entries(reached)
                .filter(([, source]) => /["']typebox(?:\/[^"']*)?["']/.test(source))
                .map(([fileName]) => fileName)
        ).toEqual([]);
    });

    it("has no frontend source that imports a schema file of the package", () => {
        const offenders = Object.entries(sources)
            .filter(([, source]) => source.includes(PACKAGE_ROOT + "/schemas/"))
            .map(([filePath]) => filePath);

        expect(offenders).toEqual([]);
    });
});
