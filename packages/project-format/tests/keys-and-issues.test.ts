import {
    boundPointer,
    pointerBeyondNestingDepth,
    IssueCollector,
    MAX_NESTING_DEPTH,
    MAX_REPORTED_ISSUES,
    quoteValue,
    schemaErrorsToIssues,
} from "../src/issues.js";
import { numberOfKey, toKey, toThreatKey } from "../src/keys.js";

describe("keys", () => {
    it("builds keys", () => {
        expect(toKey("C", 3)).toBe("C-3");
        expect(toThreatKey(4, 2)).toBe("T-4.2");
    });

    it.each([
        ["T-4.2", 2],
        ["CAT-T-12", 12],
        ["C-3", 3],
    ])("extracts the number of %s", (key, expected) => {
        expect(numberOfKey(key)).toBe(expected);
    });

    it("throws for a key without trailing number", () => {
        expect(() => numberOfKey("nope")).toThrow("Key has no trailing number: nope");
    });
});

describe("IssueCollector", () => {
    const report = (collector: IssueCollector, count: number) => {
        for (let index = 0; index < count; index++) {
            collector.report(`/${index}`, "m");
        }
    };

    it("is not full at exactly the limit", () => {
        const collector = new IssueCollector();
        report(collector, MAX_REPORTED_ISSUES);
        expect(collector.issues).toHaveLength(MAX_REPORTED_ISSUES);
        expect(collector.isFull).toBe(false);
    });

    it("keeps the limit and flags overflow once one issue is dropped", () => {
        const collector = new IssueCollector();
        report(collector, MAX_REPORTED_ISSUES + 1);
        expect(collector.issues).toHaveLength(MAX_REPORTED_ISSUES);
        expect(collector.isFull).toBe(true);
    });
});

describe("pointerBeyondNestingDepth", () => {
    const nested = (depth: number) => {
        let value: unknown = [];
        for (let level = 1; level < depth; level++) {
            value = [value];
        }
        return value;
    };

    it("accepts a document within the limit", () => {
        expect(pointerBeyondNestingDepth({ a: nested(MAX_NESTING_DEPTH - 1) })).toBeUndefined();
    });

    it("returns the pointer of the first container below the limit", () => {
        expect(pointerBeyondNestingDepth({ a: { b: nested(MAX_NESTING_DEPTH + 5) } })).toMatch(/^\/a\/b(\/0)+$/);
    });

    it("handles very deep documents without overflowing the stack", () => {
        expect(pointerBeyondNestingDepth(nested(100_000))).toBe("/0".repeat(MAX_NESTING_DEPTH));
    });

    it("escapes pointer segments", () => {
        expect(pointerBeyondNestingDepth({ "a/b": nested(10) }, 3)).toBe("/a~1b/0/0");
    });
});

describe("quoteValue", () => {
    it("wraps a short value in double quotes", () => {
        expect(quoteValue("abc")).toBe('"abc"');
        expect(quoteValue("a".repeat(64))).toBe(`"${"a".repeat(64)}"`);
    });

    it("cuts a longer value to 64 characters including the ellipsis", () => {
        const quoted = quoteValue("a".repeat(1000));
        expect(quoted).toBe(`"${"a".repeat(63)}…"`);
        expect(quoted).toHaveLength(66);
    });

    it("never splits a surrogate pair when cutting", () => {
        const quoted = quoteValue("a".repeat(62) + "😀" + "b");
        expect(quoted).toBe(`"${"a".repeat(62)}…"`);
        expect(quoted.isWellFormed()).toBe(true);
    });

    it("shortens unknown property names", () => {
        const [issue] = schemaErrorsToIssues([
            { keyword: "boolean", instancePath: `/${"x".repeat(1_000_000)}`, message: "" },
        ]);
        expect(issue!.message.length).toBeLessThan(200);
    });
});

describe("boundPointer", () => {
    it("cuts every segment longer than 64 characters and ends it in an ellipsis", () => {
        expect(boundPointer("/" + "x".repeat(100) + "/ok")).toBe("/" + "x".repeat(63) + "…/ok");
    });

    it("keeps a pointer with short segments untouched", () => {
        expect(boundPointer("/assets/0/key")).toBe("/assets/0/key");
        expect(boundPointer("")).toBe("");
    });

    it("drops an escape sequence the cut would split", () => {
        expect(boundPointer("/" + "x".repeat(62) + "~1" + "y")).toBe("/" + "x".repeat(62) + "…");
    });
});
