export type ReferenceType = "component" | "asset" | "threat" | "measure";

const REFERENCE_PREFIXES: Record<ReferenceType, string> = {
    component: "C",
    asset: "A",
    threat: "T",
    measure: "M",
};

export const formatReference = (type: ReferenceType, number: number | undefined): string =>
    number === undefined ? "" : `${REFERENCE_PREFIXES[type]}-${number}`;
