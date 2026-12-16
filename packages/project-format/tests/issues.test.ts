import { Settings } from "typebox/system";
import { convertSchemaErrors, schemaIssuesOf } from "../src/issues.js";

function typeErrors(count: number) {
    return Array.from({ length: count }, (_, index) => ({
        keyword: "type",
        instancePath: `/${index}`,
        message: "bad",
    }));
}

describe("convertSchemaErrors", () => {
    it("reports no more issues when the limit holds exactly the issues there are", () => {
        const result = convertSchemaErrors(typeErrors(8), 8, 16);
        expect(result.issues).toHaveLength(8);
        expect(result.hasMoreIssues).toBe(false);
    });

    it("reports more issues when the limit cut one", () => {
        const result = convertSchemaErrors(typeErrors(9), 8, 16);
        expect(result.issues).toHaveLength(8);
        expect(result.hasMoreIssues).toBe(true);
    });

    it("reports more issues when TypeBox reached its error budget", () => {
        expect(convertSchemaErrors(typeErrors(5), 8, 5).hasMoreIssues).toBe(true);
        expect(convertSchemaErrors(typeErrors(5), 8, 6).hasMoreIssues).toBe(false);
    });
});

describe("schemaIssuesOf", () => {
    it("asks the validator for errors under a doubled budget plus lookahead and restores the setting", () => {
        const before = Settings.Get().maxErrors;
        let budgetDuringCall: number | undefined;
        const validator = {
            *Errors() {
                budgetDuringCall = Settings.Get().maxErrors;
                yield* typeErrors(2);
            },
        };
        const result = schemaIssuesOf(validator, {});
        expect(budgetDuringCall).toBe(18);
        expect(Settings.Get().maxErrors).toBe(before);
        expect(result.issues).toHaveLength(2);
    });

    it("restores the setting when the validator throws", () => {
        const before = Settings.Get().maxErrors;
        const validator = {
            Errors(): Iterable<never> {
                throw new Error("boom");
            },
        };
        expect(() => schemaIssuesOf(validator, {})).toThrow("boom");
        expect(Settings.Get().maxErrors).toBe(before);
    });
});
