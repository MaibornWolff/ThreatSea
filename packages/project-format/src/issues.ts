import { Settings } from "typebox/system";
import { CATALOG_SCHEMA_ID, CatalogFileV1Schema } from "./catalog/v1.schema.js";
import { ANNOTATION_TYPES, ProjectFileV1Schema } from "./project/v1.schema.js";
import { walkDocument } from "./walk.js";

export interface FormatIssue {
    pointer: string;
    message: string;
}

export const MAX_REPORTED_ISSUES = 50;

/** The most issues the schema stage reports; TypeBox is asked for twice as many errors, plus two to look ahead. */
export const MAX_SCHEMA_ISSUES = 8;

/** Collects issues up to a limit and remembers whether more were reported than kept, so memory stays bounded. */
export class IssueCollector {
    private readonly collected: FormatIssue[] = [];
    private overflowed = false;

    constructor(private readonly limit = MAX_REPORTED_ISSUES) {}

    report(pointer: string, message: string): void {
        if (this.collected.length >= this.limit) {
            this.overflowed = true;
            return;
        }
        this.collected.push({ pointer, message });
    }

    /** True once an issue was dropped for lack of room: callers stop iterating, and results report more issues. */
    get isFull(): boolean {
        return this.overflowed;
    }

    get issues(): FormatIssue[] {
        return this.collected;
    }
}

/** Longest quoted value in a message, quotes excluded; a longer value is cut and ends in an ellipsis. */
export const MAX_QUOTED_LENGTH = 64;

/** Cuts a text longer than `maxLength` UTF-16 units so that it ends in "…", never splitting a surrogate pair. */
export function cutWithEllipsis(text: string, maxLength: number): string {
    if (text.length <= maxLength) {
        return text;
    }
    const lastKept = text.charCodeAt(maxLength - 2);
    const endsInHighSurrogate = lastKept >= 0xd800 && lastKept <= 0xdbff;
    return `${text.slice(0, endsInHighSurrogate ? maxLength - 2 : maxLength - 1)}…`;
}

/** Wraps a value from the file in double quotes for a message, shortened so that a huge value cannot bloat it. */
export function quoteValue(value: string): string {
    return `"${cutWithEllipsis(value, MAX_QUOTED_LENGTH)}"`;
}

/** Cuts every segment of a JSON Pointer to MAX_QUOTED_LENGTH characters, so that a huge property name cannot bloat it. */
export function boundPointer(pointer: string): string {
    return pointer
        .split("/")
        .map((segment) =>
            // A cut between "~" and its digit would leave a broken escape, so the lone "~" goes too.
            cutWithEllipsis(segment, MAX_QUOTED_LENGTH).replace(/~…$/, "…")
        )
        .join("/");
}

export interface SchemaError {
    keyword: string;
    instancePath: string;
    message: string;
    /** Where in the schema the error arose; without it, union branch errors cannot be told from other errors. */
    schemaPath?: string;
}

/** Deeper nesting is rejected up front: later stages recurse and would overflow the stack. */
export const MAX_NESTING_DEPTH = 64;

export interface PathNode {
    parent: PathNode | undefined;
    segment: string;
}

export function pointerOf(node: PathNode | undefined): string {
    const segments: string[] = [];
    for (let current = node; current !== undefined; current = current.parent) {
        segments.push(escapePointerSegment(current.segment));
    }
    return segments
        .reverse()
        .map((segment) => `/${segment}`)
        .join("");
}

/**
 * Returns the pointer of the first array or object that sits deeper than `limit` levels (the root is level 1), or
 * undefined within the limit.
 */
export function pointerBeyondNestingDepth(document: unknown, limit = MAX_NESTING_DEPTH): string | undefined {
    let deepPointer: string | undefined;
    walkDocument(document, (value, path, depth) => {
        if (typeof value === "object" && value !== null && depth > limit) {
            deepPointer = pointerOf(path);
            return "stop";
        }
        return undefined;
    });
    return deepPointer;
}

const UNION_MESSAGE = "must match one of the allowed shapes";

/** How many allowed values an enum message names before it ends in "…". */
const MAX_LISTED_VALUES = 10;

const SCHEMA_REFERENCES: Record<string, unknown> = { [CATALOG_SCHEMA_ID]: CatalogFileV1Schema };

