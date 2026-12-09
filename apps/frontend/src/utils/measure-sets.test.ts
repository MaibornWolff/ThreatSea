import { compareMeasureSetsByPosition } from "#utils/measure-sets.ts";

describe("compareMeasureSetsByPosition", () => {
    it("orders by position first", () => {
        const early = { id: 9, position: 0 };
        const late = { id: 1, position: 2 };

        expect([late, early].sort(compareMeasureSetsByPosition)).toEqual([early, late]);
    });

    it("breaks ties between equal positions by id", () => {
        const lowerId = { id: 1, position: 3 };
        const higherId = { id: 2, position: 3 };

        expect([higherId, lowerId].sort(compareMeasureSetsByPosition)).toEqual([lowerId, higherId]);
    });

    it("treats identical order keys as equal", () => {
        expect(compareMeasureSetsByPosition({ id: 1, position: 0 }, { id: 1, position: 0 })).toBe(0);
    });
});
