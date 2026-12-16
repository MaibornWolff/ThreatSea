import { checkProjectFileIntegrity } from "./integrity.js";
import {
    boundPointer,
    MAX_CHECKED_VALUES,
    pointerBeyondNestingDepth,
    findOversizedProperty,
    MAX_NESTING_DEPTH,
    quoteValue,
    schemaIssuesOf,
    type FormatIssue,
} from "./issues.js";
import { LegacyUpgradeError } from "./legacy/legacy-input.js";
import {
    CATALOG_REQUIRED_MESSAGE,
    type LegacyCatalogChoice,
    type LegacyUpgradeOptions,
    upgradeLegacyV3,
} from "./legacy/v3-upgrade.js";
import { compileProjectFileV1, type ProjectFileV1 } from "./project/v1.schema.js";
import { SCHEMA_BASE_URL } from "./schema-host.js";
import { isRecord } from "./shared-rules.js";

export type ParseFailureReason = "invalidFile" | "newerVersion" | "unsupportedVersion" | "catalogRequired";
export type ParseStage = "identify" | "upgrade" | "schema" | "integrity";
export type ParseResult =
    | { ok: true; file: ProjectFileV1; upgradedFrom: string | null }
    | {
          ok: false;
          reason: ParseFailureReason;
          stage: ParseStage;
          issues: FormatIssue[];
          /** True when more issues exist than are listed in `issues`; at the schema stage, also when more may exist. */
          hasMoreIssues: boolean;
          /** Set when the issues point into the document upgraded from a Legacy Export, not into the original file. */
          upgradedFrom?: string;
      };

export interface ParseOptions {
    /** The catalog the user chose for a Legacy Export whose `catalog` is null; supplies its name and language. */
    legacyCatalog?: LegacyCatalogChoice;
}

export const CURRENT_PROJECT_FORMAT_VERSION = 1;
export const CURRENT_CATALOG_FORMAT_VERSION = 1;

export interface ProjectUpgradeStep {
    from: number;
    to: number;
    upgrade: (file: unknown) => unknown;
}

export interface CatalogUpgradeStep {
    from: number;
    to: number;
    upgrade: (catalog: unknown) => unknown;
}

export const PROJECT_UPGRADE_STEPS: ProjectUpgradeStep[] = [];
export const CATALOG_UPGRADE_STEPS: CatalogUpgradeStep[] = [];

/** Which Catalog Format Version each Project Format Version embeds. */
export const PROJECT_FORMAT_CATALOG_VERSION: Record<number, number> = { 1: 1 };

