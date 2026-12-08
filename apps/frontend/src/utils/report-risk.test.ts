import {
    calcActiveMeasureNetRisk,
    calcRiskBarGraph,
    filterMeasuresByMeasureSetRange,
    filterThreatsByMeasureSetRange,
    getOutOfScopeReason,
    type RiskMatrix,
} from "#utils/report-risk.ts";
import { createReportMeasure, createReportThreat, createReportThreatMeasure } from "#test-utils/builders.ts";
import { THREAT_STATUSES } from "#api/types/threat-statuses.types.ts";

describe("filterThreatsByMeasureSetRange", () => {
    it("returns the threats unchanged when no range is set", () => {
        const threats = [createReportThreat()];
        expect(filterThreatsByMeasureSetRange(threats, null, null)).toBe(threats);
    });

    it("keeps only the measures whose set lies inside the range", () => {
        const first = createReportThreatMeasure({ id: 1, measureSetPosition: 0 });
        const third = createReportThreatMeasure({ id: 2, measureSetPosition: 2 });
        const threat = createReportThreat({ measures: [first, third] });

        const filtered = filterThreatsByMeasureSetRange([threat], 0, 1)[0]!;

        expect(filtered.measures).toHaveLength(1);
        expect(filtered.measures[0]).toBe(first);
    });

    it("recomputes the net values from the surviving measures only (issue #877)", () => {
        // Gross 4 x 5 = 20. The first set lowers probability to 2, the third set lowers damage to 3.
        const early = createReportThreatMeasure({
            measureSetPosition: 0,
            impactsProbability: true,
            probability: 2,
        });
        const late = createReportThreatMeasure({
            measureSetPosition: 2,
            impactsDamage: true,
            damage: 3,
        });
        const threat = createReportThreat({
            probability: 4,
            damage: 5,
            measures: [early, late],
            // stale full-set net that must NOT leak through once the late set is filtered out
            netProbability: 2,
            netDamage: 3,
            netRisk: 6,
        });

        const filtered = filterThreatsByMeasureSetRange([threat], 0, 1)[0]!;

        expect(filtered.netProbability).toBe(2);
        expect(filtered.netDamage).toBe(5);
        expect(filtered.netRisk).toBe(10);
    });

    it("restores the gross net values when the range excludes every measure", () => {
        const measure = createReportThreatMeasure({
            measureSetPosition: 2,
            impactsProbability: true,
            probability: 1,
        });
        const threat = createReportThreat({
            probability: 4,
            damage: 5,
            measures: [measure],
            netProbability: 1,
            netDamage: 5,
            netRisk: 5,
        });

        const filtered = filterThreatsByMeasureSetRange([threat], 0, 1)[0]!;

        expect(filtered.measures).toHaveLength(0);
        expect(filtered.netProbability).toBe(4);
        expect(filtered.netDamage).toBe(5);
        expect(filtered.netRisk).toBe(20);
    });

    it("keeps an out-of-scope threat at zero when the range excludes every measure", () => {
        const measure = createReportThreatMeasure({
            measureSetPosition: 2,
            impactsProbability: true,
            probability: 1,
        });
        const threat = createReportThreat({
            status: THREAT_STATUSES.OUTOFSCOPE,
            probability: 4,
            damage: 5,
            measures: [measure],
            netProbability: 0,
            netDamage: 0,
            netRisk: 0,
        });

        const filtered = filterThreatsByMeasureSetRange([threat], 0, 1)[0]!;

        expect(filtered.measures).toHaveLength(0);
        expect(filtered.netProbability).toBe(0);
        expect(filtered.netDamage).toBe(0);
        expect(filtered.netRisk).toBe(0);
    });

    it("excludes measures without a set position", () => {
        const placed = createReportThreatMeasure({ measureSetPosition: 0 });
        const unplaced = createReportThreatMeasure({ measureSetPosition: undefined });
        const threat = createReportThreat({ measures: [placed, unplaced] });

        const filtered = filterThreatsByMeasureSetRange([threat], 0, null)[0]!;

        expect(filtered.measures).toHaveLength(1);
        expect(filtered.measures[0]).toBe(placed);
    });

    it("treats both range bounds as inclusive", () => {
        const onFrom = createReportThreatMeasure({ measureSetPosition: 1 });
        const onUntil = createReportThreatMeasure({ measureSetPosition: 3 });
        const outside = createReportThreatMeasure({ measureSetPosition: 4 });
        const threat = createReportThreat({ measures: [onFrom, onUntil, outside] });

        const filtered = filterThreatsByMeasureSetRange([threat], 1, 3)[0]!;

        expect(filtered.measures).toEqual([onFrom, onUntil]);
    });

    it("treats a missing bound as unbounded", () => {
        const first = createReportThreatMeasure({ measureSetPosition: 0 });
        const last = createReportThreatMeasure({ measureSetPosition: 5 });
        const threat = createReportThreat({ measures: [first, last] });

        expect(filterThreatsByMeasureSetRange([threat], null, 2)[0]!.measures).toEqual([first]);
        expect(filterThreatsByMeasureSetRange([threat], 2, null)[0]!.measures).toEqual([last]);
    });
});

