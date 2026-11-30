/**
 * Module that defines the per-project counters behind the reference numbers.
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
