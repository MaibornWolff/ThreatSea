/**
 * Module that defines the per-project counters behind the reference numbers and the server-owned fields that carry them.
 */
export const REFERENCE_COUNTER_FIELD_BY_TYPE = {
    asset: "nextAssetNumber",
    genericThreat: "nextGenericThreatNumber",
    measure: "nextMeasureNumber",
    component: "nextComponentNumber",
} as const;

export type ReferenceCounter = keyof typeof REFERENCE_COUNTER_FIELD_BY_TYPE;
export type ReferenceCounterField = (typeof REFERENCE_COUNTER_FIELD_BY_TYPE)[ReferenceCounter];

export const REFERENCE_COUNTER_FIELDS: readonly ReferenceCounterField[] = Object.values(
    REFERENCE_COUNTER_FIELD_BY_TYPE
);

/**
 * Server-owned fields of assets, measures, threats and components.
 */
export const REFERENCE_NUMBER_FIELDS = ["number"] as const;

/**
 * Server-owned fields of generic threats: its own number and the counter of its threats.
 */
export const GENERIC_THREAT_REFERENCE_FIELDS = ["number", "nextThreatNumber"] as const;
