export type ReferenceType = "component" | "asset" | "genericThreat" | "measure";

const REFERENCE_PREFIXES: Record<ReferenceType, string> = {
    component: "C",
    asset: "A",
    genericThreat: "T",
    measure: "M",
};

export const formatReference = (type: ReferenceType, referenceNumber: number | undefined): string =>
    referenceNumber === undefined ? "" : `${REFERENCE_PREFIXES[type]}-${referenceNumber}`;

/** True when the search value is the bare number ("7") or the formatted reference ("A-7"), ignoring case and surrounding whitespace. */
export const matchesReferenceSearch = (
    type: ReferenceType,
    referenceNumber: number | undefined,
    searchValue: string
): boolean => {
    const normalizedSearchValue = searchValue.trim().toLowerCase();
    if (referenceNumber === undefined || normalizedSearchValue === "") {
        return false;
    }

    return (
        normalizedSearchValue === `${referenceNumber}` ||
        normalizedSearchValue === formatReference(type, referenceNumber).toLowerCase()
    );
};

export const formatThreatReference = (
    genericThreatNumber: number | undefined,
    threatNumber: number | undefined
): string =>
    genericThreatNumber === undefined || threatNumber === undefined
        ? ""
        : `${formatReference("genericThreat", genericThreatNumber)}.${threatNumber}`;

/** True only for the full reference ("T-4.2") or its dotted number ("4.2"), ignoring case and surrounding whitespace. */
export const matchesThreatReferenceSearch = (
    genericThreatNumber: number | undefined,
    threatNumber: number | undefined,
    searchValue: string
): boolean => {
    const normalizedSearchValue = searchValue.trim().toLowerCase();
    if (genericThreatNumber === undefined || threatNumber === undefined || normalizedSearchValue === "") {
        return false;
    }

    return (
        normalizedSearchValue === `${genericThreatNumber}.${threatNumber}` ||
        normalizedSearchValue === formatThreatReference(genericThreatNumber, threatNumber).toLowerCase()
    );
};
