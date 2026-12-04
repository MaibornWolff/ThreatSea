import {
    formatReference,
    formatThreatReference,
    matchesReferenceSearch,
    matchesThreatReferenceSearch,
} from "#utils/reference.ts";

describe("formatReference", () => {
    it.each([
        ["component", 3, "C-3"],
        ["asset", 7, "A-7"],
        ["genericThreat", 4, "T-4"],
        ["measure", 4, "M-4"],
    ] as const)("formats a %s number as its reference", (type, number, expected) => {
        expect(formatReference(type, number)).toBe(expected);
    });
});

describe("matchesReferenceSearch", () => {
    it.each(["A-7", " a-7 ", "7"])("matches %j", (searchValue) => {
        expect(matchesReferenceSearch("asset", 7, searchValue)).toBe(true);
    });

    it.each(["M-7", "70", ""])("does not match %j", (searchValue) => {
        expect(matchesReferenceSearch("asset", 7, searchValue)).toBe(false);
    });
});

describe("formatThreatReference", () => {
    it("joins the generic threat number and the threat number", () => {
        expect(formatThreatReference({ genericThreatNumber: 4, number: 2 })).toBe("T-4.2");
    });
});

describe("matchesThreatReferenceSearch", () => {
    it.each(["T-4.2", " t-4.2 ", "4.2"])("matches the threat search %j", (searchValue) => {
        expect(matchesThreatReferenceSearch({ genericThreatNumber: 4, number: 2 }, searchValue)).toBe(true);
    });

    it.each(["4", "T-4", "2", ""])("does not match the threat search %j", (searchValue) => {
        expect(matchesThreatReferenceSearch({ genericThreatNumber: 4, number: 2 }, searchValue)).toBe(false);
    });
});
