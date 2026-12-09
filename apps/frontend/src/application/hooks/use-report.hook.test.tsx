import { act, renderHook, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import type { ReactNode } from "react";
import { ProjectsAPI } from "#api/projects.api.ts";
import { mockUseAlert } from "#test-utils/mock-hooks.ts";
import {
    createMeasureSet,
    createProjectReport,
    createReportMeasure,
    createReportThreat,
    createReportThreatMeasure,
} from "#test-utils/builders.ts";
import { translationUtil } from "#utils/translations.ts";
import { useReport } from "#application/hooks/use-report.hook.ts";
import type { ProjectReport } from "#api/types/project.types.ts";
import { THREAT_STATUSES } from "#api/types/threat-statuses.types.ts";

const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nextProvider i18n={translationUtil}>{children}</I18nextProvider>
);

const renderUseReport = (report: ProjectReport) => {
    vi.spyOn(ProjectsAPI, "getReport").mockResolvedValue(report);
    return renderHook(() => useReport({ projectId: 1 }), { wrapper });
};

beforeEach(() => {
    mockUseAlert();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("useReport", () => {
    it("fetches the report on mount and exposes the data", async () => {
        const report = createProjectReport({ threats: [createReportThreat({ id: 1 })] });
        const { result } = renderUseReport(report);

        await waitFor(() => expect(result.current.data).not.toBeNull());

        expect(result.current.data?.threats).toHaveLength(1);
        expect(result.current.threats).toHaveLength(1);
    });

    it("shows an error message when the report fetch fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        vi.spyOn(ProjectsAPI, "getReport").mockRejectedValue(new Error("boom"));
        const showErrorMessage = vi.fn();
        mockUseAlert({ showErrorMessage });

        renderHook(() => useReport({ projectId: 1 }), { wrapper });

        await waitFor(() => expect(showErrorMessage).toHaveBeenCalledTimes(1));
    });

    it("derives the filename from the project name once the report is loaded", async () => {
        const report = createProjectReport({ project: { ...createProjectReport().project, name: "My Project" } });
        const { result } = renderUseReport(report);

        await waitFor(() => expect(result.current.data).not.toBeNull());

        expect(result.current.filename).toMatch(/_My Project$/);
    });

    it("sorts threats by net risk descending by default and flips with the sort direction", async () => {
        const report = createProjectReport({
            threats: [createReportThreat({ id: 1, netRisk: 5 }), createReportThreat({ id: 2, netRisk: 20 })],
        });
        const { result } = renderUseReport(report);

        await waitFor(() => expect(result.current.threats).toHaveLength(2));
        expect(result.current.threats?.map((threat) => threat.netRisk)).toEqual([20, 5]);

        act(() => result.current.setSortDirection("asc"));
        expect(result.current.threats?.map((threat) => threat.netRisk)).toEqual([5, 20]);
    });

    describe("measure set range", () => {
        const earlySet = createMeasureSet({ id: 100, name: "Early", position: 0 });
        const middleSet = createMeasureSet({ id: 101, name: "Middle", position: 1 });
        const lateSet = createMeasureSet({ id: 102, name: "Late", position: 2 });

        const rangeReport = () =>
            createProjectReport({
                threats: [
                    createReportThreat({
                        probability: 4,
                        damage: 5,
                        netProbability: 2,
                        netDamage: 3,
                        netRisk: 6,
                        measures: [
                            createReportThreatMeasure({
                                measureSetId: 100,
                                measureSetName: "Early",
                                measureSetPosition: 0,
                                impactsProbability: true,
                                probability: 2,
                            }),
                            createReportThreatMeasure({
                                measureSetId: 102,
                                measureSetName: "Late",
                                measureSetPosition: 2,
                                impactsDamage: true,
                                damage: 3,
                            }),
                        ],
                    }),
                ],
                // deliberately unordered, the hook has to sort by position
                measureSets: [lateSet, earlySet, middleSet],
                measures: [
                    createReportMeasure({
                        id: 1,
                        measureSetId: 100,
                        measureSetName: "Early",
                        measureSetPosition: 0,
                    }),
                    createReportMeasure({
                        id: 2,
                        measureSetId: 102,
                        measureSetName: "Late",
                        measureSetPosition: 2,
                    }),
                ],
            });

        it("lists the measure sets of the report ordered by position", async () => {
            const { result } = renderUseReport(rangeReport());

            await waitFor(() => expect(result.current.data).not.toBeNull());

            expect(result.current.measureSets.map((measureSet) => measureSet.name)).toEqual([
                "Early",
                "Middle",
                "Late",
            ]);
        });

        it("starts without a range and exposes no until set name", async () => {
            const { result } = renderUseReport(rangeReport());

            await waitFor(() => expect(result.current.threats).toHaveLength(1));

            expect(result.current.fromMeasureSetId).toBeNull();
            expect(result.current.untilMeasureSetId).toBeNull();
            expect(result.current.untilMeasureSetName).toBeNull();
            expect(result.current.measures).toHaveLength(2);
        });

        it("recomputes the exposed net risk from the measures inside the selected range (issue #877)", async () => {
            const { result } = renderUseReport(rangeReport());

            await waitFor(() => expect(result.current.threats).toHaveLength(1));
            expect(result.current.threats?.[0]?.netRisk).toBe(6);

            act(() => {
                result.current.setFromMeasureSetId(100);
                result.current.setUntilMeasureSetId(101);
            });

            expect(result.current.threats?.[0]?.netRisk).toBe(10);
        });

        it("keeps only the measures of the sets inside the range and names the until set", async () => {
            const { result } = renderUseReport(rangeReport());
            await waitFor(() => expect(result.current.measures).toHaveLength(2));

            act(() => result.current.setUntilMeasureSetId(101));

            expect(result.current.measures?.map((measure) => measure.id)).toEqual([1]);
            expect(result.current.untilMeasureSetName).toBe("Middle");
        });

        it("applies only the lower bound when no until set is selected", async () => {
            const { result } = renderUseReport(rangeReport());
            await waitFor(() => expect(result.current.measures).toHaveLength(2));

            act(() => result.current.setFromMeasureSetId(101));

            expect(result.current.measures?.map((measure) => measure.id)).toEqual([2]);
        });

        it("exposes the positions of the selected sets", async () => {
            const { result } = renderUseReport(rangeReport());
            await waitFor(() => expect(result.current.measures).toHaveLength(2));
            expect(result.current.fromPosition).toBeNull();
            expect(result.current.untilPosition).toBeNull();

            act(() => {
                result.current.setFromMeasureSetId(101);
                result.current.setUntilMeasureSetId(102);
            });

            expect(result.current.fromPosition).toBe(1);
            expect(result.current.untilPosition).toBe(2);
        });

        it("ignores a selected set that is not part of the report", async () => {
            const { result } = renderUseReport(rangeReport());
            await waitFor(() => expect(result.current.measures).toHaveLength(2));

            act(() => result.current.setUntilMeasureSetId(999));

            expect(result.current.measures).toHaveLength(2);
            expect(result.current.untilMeasureSetName).toBeNull();
            expect(result.current.untilPosition).toBeNull();
        });
    });

    describe("milestones", () => {
        const milestoneReport = () =>
            createProjectReport({
                threats: [
                    createReportThreat({
                        id: 1,
                        probability: 4,
                        damage: 5,
                        measures: [
                            createReportThreatMeasure({
                                measureSetId: 100,
                                measureSetName: "Early",
                                measureSetPosition: 0,
                                impactsProbability: true,
                                probability: 2,
                            }),
                            createReportThreatMeasure({
                                measureSetId: 102,
                                measureSetName: "Late",
                                measureSetPosition: 2,
                                impactsDamage: true,
                                damage: 3,
                            }),
                        ],
                    }),
                ],
                measureSets: [
                    createMeasureSet({ id: 100, name: "Early", position: 0 }),
                    createMeasureSet({ id: 101, name: "Middle", position: 1 }),
                    createMeasureSet({ id: 102, name: "Late", position: 2 }),
                ],
                measures: [
                    createReportMeasure({ id: 2, measureSetId: 102, measureSetName: "Late", measureSetPosition: 2 }),
                    createReportMeasure({ id: 1, measureSetId: 100, measureSetName: "Early", measureSetPosition: 0 }),
                    createReportMeasure({ id: 3, measureSetId: 100, measureSetName: "Early", measureSetPosition: 0 }),
                ],
            });

        it("creates one milestone per measure set with measures, ordered by set position", async () => {
            const { result } = renderUseReport(milestoneReport());

            await waitFor(() => expect(result.current.milestones).toHaveLength(2));

            expect(result.current.milestones?.map((milestone) => milestone.measureSetName)).toEqual(["Early", "Late"]);
            expect(result.current.milestones?.[0]?.measures?.map((measure) => measure.id)).toEqual([1, 3]);
        });

        it("skips a measure set without measures", async () => {
            const { result } = renderUseReport(milestoneReport());

            await waitFor(() => expect(result.current.milestones).not.toBeNull());

            expect(result.current.milestones?.some((milestone) => milestone.measureSetId === 101)).toBe(false);
        });

        it("accumulates the measures of the earlier sets in each milestone matrix", async () => {
            const { result } = renderUseReport(milestoneReport());
            await waitFor(() => expect(result.current.milestones).toHaveLength(2));
            const [early, late] = result.current.milestones ?? [];

            // Gross 4 x 5. Early lowers the probability to 2, Late additionally lowers the damage to 3.
            // Probability 2 -> row 5 - 2 = 3, damage 5 -> column 4. Damage 3 -> column 2.
            expect(early?.matrix?.[3]?.[4]?.amount).toBe(1);
            expect(late?.matrix?.[3]?.[2]?.amount).toBe(1);
        });

        it("toggles active via the ids in riskMatrixMeasures", async () => {
            const { result } = renderUseReport(milestoneReport());

            await waitFor(() => expect(result.current.milestones).toHaveLength(2));
            expect(result.current.milestones?.map((milestone) => milestone.active)).toEqual([false, false]);

            act(() => result.current.setRiskMatrixMeasures([102]));

            expect(result.current.milestones?.map((milestone) => milestone.active)).toEqual([false, true]);
        });

        it("only creates milestones for the sets inside the selected range", async () => {
            const { result } = renderUseReport(milestoneReport());
            await waitFor(() => expect(result.current.milestones).toHaveLength(2));

            act(() => result.current.setFromMeasureSetId(102));

            expect(result.current.milestones?.map((milestone) => milestone.measureSetName)).toEqual(["Late"]);
        });
    });

    describe("out-of-scope threats in the risk matrices", () => {
        // Probability 4 and damage 5 place a threat in row 5 - 4 = 1, column 5 - 1 = 4.
        const cellAmount = (matrix: ReturnType<typeof useReport>["bruttoMatrix"]) => matrix?.[1]?.[4]?.amount;
        const placedThreats = (matrix: ReturnType<typeof useReport>["nettoMatrix"]) =>
            (matrix ?? []).flat().reduce((sum, cell) => sum + (cell.amount ?? 0), 0);

        it("leaves a threat the user set out of scope out of the before matrix", async () => {
            const report = createProjectReport({
                threats: [
                    createReportThreat({ id: 1, status: THREAT_STATUSES.IN_PROGRESS }),
                    createReportThreat({
                        id: 2,
                        status: THREAT_STATUSES.OUTOFSCOPE,
                        netProbability: 0,
                        netDamage: 0,
                        netRisk: 0,
                    }),
                ],
            });
            const { result } = renderUseReport(report);

            await waitFor(() => expect(result.current.bruttoMatrix).not.toBeNull());
            expect(cellAmount(result.current.bruttoMatrix)).toBe(1);
        });

        it("keeps a threat a measure set out of scope in the before matrix, but not in the after matrix", async () => {
            const report = createProjectReport({
                threats: [
                    createReportThreat({
                        id: 1,
                        status: THREAT_STATUSES.FINALIZED,
                        measures: [createReportThreatMeasure({ setsOutOfScope: true })],
                        netProbability: 0,
                        netDamage: 0,
                        netRisk: 0,
                    }),
                ],
            });
            const { result } = renderUseReport(report);

            await waitFor(() => expect(result.current.bruttoMatrix).not.toBeNull());
            expect(cellAmount(result.current.bruttoMatrix)).toBe(1);
            expect(placedThreats(result.current.nettoMatrix)).toBe(0);
        });
    });
});
