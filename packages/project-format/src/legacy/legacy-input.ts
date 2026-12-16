import { escapePointerSegment } from "../issues.js";
import { isRecord } from "../shared-rules.js";

/** Thrown when a Legacy Export lacks something its Project File cannot be built without. */
export class LegacyUpgradeError extends Error {
    /** @param pointer JSON Pointer into the uploaded legacy file, not into the upgraded document. */
    constructor(
        message: string,
        readonly pointer: string
    ) {
        super(message);
        this.name = "LegacyUpgradeError";
    }
}

/** Turns a dotted context such as `system.data.components[0].type` into the JSON Pointer `/system/data/components/0/type`. */
export function pointerOfContext(context: string): string {
    const segments = context.match(/[^.[\]]+/g) ?? [];
    const escaped = segments.map(escapePointerSegment);
    return context === "export" ? "" : escaped.map((segment) => `/${segment}`).join("");
}

export type LegacyRecord = Record<string, unknown>;

export interface LegacyEntry {
    oldId: number;
    /** Position in the legacy array, for pointers into the uploaded file. */
    index: number;
    record: LegacyRecord;
}

/** Copies a value the upgrade does not interpret; the pipeline's schema stage validates it afterwards. */
export function passThrough<T>(value: unknown): T {
    return value as T;
}

export function requireRecord(value: unknown, context: string): LegacyRecord {
    if (!isRecord(value)) {
        throw new LegacyUpgradeError(`${context} must be an object`, pointerOfContext(context));
    }
    return value;
}

export function requireRecords(value: unknown, context: string): LegacyRecord[] {
    if (!Array.isArray(value)) {
        throw new LegacyUpgradeError(`${context} must be an array`, pointerOfContext(context));
    }
    // Array.from visits a hole in a sparse array too, which map would skip.
    return Array.from(value, (item, index) => requireRecord(item, `${context}[${index}]`));
}

/** Like requireRecords, but a field that older 1.x builds did not write yet reads as empty. */
export function optionalRecords(value: unknown, context: string): LegacyRecord[] {
    return value === undefined || value === null ? [] : requireRecords(value, context);
}

export function requireOldId(value: unknown, context: string, pointer = pointerOfContext(context)): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
        throw new LegacyUpgradeError(`${context} must be a positive integer id`, pointer);
    }
    return value;
}

export function requireSystemId(value: unknown, context: string, pointer = pointerOfContext(context)): string {
    if (typeof value !== "string" || value === "") {
        throw new LegacyUpgradeError(`${context} must be a non-empty string id`, pointer);
    }
    return value;
}

/** Reads a field the 1.x editor may leave missing or null; any other value that is not a boolean is rejected. */
export function optionalBoolean(value: unknown, subject: string, field: string, context: string): boolean | undefined {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value !== "boolean") {
        throw new LegacyUpgradeError(
            `${subject} ${field} must be true or false`,
            pointerOfContext(`${context}.${field}`)
        );
    }
    return value;
}

/** Reads a field the 1.x editor may leave missing or null; any other value that is not text is rejected. */
export function optionalText(value: unknown, subject: string, field: string, context: string): string | undefined {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value !== "string") {
        throw new LegacyUpgradeError(`${subject} ${field} must be text`, pointerOfContext(`${context}.${field}`));
    }
    return value;
}

export function sortedByOldId(records: LegacyRecord[], context: string): LegacyEntry[] {
    const seen = new Set<number>();
    const entries = records.map((record, index) => {
        const oldId = requireOldId(record["id"], `${context}[${index}].id`);
        if (seen.has(oldId)) {
            throw new LegacyUpgradeError(
                `${context} has a duplicate id ${oldId}`,
                pointerOfContext(`${context}[${index}].id`)
            );
        }
        seen.add(oldId);
        return { oldId, index, record };
    });
    return entries.sort((first, second) => first.oldId - second.oldId);
}
