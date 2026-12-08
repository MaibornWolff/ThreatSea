import { act, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import type { ReactNode } from "react";
import { useMatrix } from "./use-matrix.hook";
import { createStore } from "#application/store.ts";
import { createThreat, createMeasure, createMeasureImpact, createAsset, createProject } from "#test-utils/builders.ts";
import { THREAT_STATUSES } from "#api/types/threat-statuses.types.ts";
import { ProjectsActions } from "#application/actions/projects.actions.ts";
import {
    mockUseCatalogMeasures,
    mockUseThreats,
    mockUseMeasureImpacts,
    mockUseMeasures,
} from "#test-utils/mock-hooks.ts";
import type { Measure } from "#api/types/measure.types.ts";
import type { MeasureImpact } from "#api/types/measure-impact.types.ts";
import type { ExtendedThreat } from "#api/types/threat.types.ts";

interface SetupArgs {
    threats?: ExtendedThreat[];
    measures?: Measure[];
    measureImpacts?: MeasureImpact[];
    store?: ReturnType<typeof createStore>;
}

const renderUseMatrix = ({
    threats = [],
    measures = [],
    measureImpacts = [],
    store = createStore(),
}: SetupArgs = {}) => {
    mockUseThreats({ items: threats });
    mockUseMeasures({ items: measures });
    mockUseMeasureImpacts({ items: measureImpacts });
    mockUseCatalogMeasures();

    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
    return renderHook(() => useMatrix({ projectId: 1, catalogId: 1, language: "en" }), { wrapper });
};

// A threat wired to a single measure through a measure impact, so the threat's
// derived `measures[0].active` flag reflects the timeline-date comparison.
const linkedSetup = (scheduledAt: string): SetupArgs => ({
    threats: [createThreat({ id: 1 })],
    measures: [createMeasure({ id: 10, scheduledAt })],
    measureImpacts: [createMeasureImpact({ id: 1, measureId: 10, threatId: 1 })],
});

describe("useMatrix", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("does not load the threats itself, leaving the single page load to useLoadThreatsOnce", () => {
        const loadThreats = vi.fn();
        mockUseMeasures();
        mockUseMeasureImpacts();
        mockUseCatalogMeasures();
        mockUseThreats({ loadThreats });
        const store = createStore();
        const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;

        const { result } = renderHook(() => useMatrix({ projectId: 1, catalogId: 1, language: "en" }), { wrapper });

        expect(loadThreats).not.toHaveBeenCalled();
        // the page still gets the loader to hand to useLoadThreatsOnce
        expect(result.current.loadThreats).toBe(loadThreats);
    });

    describe("timeline", () => {
        it("anchors an empty timeline to an empty date string when there are no measures", () => {
            const { result } = renderUseMatrix({ measures: [] });
            const { timeline } = result.current;

            expect(timeline.marks).toEqual([]);
            expect(timeline.minValue).toBe(-1);
            expect(timeline.maxValue).toBe(0);
            expect(timeline.startDate).toBe("");
            expect(timeline.endDate).toBe("");
        });

        it("prepends a Start mark and adds one date-labelled mark per measure", () => {
            const measure = createMeasure({ id: 10, scheduledAt: "2025-03-10" });

            const { result } = renderUseMatrix({ measures: [measure] });
            const { marks } = result.current.timeline;

            expect(marks).toHaveLength(2);
            expect(marks[0]).toEqual({ value: -1, tooltipText: "Start", date: null, label: "Start" });
            expect(marks[1]?.value).toBe(0);
            expect(marks[1]?.tooltipText).toBe("2025-03-10");
            expect(marks[1]?.label).toBe("2025-03-10");
        });

        it("preserves the measure's scheduledAt string when building marks", () => {
            const scheduledAt = "2025-03-10";
            const measure = createMeasure({ id: 10, scheduledAt });

            const { result } = renderUseMatrix({ measures: [measure] });
            const { marks } = result.current.timeline;

            expect(marks[1]?.date).toBe(scheduledAt);
            expect(measure.scheduledAt).toBe(scheduledAt);
        });

        it("maps mark values to whole-day offsets from the earliest measure", () => {
            const measures = [
                createMeasure({ id: 1, scheduledAt: "2025-03-10" }),
                createMeasure({ id: 2, scheduledAt: "2025-03-12" }),
                createMeasure({ id: 3, scheduledAt: "2025-03-15" }),
            ];

            const { result } = renderUseMatrix({ measures });
            const { marks, minValue, maxValue } = result.current.timeline;

            expect(marks.slice(1).map((mark) => mark.value)).toEqual([0, 2, 5]);
            expect(minValue).toBe(-1);
            expect(maxValue).toBe(5);
        });

        it("collapses measures on the same calendar day to the same mark value", () => {
            const measures = [
                createMeasure({ id: 1, scheduledAt: "2025-03-10" }),
                createMeasure({ id: 2, scheduledAt: "2025-03-10" }),
            ];

            const { result } = renderUseMatrix({ measures });
            const { marks, maxValue } = result.current.timeline;

            expect(marks.slice(1).map((mark) => mark.value)).toEqual([0, 0]);
            expect(maxValue).toBe(0);
        });
    });

    describe("measure active flag", () => {
        it("is inactive while no timeline date is selected", () => {
            const { result } = renderUseMatrix(linkedSetup("2025-03-10"));

            expect(result.current.threats[0]?.measures[0]?.active).toBe(false);
        });

        it("activates when the timeline date is the same day as the measure", () => {
            const { result } = renderUseMatrix(linkedSetup("2025-03-10"));

            act(() => {
                result.current.setTimelineDate("2025-03-10");
            });

            expect(result.current.threats[0]?.measures[0]?.active).toBe(true);
        });

        it("stays inactive when the timeline date is on an earlier day", () => {
            const { result } = renderUseMatrix(linkedSetup("2025-03-10"));

            act(() => {
                result.current.setTimelineDate("2025-03-09");
            });

            expect(result.current.threats[0]?.measures[0]?.active).toBe(false);
        });

        it("activates when the timeline date is on a later day", () => {
            const { result } = renderUseMatrix(linkedSetup("2025-03-10"));

            act(() => {
                result.current.setTimelineDate("2025-03-11");
            });

            expect(result.current.threats[0]?.measures[0]?.active).toBe(true);
        });
    });

    describe("threat search", () => {
        const searchSetup = (): SetupArgs => ({
            threats: [createThreat({ id: 42, genericThreatNumber: 4, number: 2, name: "Spoofing", description: "" })],
        });

        it("finds a threat by its reference, but not by its bare number or by its database id", () => {
            const { result } = renderUseMatrix(searchSetup());
            const searchResultCount = (searchValue: string) => {
                act(() => {
                    result.current.setThreatSearchValue(searchValue);
                });
                return result.current.threats.length;
            };

            expect(searchResultCount("T-4.2")).toBe(1);
            expect(searchResultCount(" t-4.2 ")).toBe(1);
            expect(searchResultCount("4.2")).toBe(1);
            expect(searchResultCount("2")).toBe(0);
            expect(searchResultCount("42")).toBe(0);
            expect(searchResultCount("T-42")).toBe(0);
        });

        it("finds a threat by its reference only inside the selected matrix cell", () => {
            const { result } = renderUseMatrix({
                threats: [
                    createThreat({
                        id: 42,
                        genericThreatNumber: 4,
                        number: 2,
                        probability: 3,
                        confidentiality: true,
                        assets: [createAsset({ id: 1 })],
                    }),
                ],
            });
            const searchResultCountInCell = (probability: number, damage: number) => {
                act(() => {
                    result.current.setSelectedCell({ probability, damage });
                    result.current.setThreatSearchValue("T-4.2");
                });
                return result.current.threats.length;
            };

            expect(searchResultCountInCell(3, 3)).toBe(1);
            expect(searchResultCountInCell(1, 1)).toBe(0);
        });
    });

    describe("out-of-scope status", () => {
        // A threat with a damaging asset so its gross net values are non-zero unless out of scope.
        const scopedSetup = (status: THREAT_STATUSES): SetupArgs => ({
            threats: [
                createThreat({
                    id: 1,
                    status,
                    probability: 3,
                    confidentiality: true,
                    assets: [createAsset({ id: 1 })],
                }),
            ],
        });

        it("zeroes the net values of an out-of-scope threat", () => {
            const { result } = renderUseMatrix(scopedSetup(THREAT_STATUSES.OUTOFSCOPE));
            const threat = result.current.threats[0];

            expect(threat?.newProbability).toBe(0);
            expect(threat?.newDamage).toBe(0);
            expect(threat?.newRisk).toBe(0);
        });

        it("keeps the net values of an in-scope threat", () => {
            const { result } = renderUseMatrix(scopedSetup(THREAT_STATUSES.NEW));
            const threat = result.current.threats[0];

            expect(threat?.newProbability).toBe(3);
            expect(threat?.newDamage).toBe(3);
            expect(threat?.newRisk).toBe(9);
        });

        it("omits an out-of-scope threat from the risk matrix cells", () => {
            const { result } = renderUseMatrix(scopedSetup(THREAT_STATUSES.OUTOFSCOPE));
            const placed = result.current.matrix.some((row) => row.some((cell) => typeof cell.amount === "number"));

            expect(placed).toBe(false);
        });
    });

    describe("line of tolerance", () => {
        const createStoreWithProject = () => {
            const store = createStore();
            store.dispatch(
                ProjectsActions.getProjects.fulfilled(
                    [createProject({ id: 1, lineOfToleranceGreen: 6, lineOfToleranceRed: 15 })],
                    "req",
                    undefined
                )
            );
            return store;
        };

        it("starts from the saved values", () => {
            const { result } = renderUseMatrix({ store: createStoreWithProject() });

            expect(result.current.currentGreenValue).toBe(6);
            expect(result.current.currentRedValue).toBe(15);
        });

        it("keeps unsaved values after the page is left and reopened", () => {
            const store = createStoreWithProject();
            const first = renderUseMatrix({ store });

            act(() => first.result.current.setLineOfTolerance(3, 10));
            first.unmount();
            const { result } = renderUseMatrix({ store });

            expect(result.current.currentGreenValue).toBe(3);
            expect(result.current.currentRedValue).toBe(10);
        });

        it("goes back to the saved values on reset", () => {
            const { result } = renderUseMatrix({ store: createStoreWithProject() });

            act(() => result.current.setLineOfTolerance(3, 10));
            act(() => result.current.resetLineOfTolerance());

            expect(result.current.currentGreenValue).toBe(6);
            expect(result.current.currentRedValue).toBe(15);
        });

        it("ignores unsaved values of another project", () => {
            const store = createStoreWithProject();
            store.dispatch(
                ProjectsActions.setLineOfToleranceDraft({
                    projectId: 2,
                    lineOfToleranceGreen: 3,
                    lineOfToleranceRed: 10,
                })
            );

            const { result } = renderUseMatrix({ store });

            expect(result.current.currentGreenValue).toBe(6);
            expect(result.current.currentRedValue).toBe(15);
        });

        it("follows the saved values when they change and nothing is unsaved", () => {
            const store = createStoreWithProject();
            const { result } = renderUseMatrix({ store });

            act(() => {
                store.dispatch(
                    ProjectsActions.setProject(
                        createProject({ id: 1, lineOfToleranceGreen: 4, lineOfToleranceRed: 12 })
                    )
                );
            });

            expect(result.current.currentGreenValue).toBe(4);
            expect(result.current.currentRedValue).toBe(12);
        });
    });
});
