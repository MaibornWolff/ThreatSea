export type ReferenceType = "component" | "asset" | "genericThreat" | "measure";

export interface ThreatNumbers {
    genericThreatNumber: number;
    number: number;
}

const REFERENCE_PREFIXES: Record<ReferenceType, string> = {
    component: "C",
    asset: "A",
    genericThreat: "T",
    measure: "M",
};

export const formatReference = (type: ReferenceType, referenceNumber: number): string =>
    `${REFERENCE_PREFIXES[type]}-${referenceNumber}`;

export const formatThreatReference = (threat: ThreatNumbers): string =>
    `${formatReference("genericThreat", threat.genericThreatNumber)}.${threat.number}`;

const matchesAnySearchForm = (searchValue: string, searchForms: string[]): boolean => {
    const normalizedSearchValue = searchValue.trim().toLowerCase();
    return normalizedSearchValue !== "" && searchForms.includes(normalizedSearchValue);
};

/** True when the search value is the bare number ("7") or the formatted reference ("A-7"), ignoring case and surrounding whitespace. */
export const matchesReferenceSearch = (type: ReferenceType, referenceNumber: number, searchValue: string): boolean =>
    matchesAnySearchForm(searchValue, [`${referenceNumber}`, formatReference(type, referenceNumber).toLowerCase()]);

/** True only for the full reference ("T-4.2") or its dotted number ("4.2"), ignoring case and surrounding whitespace. */
export const matchesThreatReferenceSearch = (threat: ThreatNumbers, searchValue: string): boolean =>
    matchesAnySearchForm(searchValue, [
        `${threat.genericThreatNumber}.${threat.number}`,
        formatThreatReference(threat).toLowerCase(),
    ]);
