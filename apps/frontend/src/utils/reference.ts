export type ReferenceType = "component" | "asset" | "threat" | "measure";

const REFERENCE_PREFIXES: Record<ReferenceType, string> = {
    component: "C",
    asset: "A",
    threat: "T",
    measure: "M",
};

export const formatReference = (type: ReferenceType, number: number | undefined): string =>
    number === undefined ? "" : `${REFERENCE_PREFIXES[type]}-${number}`;

/** True when the search value is the bare number ("7") or the formatted reference ("A-7"), ignoring case and surrounding whitespace. */
export const matchesReferenceSearch = (
    type: ReferenceType,
    number: number | undefined,
    searchValue: string
): boolean => {
    const normalizedSearchValue = searchValue.trim().toLowerCase();
    if (number === undefined || normalizedSearchValue === "") {
        return false;
    }

    return (
        normalizedSearchValue === `${number}` || normalizedSearchValue === formatReference(type, number).toLowerCase()
    );
};
