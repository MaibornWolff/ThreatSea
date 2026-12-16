/**
 * Rules the backend exporter and the Legacy Export upgrade share, so both produce the same Project File.
 */
import { IMAGE_DATA_URL_PATTERN, STANDARD_COMPONENT_TYPES } from "./constraints.js";
import { normalizeLegacyStandardSymbol, type StandardComponentType } from "./standard-icons.js";

type ConnectionEnd = { component: string; communicationInterface?: string | undefined };

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function nonEmptyString(value: unknown): string | undefined {
    return typeof value === "string" && value !== "" ? value : undefined;
}

export function isStandardComponentType(value: unknown): value is StandardComponentType {
    return (STANDARD_COMPONENT_TYPES as readonly unknown[]).includes(value);
}

/**
 * The end that takes a connection-level communication interface id: "from" first, then "to"; each only when it names
 * none of its own and its component owns the id. undefined when the id equals either end's own id or no end qualifies.
 */
export function connectionInterfaceEnd(
    connection: { from: ConnectionEnd; to: ConnectionEnd },
    communicationInterfaceId: string,
    owns: (componentKey: string, communicationInterfaceId: string) => boolean
): "from" | "to" | undefined {
    if (
        communicationInterfaceId === connection.from.communicationInterface ||
        communicationInterfaceId === connection.to.communicationInterface
    ) {
        return undefined;
    }
    for (const end of ["from", "to"] as const) {
        if (
            connection[end].communicationInterface === undefined &&
            owns(connection[end].component, communicationInterfaceId)
        ) {
            return end;
        }
    }
    return undefined;
}

/** Maps what a 1.x build stored as a symbol to what Format Version 1 stores: standard icons by data URL and `jpg` as `jpeg`. */
export function normalizeSymbol(symbol: string): string {
    return normalizeLegacyStandardSymbol(symbol.replace(/^data:image\/jpg;/i, "data:image/jpeg;"));
}

/** The normalized symbol a component keeps, or undefined when it equals its type's symbol. */
export function ownComponentSymbol(symbol: string | undefined, typeSymbol: string | undefined): string | undefined {
    const stored = nonEmptyString(symbol);
    const normalized = stored === undefined ? undefined : normalizeSymbol(stored);
    // What is no data URL after the normalization is a path to an asset no icon stands for; it is dropped.
    return normalized !== undefined && normalized !== typeSymbol && IMAGE_DATA_URL_PATTERN.test(normalized)
        ? normalized
        : undefined;
}

/** Asset keys for old asset ids, unknown and null ids dropped, duplicates removed, first-seen order. */
export function uniqueAssetKeys(
    oldAssetIds: readonly (number | null)[],
    assetKeyByOldId: ReadonlyMap<number, string>
): string[] {
    const keys = new Set<string>();
    for (const oldAssetId of oldAssetIds) {
        const key = oldAssetId === null ? undefined : assetKeyByOldId.get(oldAssetId);
        if (key !== undefined) {
            keys.add(key);
        }
    }
    return [...keys];
}

/** Comparator ordering measure impacts by threat position, then measure position. */
export function byThreatThenMeasure<T>(
    threatPosition: (item: T) => number,
    measurePosition: (item: T) => number
): (first: T, second: T) => number {
    return (first, second) =>
        threatPosition(first) - threatPosition(second) || measurePosition(first) - measurePosition(second);
}
