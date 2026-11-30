import { buildReportExcelTabs } from "#utils/report-excel.ts";
import {
    createAsset,
    createMeasureImpact,
    createProjectReport,
    createReportMeasure,
    createReportThreat,
    createReportThreatMeasure,
} from "#test-utils/builders.ts";

const tabByName = (tabs: ReturnType<typeof buildReportExcelTabs>, name: string) =>
    tabs.find((tab) => tab.name === name)!;

describe("buildReportExcelTabs", () => {
    it("returns the four report sheets in order", () => {
        const tabs = buildReportExcelTabs(createProjectReport());
        expect(tabs.map((tab) => tab.name)).toEqual(["Assets", "Threats", "Measures", "Measure Impacts"]);
    });

    it("joins the asset ids and names of a threat into comma-separated strings", () => {
        const threat = createReportThreat({
            assets: [
                { id: 1, number: 1, name: "Database" },
                { id: 2, number: 2, name: "API" },
            ],
        });
        const tabs = buildReportExcelTabs(createProjectReport({ threats: [threat] }));

        const [row] = tabByName(tabs, "Threats").items as Record<string, unknown>[];
        expect(row!["assetReferences"]).toBe("A-1, A-2");
        expect(row!["assetNames"]).toBe("Database, API");
    });

    it("lists the relevant measures of a threat and leaves them empty when there are none", () => {
        const withMeasures = createReportThreat({
            id: 1,
            measures: [
                createReportThreatMeasure({ measureId: 90, number: 10, name: "Input Validation" }),
                createReportThreatMeasure({ measureId: 91, number: 11, name: "Rate Limiting" }),
            ],
        });
        const withoutMeasures = createReportThreat({ id: 2, measures: [] });
        const tabs = buildReportExcelTabs(createProjectReport({ threats: [withMeasures, withoutMeasures] }));

        const [first, second] = tabByName(tabs, "Threats").items as Record<string, unknown>[];
        expect(first!["relevantMeasures"]).toBe("M-10, M-11");
        expect(first!["relevantMeasureNames"]).toBe("Input Validation, Rate Limiting");
        expect(second!["relevantMeasures"]).toBe("");
        expect(second!["relevantMeasureNames"]).toBe("");
    });

    it("shows threat references and sorts the threat rows by generic threat number, then number", () => {
        const tabs = buildReportExcelTabs(
            createProjectReport({
                threats: [
                    createReportThreat({ id: 1, genericThreatNumber: 4, number: 2 }),
                    createReportThreat({ id: 2, genericThreatNumber: 2, number: 3 }),
                    createReportThreat({ id: 3, genericThreatNumber: 4, number: 1 }),
                ],
            })
        );

        const ids = (tabByName(tabs, "Threats").items as Record<string, unknown>[]).map((row) => row["reference"]);
        expect(ids).toEqual(["T-2.3", "T-4.1", "T-4.2"]);
    });

    it("joins the impacted threats of a measure", () => {
        const measure = createReportMeasure({
            threats: [
                { id: 91, number: 2, genericThreatNumber: 4, name: "SQL Injection" },
                { id: 92, number: 1, genericThreatNumber: 7, name: "XSS" },
            ],
        });
        const tabs = buildReportExcelTabs(createProjectReport({ measures: [measure] }));

        const [row] = tabByName(tabs, "Measures").items as Record<string, unknown>[];
        expect(row!["impactedThreatReferences"]).toBe("T-4.2, T-7.1");
        expect(row!["impactedThreatNames"]).toBe("SQL Injection, XSS");
    });

    it("labels null damage and probability of a measure impact as 'no Impact'", () => {
        const tabs = buildReportExcelTabs(
            createProjectReport({
                measureImpacts: [
                    {
                        ...createMeasureImpact({ damage: null, probability: 2 }),
                        measureNumber: 1,
                        threatNumber: 1,
                        genericThreatNumber: 1,
                    },
                ],
            })
        );

        const [row] = tabByName(tabs, "Measure Impacts").items as Record<string, unknown>[];
        expect(row!["damage"]).toBe("no Impact");
        expect(row!["probability"]).toBe(2);
    });

    it("shows references in the reference columns of the asset, measure and measure impact sheets", () => {
        const tabs = buildReportExcelTabs(
            createProjectReport({
                assets: [{ ...createAsset({ id: 50, number: 4 }) }],
                measures: [createReportMeasure({ id: 60, number: 5 })],
                measureImpacts: [
                    {
                        ...createMeasureImpact({ measureId: 60, threatId: 70 }),
                        measureNumber: 5,
                        threatNumber: 2,
                        genericThreatNumber: 4,
                    },
                ],
            })
        );

        const [asset] = tabByName(tabs, "Assets").items as Record<string, unknown>[];
        const [measure] = tabByName(tabs, "Measures").items as Record<string, unknown>[];
        const [impact] = tabByName(tabs, "Measure Impacts").items as Record<string, unknown>[];
        expect(asset!["reference"]).toBe("A-4");
        expect(measure!["reference"]).toBe("M-5");
        expect(impact!["measureReference"]).toBe("M-5");
        expect(impact!["threatReference"]).toBe("T-4.2");
        expect(typeof asset!["id"]).not.toBe("string");
        expect(typeof measure!["id"]).not.toBe("string");
    });
});
