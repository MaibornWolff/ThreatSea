import { formatReference, formatThreatReference, matchesThreatReferenceSearch } from "#utils/reference.ts";

describe("formatReference", () => {
    it.each([
        ["component", 3, "C-3"],
        ["asset", 7, "A-7"],
        ["genericThreat", 4, "T-4"],
        ["measure", 4, "M-4"],
    ] as const)("formats a %s number as its reference", (type, number, expected) => {
        expect(formatReference(type, number)).toBe(expected);
    });

    it("returns an empty string when there is no number yet", () => {
        expect(formatReference("component", undefined)).toBe("");
    });
});

describe("formatThreatReference", () => {
    it("joins the generic threat number and the threat number", () => {
        expect(formatThreatReference(4, 2)).toBe("T-4.2");
    });

    it("returns an empty string when either number is missing", () => {
        expect(formatThreatReference(undefined, 2)).toBe("");
        expect(formatThreatReference(4, undefined)).toBe("");
    });
});

describe("matchesThreatReferenceSearch", () => {
    it.each(["T-4.2", " t-4.2 ", "4.2"])("matches %j", (searchValue) => {
        expect(matchesThreatReferenceSearch(4, 2, searchValue)).toBe(true);
    });

    it.each(["4", "2", ""])("does not match %j", (searchValue) => {
        expect(matchesThreatReferenceSearch(4, 2, searchValue)).toBe(false);
    });
});
