import { describe, expect, it } from "vitest";
import {
    byThreatThenMeasure,
    connectionInterfaceEnd,
    isRecord,
    isStandardComponentType,
    nonEmptyString,
    ownComponentSymbol,
    uniqueAssetKeys,
} from "../src/shared-rules.js";
import { STANDARD_ICON_DATA_URLS } from "../src/standard-icons.js";

const UPLOAD = "data:image/png;base64,AAAA";

describe("isRecord", () => {
    it.each([
        [{}, true],
        [{ a: 1 }, true],
        [[], false],
        [null, false],
        ["text", false],
    ])("answers %j with %s", (value, expected) => {
        expect(isRecord(value)).toBe(expected);
    });
});

describe("nonEmptyString", () => {
    it.each([
        ["a", "a"],
        ["", undefined],
        [3, undefined],
        [null, undefined],
    ])("maps %j to %j", (value, expected) => {
        expect(nonEmptyString(value)).toBe(expected);
    });
});

describe("isStandardComponentType", () => {
    it("accepts a standard type and rejects other values", () => {
        expect(isStandardComponentType("SERVER")).toBe(true);
        expect(isStandardComponentType("TYPE-1")).toBe(false);
        expect(isStandardComponentType(7)).toBe(false);
    });
});

describe("connectionInterfaceEnd", () => {
    const owners: Record<string, string> = { "iface-1": "C-1", "iface-2": "C-2" };
    const owns = (componentKey: string, communicationInterfaceId: string) =>
        owners[communicationInterfaceId] === componentKey;
    const both = { from: { component: "C-1" }, to: { component: "C-1" } };

    it("gives the id to the from end before the to end", () => {
        expect(connectionInterfaceEnd(both, "iface-1", owns)).toBe("from");
    });

    it("gives the id to the to end when the from end names its own", () => {
        const connection = { from: { component: "C-1", communicationInterface: "iface-x" }, to: { component: "C-1" } };
        expect(connectionInterfaceEnd(connection, "iface-1", owns)).toBe("to");
    });

    it("gives the id to the to end when only its component owns it", () => {
        const connection = { from: { component: "C-1" }, to: { component: "C-2" } };
        expect(connectionInterfaceEnd(connection, "iface-2", owns)).toBe("to");
    });

    it("answers undefined when the id is an end's own id", () => {
        const connection = { from: { component: "C-1", communicationInterface: "iface-1" }, to: { component: "C-1" } };
        expect(connectionInterfaceEnd(connection, "iface-1", owns)).toBeUndefined();
    });

    it("answers undefined when no end's component owns the id", () => {
        expect(connectionInterfaceEnd(both, "iface-2", owns)).toBeUndefined();
    });
});

describe("ownComponentSymbol", () => {
    it("normalizes a standard icon path and drops it when it is the type's symbol", () => {
        expect(ownComponentSymbol("/server.png", undefined)).toBe(STANDARD_ICON_DATA_URLS.SERVER);
        expect(ownComponentSymbol("/server.png", STANDARD_ICON_DATA_URLS.SERVER)).toBeUndefined();
    });

    it("returns an uploaded image that differs from the type's symbol", () => {
        expect(ownComponentSymbol(UPLOAD, STANDARD_ICON_DATA_URLS.SERVER)).toBe(UPLOAD);
    });

    it("writes data:image/jpg as jpeg", () => {
        expect(ownComponentSymbol("data:image/jpg;base64,AAAA", undefined)).toBe("data:image/jpeg;base64,AAAA");
    });

    it("drops a path that names no standard icon and an empty or missing symbol", () => {
        expect(ownComponentSymbol("/uploads/custom.png", undefined)).toBeUndefined();
        expect(ownComponentSymbol("", undefined)).toBeUndefined();
        expect(ownComponentSymbol(undefined, undefined)).toBeUndefined();
    });
});

describe("uniqueAssetKeys", () => {
    it("drops null and unknown ids and duplicates, keeping first-seen order", () => {
        const keys = new Map([
            [3, "A-1"],
            [5, "A-2"],
        ]);
        expect(uniqueAssetKeys([3, null, 9, 3], keys)).toEqual(["A-1"]);
        expect(uniqueAssetKeys([5, 3, 5], keys)).toEqual(["A-2", "A-1"]);
    });
});

describe("byThreatThenMeasure", () => {
    it("sorts a shuffled list by threat position, then measure position", () => {
        const items = [
            { threat: 2, measure: 1 },
            { threat: 1, measure: 2 },
            { threat: 2, measure: 0 },
            { threat: 1, measure: 0 },
        ];
        const sorted = [...items].sort(
            byThreatThenMeasure(
                (item) => item.threat,
                (item) => item.measure
            )
        );
        expect(sorted).toEqual([
            { threat: 1, measure: 0 },
            { threat: 1, measure: 2 },
            { threat: 2, measure: 0 },
            { threat: 2, measure: 1 },
        ]);
    });
});