function isSchemaNode(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function dereference(node: unknown): unknown {
    return isSchemaNode(node) && typeof node["$ref"] === "string" ? SCHEMA_REFERENCES[node["$ref"]] : node;
}

// TypeBox reports schema paths as if every `$ref` were inlined, so references are followed on the way down.
function projectSchemaAt(schemaPath: string): unknown {
    let node: unknown = ProjectFileV1Schema;
    for (const token of schemaPath.split("/").slice(1)) {
        const current = dereference(node);
        if (!isSchemaNode(current)) {
            return undefined;
        }
        node = current[token];
    }
    return dereference(node);
}

/** The values of a union whose branches are all `const` literals, or undefined for any other union. */
function enumValuesAt(schemaPath: string): unknown[] | undefined {
    const union = projectSchemaAt(schemaPath);
    const branches = isSchemaNode(union) ? union["anyOf"] : undefined;
    if (!Array.isArray(branches) || !branches.every((branch) => isSchemaNode(branch) && "const" in branch)) {
        return undefined;
    }
    return branches.map((branch: Record<string, unknown>) => branch["const"]);
}

// A union in TypeBox reports every branch's errors (schema paths below `<union>/anyOf/<n>`) and, after them, one
// "anyOf" error at the union itself. The branch errors only say how each alternative failed, which misleads (an
// unknown property of one branch is fine in another), so all of them collapse into one issue at the union. TypeBox
// stops at `maxErrors`, which can come before the "anyOf" error; the union's instance path is then recovered from
// the schema path of a branch error. Returns undefined when it cannot be.
function unionOf(error: SchemaError): { key: string; pointer: string; schemaPath: string } | undefined {
    const { schemaPath } = error;
    if (schemaPath === undefined) {
        return undefined;
    }
    const branchStart = schemaPath.indexOf("/anyOf/");
    if (branchStart === -1) {
        return error.keyword === "anyOf"
            ? { key: `${schemaPath}|${error.instancePath}`, pointer: error.instancePath, schemaPath }
            : undefined;
    }
    const unionSchemaPath = schemaPath.slice(0, branchStart);
    const tokens = unionSchemaPath.split("/").slice(1);
    let depth = 0;
    for (let index = 0; index < tokens.length; index++) {
        if (tokens[index] === "properties") {
            index += 1;
            depth += 1;
        } else if (tokens[index] === "items") {
            depth += 1;
        } else {
            return undefined;
        }
    }
    const segments = error.instancePath.split("/").slice(1, 1 + depth);
    const pointer = segments.map((segment) => `/${segment}`).join("");
    return { key: `${unionSchemaPath}|${pointer}`, pointer, schemaPath: unionSchemaPath };
}

function unionMessage(schemaPath: string): string {
    if (schemaPath === "#/properties/annotations/items") {
        return `${UNION_MESSAGE}; its type must be one of ${ANNOTATION_TYPES.join(", ")}`;
    }
    const values = enumValuesAt(schemaPath);
    if (values === undefined) {
        return UNION_MESSAGE;
    }
    // Numbers are listed unquoted and ascending; strings keep the schema's order.
    const ordered = values.every((value): value is number => typeof value === "number")
        ? [...values].sort((first, second) => first - second)
        : values;
    const listed = ordered
        .slice(0, MAX_LISTED_VALUES)
        .map((value) => (typeof value === "number" ? String(value) : quoteValue(String(value))));
    return `must be one of ${listed.join(", ")}${values.length > MAX_LISTED_VALUES ? ", …" : ""}`;
}

export function escapePointerSegment(segment: string): string {
    return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

function unescapePointerSegment(segment: string): string {
    return segment.replaceAll("~1", "/").replaceAll("~0", "~");
}

export function schemaErrorsToIssues(errors: Iterable<SchemaError>, limit = MAX_REPORTED_ISSUES): FormatIssue[] {
    return convertSchemaErrors(errors, limit).issues;
}

/**
 * Like schemaErrorsToIssues, and says whether the limit cut an issue or TypeBox hit its own error budget.
 *
 * TypeBox reports an unknown property twice: as keyword "boolean" at the property itself and as "additionalProperties"
 * at its parent. The property-level error names the offender, so it is kept (as `unknown property "<name>"`) and the
 * parent's error is dropped. The property error comes first, so the parent is recognised when it arrives.
 *
 * The errors must come from a check against the project schema: the allowed values of a failed enum are looked up in
 * ProjectFileV1Schema by the error's schema path.
 */
export function convertSchemaErrors(
    errors: Iterable<SchemaError>,
    limit = MAX_REPORTED_ISSUES,
    errorBudget = Settings.Get().maxErrors
): { issues: FormatIssue[]; hasMoreIssues: boolean } {
    const issues: FormatIssue[] = [];
    const parentsWithUnknownProperty = new Set<string>();
    const unionsSeen = new Set<string>();
    let received = 0;
    let cut = false;
    for (const error of errors) {
        received += 1;
        let issue: FormatIssue;
        const union = unionOf(error);
        if (union !== undefined) {
            if (unionsSeen.has(union.key)) {
                continue;
            }
            unionsSeen.add(union.key);
            issue = { pointer: union.pointer, message: unionMessage(union.schemaPath) };
        } else if (error.keyword === "boolean") {
            const lastSlash = error.instancePath.lastIndexOf("/");
            parentsWithUnknownProperty.add(error.instancePath.slice(0, lastSlash));
            const name = unescapePointerSegment(error.instancePath.slice(lastSlash + 1));
            issue = { pointer: error.instancePath, message: `unknown property ${quoteValue(name)}` };
        } else if (error.keyword === "additionalProperties" && parentsWithUnknownProperty.has(error.instancePath)) {
            continue;
        } else {
            issue = { pointer: error.instancePath, message: error.message };
        }
        if (issues.length >= limit) {
            cut = true;
            break;
        }
        issues.push(issue);
    }
    return { issues, hasMoreIssues: cut || received >= errorBudget };
}

/**
 * At most MAX_SCHEMA_ISSUES issues. TypeBox reports an unknown property twice, so it gets twice the error budget, plus
 * two errors to look ahead: a full list of unknown properties then stays under the budget, and one more is seen as an
 * issue the limit cuts. Errors that fold into fewer issues, such as a union's, can still reach the budget, so
 * `hasMoreIssues` can be true when nothing more would be listed.
 */
export function schemaIssuesOf(
    validator: { Errors(value: unknown): Iterable<SchemaError> },
    value: unknown
): { issues: FormatIssue[]; hasMoreIssues: boolean } {
    const errorBudget = 2 * MAX_SCHEMA_ISSUES + 2;
    const previousBudget = Settings.Get().maxErrors;
    Settings.Set({ maxErrors: errorBudget });
    try {
        return convertSchemaErrors(validator.Errors(value), MAX_SCHEMA_ISSUES, errorBudget);
    } finally {
        Settings.Set({ maxErrors: previousBudget });
    }
}

// TypeBox's Errors() is eager and allocates per array element and per object property even when it reports only a
// few errors, so the cost of reporting a failed file grows with its size. Above this many values (array elements
// plus object properties, in total) we skip it.
export const MAX_CHECKED_VALUES = 100_000;

// Counts array elements and object properties below `root`, and stops as soon as the count passes `limit`.
function countValues(root: object, limit: number): number {
    let counted = 0;
    walkDocument(root, (_value, _path, depth) => {
        if (depth === 1) {
            return undefined;
        }
        counted += 1;
        return counted > limit ? "stop" : undefined;
    });
    return counted;
}

// Returns the pointer of the top-level property whose subtree tips the document's total value count over the
// budget ("" when the root is not an object or the root itself holds too many), or undefined within budget.
export function findOversizedProperty(document: unknown, budget = MAX_CHECKED_VALUES): string | undefined {
    if (typeof document !== "object" || document === null) {
        return undefined;
    }
    if (Array.isArray(document)) {
        return countValues(document, budget) > budget ? "" : undefined;
    }
    let remaining = budget;
    for (const key in document) {
        remaining -= 1;
        const child = (document as Record<string, unknown>)[key];
        if (remaining >= 0 && typeof child === "object" && child !== null) {
            remaining -= countValues(child, remaining);
        }
        if (remaining < 0) {
            return `/${escapePointerSegment(key)}`;
        }
    }
    return undefined;
}