describe("filterMeasuresByMeasureSetRange", () => {
    it("returns the measures unchanged when no range is set", () => {
        const measures = [createReportMeasure()];
        expect(filterMeasuresByMeasureSetRange(measures, null, null)).toBe(measures);
    });

    it("keeps only the measures whose set lies inside the range", () => {
        const first = createReportMeasure({ id: 1, measureSetPosition: 0 });
        const third = createReportMeasure({ id: 2, measureSetPosition: 2 });

        const filtered = filterMeasuresByMeasureSetRange([first, third], 0, 1);

        expect(filtered).toHaveLength(1);
        expect(filtered[0]!.id).toBe(1);
    });

    it("applies only the lower bound when the upper bound is absent", () => {
        const first = createReportMeasure({ id: 1, measureSetPosition: 0 });
        const third = createReportMeasure({ id: 2, measureSetPosition: 2 });

        const filtered = filterMeasuresByMeasureSetRange([first, third], 1, null);

        expect(filtered.map((measure) => measure.id)).toEqual([2]);
    });

    it("applies only the upper bound when the lower bound is absent", () => {
        const first = createReportMeasure({ id: 1, measureSetPosition: 0 });
        const third = createReportMeasure({ id: 2, measureSetPosition: 2 });

        const filtered = filterMeasuresByMeasureSetRange([first, third], null, 1);

        expect(filtered.map((measure) => measure.id)).toEqual([1]);
    });
});

describe("calcActiveMeasureNetRisk", () => {
    it("applies only the measures of sets up to and including the given position", () => {
        const early = createReportThreatMeasure({
            measureSetPosition: 0,
            impactsProbability: true,
            probability: 2,
        });
        const late = createReportThreatMeasure({
            measureSetPosition: 2,
            impactsDamage: true,
            damage: 1,
        });
        const threat = createReportThreat({ probability: 4, damage: 5, measures: [early, late] });

        const { netProbability, netDamage, netRisk } = calcActiveMeasureNetRisk(threat, 1);

        expect(netProbability).toBe(2);
        expect(netDamage).toBe(5);
        expect(netRisk).toBe(10);
    });

    it("includes the measures of the set at the given position", () => {
        const measure = createReportThreatMeasure({
            measureSetPosition: 1,
            impactsProbability: true,
            probability: 2,
        });
        const threat = createReportThreat({ probability: 4, damage: 5, measures: [measure] });

        expect(calcActiveMeasureNetRisk(threat, 1).netProbability).toBe(2);
        expect(calcActiveMeasureNetRisk(threat, 0).netProbability).toBe(4);
    });

    it("ignores measures without a set position", () => {
        const measure = createReportThreatMeasure({
            measureSetPosition: undefined,
            impactsProbability: true,
            probability: 1,
        });
        const threat = createReportThreat({ probability: 4, damage: 5, measures: [measure] });

        expect(calcActiveMeasureNetRisk(threat, 99).netProbability).toBe(4);
    });

    it("reports zero for an out-of-scope threat before any of its measures applies", () => {
        // A user's out-of-scope decision is not tied to a set, so it applies to every milestone,
        // unlike a measure that only takes effect from its set onwards.
        const measure = createReportThreatMeasure({
            measureSetPosition: 2,
            impactsProbability: true,
            probability: 2,
        });
        const threat = createReportThreat({
            status: THREAT_STATUSES.OUTOFSCOPE,
            probability: 4,
            damage: 5,
            measures: [measure],
        });

        const { netProbability, netDamage, netRisk } = calcActiveMeasureNetRisk(threat, 0);

        expect(netProbability).toBe(0);
        expect(netDamage).toBe(0);
        expect(netRisk).toBe(0);
    });
});

describe("getOutOfScopeReason", () => {
    it("returns null for an ordinary threat", () => {
        expect(getOutOfScopeReason(createReportThreat())).toBeNull();
    });

    it("reports the status when a user put the threat out of scope", () => {
        const threat = createReportThreat({ status: THREAT_STATUSES.OUTOFSCOPE });

        expect(getOutOfScopeReason(threat)).toBe("status");
    });

    it("reports the measure when a finalized threat carries an out-of-scope impact", () => {
        const threat = createReportThreat({
            status: THREAT_STATUSES.FINALIZED,
            measures: [createReportThreatMeasure({ setsOutOfScope: true })],
        });

        expect(getOutOfScopeReason(threat)).toBe("measure");
    });

    it("prefers the status over the measure when both apply", () => {
        const threat = createReportThreat({
            status: THREAT_STATUSES.OUTOFSCOPE,
            measures: [createReportThreatMeasure({ setsOutOfScope: true })],
        });

        expect(getOutOfScopeReason(threat)).toBe("status");
    });

    it("returns null for a threat whose damage is zero without being out of scope", () => {
        // A threat with no affected protection goal has a damage of 0, which must not be read
        // as being out of scope.
        const threat = createReportThreat({ damage: 0, netDamage: 0, netRisk: 0 });

        expect(getOutOfScopeReason(threat)).toBeNull();
    });
});

describe("calcRiskBarGraph", () => {
    it("returns null for a null matrix", () => {
        expect(calcRiskBarGraph(null)).toBeNull();
    });

    it("sums the cell amounts per traffic-light colour", () => {
        const matrix: RiskMatrix = [
            [
                { color: "green", amount: 2 },
                { color: "red", amount: 1 },
            ],
            [
                { color: "yellow", amount: 3 },
                { color: "grey", amount: 5 },
            ],
        ];

        expect(calcRiskBarGraph(matrix)).toEqual({ green: 2, yellow: 3, red: 1 });
    });
});