const PROJECT_SCHEMA_URI_PATTERN = new RegExp(
    `^${SCHEMA_BASE_URL.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`)}/project/([1-9][0-9]*)\\.json$`
);

type Identification =
    | { kind: "project"; version: number; upgradedFrom: null }
    | { kind: "legacy"; upgradedFrom: string; upgrade: LegacyUpgrade }
    | { kind: "failure"; reason: ParseFailureReason; pointer: string; message: string };

type LegacyUpgrade = (input: unknown, options: LegacyUpgradeOptions) => unknown;

const LEGACY_UPGRADES: Record<number, LegacyUpgrade> = { 3: upgradeLegacyV3 };

function failure(
    reason: ParseFailureReason,
    stage: ParseStage,
    issues: FormatIssue[],
    hasMoreIssues: boolean,
    upgradedFrom: string | null = null
): ParseResult {
    const boundedIssues = issues.map((issue) => ({ ...issue, pointer: boundPointer(issue.pointer) }));
    const result: ParseResult = { ok: false, reason, stage, issues: boundedIssues, hasMoreIssues };
    if (upgradedFrom !== null) {
        result.upgradedFrom = upgradedFrom;
    }
    return result;
}

/** Compares the digits of a project format version with the current one, without converting a huge number to a float. */
function isNewerVersion(digits: string, currentVersion: number): boolean {
    const currentDigits = String(currentVersion);
    if (digits.length !== currentDigits.length) {
        return digits.length > currentDigits.length;
    }
    return BigInt(digits) > BigInt(currentDigits);
}

/** Quotes a primitive version; a list or an object is named by its kind, because converting it to text can throw. */
function describeVersion(version: unknown): string {
    if (Array.isArray(version)) {
        return "of a list";
    }
    if (typeof version === "object" && version !== null) {
        return "of an object";
    }
    return quoteValue(String(version));
}

function identify(input: Record<string, unknown>, chains: UpgradeChains): Identification {
    if ("$schema" in input && "datamodelVersion" in input) {
        return {
            kind: "failure",
            reason: "invalidFile",
            pointer: "/datamodelVersion",
            message: 'a file cannot have both "$schema" and "datamodelVersion"',
        };
    }
    if ("$schema" in input) {
        const match = typeof input["$schema"] === "string" ? PROJECT_SCHEMA_URI_PATTERN.exec(input["$schema"]) : null;
        if (!match) {
            return {
                kind: "failure",
                reason: "invalidFile",
                pointer: "/$schema",
                message: "$schema is not a known project schema URI",
            };
        }
        const digits = match[1] as string;
        if (isNewerVersion(digits, chains.currentProjectVersion)) {
            return {
                kind: "failure",
                reason: "newerVersion",
                pointer: "/$schema",
                message: `project format version ${quoteValue(digits)} is newer`,
            };
        }
        return { kind: "project", version: Number(digits), upgradedFrom: null };
    }
    if ("datamodelVersion" in input) {
        const legacyVersion = input["datamodelVersion"];
        const upgrade = typeof legacyVersion === "number" ? LEGACY_UPGRADES[legacyVersion] : undefined;
        if (upgrade) {
            return { kind: "legacy", upgradedFrom: `legacy-v${String(legacyVersion)}`, upgrade };
        }
        return {
            kind: "failure",
            reason: "unsupportedVersion",
            pointer: "/datamodelVersion",
            message: `unsupported datamodelVersion ${describeVersion(legacyVersion)}`,
        };
    }
    return {
        kind: "failure",
        reason: "invalidFile",
        pointer: "",
        message: "neither $schema nor datamodelVersion present",
    };
}

/** The upgrade chains and target versions a parse runs against; parameterised so tests can inject steps. */
export interface UpgradeChains {
    projectSteps: ProjectUpgradeStep[];
    catalogSteps: CatalogUpgradeStep[];
    currentProjectVersion: number;
    /** The Catalog Format Version each Project Format Version references. */
    catalogVersionByProjectVersion: Record<number, number>;
}

const DEFAULT_CHAINS: UpgradeChains = {
    projectSteps: PROJECT_UPGRADE_STEPS,
    catalogSteps: CATALOG_UPGRADE_STEPS,
    currentProjectVersion: CURRENT_PROJECT_FORMAT_VERSION,
    catalogVersionByProjectVersion: PROJECT_FORMAT_CATALOG_VERSION,
};

function runProjectSteps(file: unknown, fromVersion: number, chains: UpgradeChains): unknown {
    let current = file;
    for (let version = fromVersion; version < chains.currentProjectVersion; version++) {
        const step = chains.projectSteps.find((candidate) => candidate.from === version);
        if (!step) {
            throw new Error(`no project upgrade step from version ${version}`);
        }
        current = step.upgrade(current);
    }
    return current;
}

function runCatalogSteps(file: unknown, fromProjectVersion: number, chains: UpgradeChains): unknown {
    const fromCatalogVersion = chains.catalogVersionByProjectVersion[fromProjectVersion];
    const targetCatalogVersion = chains.catalogVersionByProjectVersion[chains.currentProjectVersion];
    if (
        fromCatalogVersion === undefined ||
        targetCatalogVersion === undefined ||
        fromCatalogVersion === targetCatalogVersion ||
        !isRecord(file)
    ) {
        return file;
    }
    let catalog: unknown = file["catalog"];
    for (let version = fromCatalogVersion; version < targetCatalogVersion; version++) {
        const step = chains.catalogSteps.find((candidate) => candidate.from === version);
        if (!step) {
            throw new Error(`no catalog upgrade step from version ${version}`);
        }
        catalog = step.upgrade(catalog);
    }
    return { ...file, catalog };
}

const projectValidator = compileProjectFileV1();

// Stands in for the catalog of a Legacy Export without one, so the whole file is checked before a catalog is asked for.
const PLACEHOLDER_CATALOG: LegacyCatalogChoice = { name: "Placeholder catalog", language: "EN" };

export function parseProjectFile(input: unknown, options: ParseOptions = {}): ParseResult {
    return parseProjectFileWith(input, DEFAULT_CHAINS, options);
}

/** Same as parseProjectFile with explicit upgrade chains; exported for tests. */
export function parseProjectFileWith(input: unknown, chains: UpgradeChains, options: ParseOptions = {}): ParseResult {
    if (!isRecord(input)) {
        return failure("invalidFile", "identify", [{ pointer: "", message: "file is not an object" }], false);
    }
    const deepPointer = pointerBeyondNestingDepth(input);
    if (deepPointer !== undefined) {
        const message = `The file is nested deeper than ${MAX_NESTING_DEPTH} levels.`;
        return failure("invalidFile", "identify", [{ pointer: deepPointer, message }], false);
    }
    const identification = identify(input, chains);
    if (identification.kind === "failure") {
        const stage: ParseStage = "identify";
        return failure(
            identification.reason,
            stage,
            [{ pointer: identification.pointer, message: identification.message }],
            false
        );
    }

    // Every legacy format keeps its catalog under `catalog`; null there means the user must choose one.
    const catalogRequired =
        identification.kind === "legacy" && input["catalog"] === null && options.legacyCatalog === undefined;
    const legacyOptions: LegacyUpgradeOptions = catalogRequired ? { legacyCatalog: PLACEHOLDER_CATALOG } : options;

    let upgraded: unknown;
    try {
        // A legacy upgrade builds a new document of the oldest Project Format Version without changing its input, then
        // follows the same chains as a current file.
        const [document, fromVersion] =
            identification.kind === "legacy"
                ? [identification.upgrade(input, legacyOptions), 1]
                : [input, identification.version];
        // Upgrade steps may change what they are given, and a legacy upgrade shares values with the input; a document
        // that runs no step is checked as it is.
        const ownDocument = fromVersion < chains.currentProjectVersion ? structuredClone(document) : document;
        upgraded = runCatalogSteps(runProjectSteps(ownDocument, fromVersion, chains), fromVersion, chains);
    } catch (error) {
        // Only a Legacy Export can fail the upgrade; anything else is a defect in an upgrade step.
        if (!(error instanceof LegacyUpgradeError)) {
            throw error;
        }
        return failure("invalidFile", "upgrade", [{ pointer: error.pointer, message: error.message }], false);
    }

    if (!projectValidator.Check(upgraded)) {
        const oversizedProperty = findOversizedProperty(upgraded);
        if (oversizedProperty !== undefined) {
            return failure(
                "invalidFile",
                "schema",
                [
                    {
                        pointer: oversizedProperty,
                        message: `The file is invalid and too large to check in detail: it has more than ${MAX_CHECKED_VALUES} values in total.`,
                    },
                ],
                false,
                identification.upgradedFrom
            );
        }
        const schemaResult = schemaIssuesOf(projectValidator, upgraded);
        return failure(
            "invalidFile",
            "schema",
            schemaResult.issues,
            schemaResult.hasMoreIssues,
            identification.upgradedFrom
        );
    }
    const integrity = checkProjectFileIntegrity(upgraded);
    if (integrity.issues.length > 0) {
        return failure(
            "invalidFile",
            "integrity",
            integrity.issues,
            integrity.hasMoreIssues,
            identification.upgradedFrom
        );
    }
    if (catalogRequired) {
        return failure(
            "catalogRequired",
            "upgrade",
            [{ pointer: "/catalog", message: CATALOG_REQUIRED_MESSAGE }],
            false
        );
    }
    return { ok: true, file: upgraded, upgradedFrom: identification.upgradedFrom };
}
