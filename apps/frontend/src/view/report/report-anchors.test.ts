import { assetAnchorId, componentAnchorId, measureAnchorId, threatAnchorId } from "#view/report/report-anchors.ts";

describe("report anchors", () => {
    it.each([
        [threatAnchorId, "T-4.2", "threat-T-4.2"],
        [assetAnchorId, "A-7", "asset-A-7"],
        [componentAnchorId, "C-3", "component-C-3"],
        [measureAnchorId, "M-4", "measure-M-4"],
    ])("builds the anchor id from the reference", (anchorId, reference, expected) => {
        expect(anchorId(reference)).toBe(expected);
    });
});
