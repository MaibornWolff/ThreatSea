// Longest key a file may hold; the longest legitimate one is "CAT-M-2147483646" (16) or "T-2147483646.2147483646" (23).
export const MAX_KEY_LENGTH = 32;

export const KEY_PATTERNS = {
    component: "^C-[1-9][0-9]*$",
    asset: "^A-[1-9][0-9]*$",
    genericThreat: "^T-[1-9][0-9]*$",
    threat: "^T-[1-9][0-9]*\\.[1-9][0-9]*$",
    measure: "^M-[1-9][0-9]*$",
    componentType: "^TYPE-[1-9][0-9]*$",
    catalogThreat: "^CAT-T-[1-9][0-9]*$",
    catalogMeasure: "^CAT-M-[1-9][0-9]*$",
} as const;

// References are stored in PostgreSQL integer columns, and the import sets each counter to the highest number plus one.
export const MAX_REFERENCE_NUMBER = 2_147_483_646;

export function toKey(prefix: "C" | "A" | "T" | "M", number: number): string {
    return `${prefix}-${number}`;
}

export function toThreatKey(genericThreatNumber: number, threatNumber: number): string {
    return `T-${genericThreatNumber}.${threatNumber}`;
}

export function numberOfKey(key: string): number {
    const match = /([0-9]+)$/.exec(key);
    if (match === null) {
        throw new Error(`Key has no trailing number: ${key}`);
    }
    return Number(match[1]);
}
