import { formatReference } from "#utils/reference.ts";

describe("formatReference", () => {
    it.each([
        ["component", 3, "C-3"],
        ["asset", 7, "A-7"],
        ["threat", 12, "T-12"],
        ["measure", 4, "M-4"],
    ] as const)("formats a %s number as its reference", (type, number, expected) => {
        expect(formatReference(type, number)).toBe(expected);
    });

    it("returns an empty string when there is no number yet", () => {
        expect(formatReference("component", undefined)).toBe("");
    });
});
