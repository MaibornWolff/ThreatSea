import { act, renderHook } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import type { ReactNode } from "react";
import { useMatrix } from "./use-matrix.hook";
import { createStore } from "#application/store.ts";
import { translationUtil } from "#utils/translations.ts";
import {
    createThreat,
    createMeasureWithSet,
    createMeasureImpact,
    createMeasureSet,
    createAsset,
    createProject,
} from "#test-utils/builders.ts";
import { THREAT_STATUSES } from "#api/types/threat-statuses.types.ts";
import { ProjectsActions } from "#application/actions/projects.actions.ts";
import {
    mockUseCatalogMeasures,
    mockUseThreats,
    mockUseMeasureImpacts,
    mockUseMeasures,
    mockUseMeasureSets,
} from "#test-utils/mock-hooks.ts";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import type { MeasureWithSet } from "#application/selectors/measures.selectors.ts";
import type { MeasureImpact } from "#api/types/measure-impact.types.ts";
import type { ExtendedThreat } from "#api/types/threat.types.ts";

interface SetupArgs {
    threats?: ExtendedThreat[];
    measures?: MeasureWithSet[];
    measureCountByMeasureSetId?: Map<number, number>;
    measureSets?: MeasureSet[];
    measureImpacts?: MeasureImpact[];
    store?: ReturnType<typeof createStore>;
}

const renderUseMatrix = ({
    threats = [],
    measures = [],
    measureCountByMeasureSetId = new Map(),
    measureSets = [],
    measureImpacts = [],
    store = createStore(),
}: SetupArgs = {}) => {
    mockUseThreats({ items: threats });
    mockUseMeasures({ items: measures, measureCountByMeasureSetId });
    mockUseMeasureSets({ items: measureSets });
    mockUseMeasureImpacts({ items: measureImpacts });
    mockUseCatalogMeasures();

    const wrapper = ({ children }: { children: ReactNode }) => (
        <I18nextProvider i18n={translationUtil}>
            <Provider store={store}>{children}</Provider>
        </I18nextProvider>
    );
    return renderHook(() => useMatrix({ projectId: 1, catalogId: 1, language: "en" }), { wrapper });
};

const earlySet = createMeasureSet({ id: 100, name: "Early", description: "Quick wins", position: 0 });
const middleSet = createMeasureSet({ id: 101, name: "Middle", position: 1 });
const lateSet = createMeasureSet({ id: 102, name: "Late", position: 2 });

// A threat wired to one measure per measure set through measure impacts, so the threat's
// derived `measures[i].active` flags reflect which measure sets are currently enabled.
const linkedSetup = (measureSets: MeasureSet[] = [earlySet, middleSet, lateSet]): SetupArgs => ({
    threats: [createThreat({ id: 1 })],
    measureSets,
    measures: measureSets.map((measureSet, index) =>
        createMeasureWithSet({
            id: 10 + index,
            name: `Measure ${measureSet.name}`,
            measureSetId: measureSet.id,
            measureSetName: measureSet.name,
            measureSetPosition: measureSet.position,
        })
    ),
    measureImpacts: measureSets.map((_, index) =>
        createMeasureImpact({ id: 1 + index, measureId: 10 + index, threatId: 1 })
    ),
});

const activeFlags = (result: { current: ReturnType<typeof useMatrix> }) =>
    result.current.threats[0]?.measures.map((measure) => measure.active);

describe("useMatrix", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("does not load the threats itself, leaving the single page load to useLoadThreatsOnce", () => {
        const loadThreats = vi.fn();
        mockUseMeasures();
        mockUseMeasureSets();
        mockUseMeasureImpacts();
        mockUseCatalogMeasures();
        mockUseThreats({ loadThreats });
        const store = createStore();
        const wrapper = ({ children }: { children: ReactNode }) => (
            <I18nextProvider i18n={translationUtil}>
                <Provider store={store}>{children}</Provider>
            </I18nextProvider>
        );

        const { result } = renderHook(() => useMatrix({ projectId: 1, catalogId: 1, language: "en" }), { wrapper });

        expect(loadThreats).not.toHaveBeenCalled();
        // the page still gets the loader to hand to useLoadThreatsOnce
        expect(result.current.loadThreats).toBe(loadThreats);
    });

    describe("timeline", () => {
        it("has no marks and rests on the Start position when there are no measure sets", () => {
            const { result } = renderUseMatrix({ measureSets: [] });
            const { timeline } = result.current;

            expect(timeline.marks).toEqual([]);
            expect(timeline.minValue).toBe(-1);
            expect(timeline.maxValue).toBe(0);
            expect(timeline.sliderIndex).toBe(-1);
        });

        it("prepends a Start mark and adds one mark per measure set, with its name as tooltip", () => {
            const { result } = renderUseMatrix({ measureSets: [earlySet, middleSet] });
            const { marks } = result.current.timeline;

            expect(marks).toEqual([
                { value: -1, tooltipText: "Start", measureSetId: null },
                { value: 0, tooltipText: "Early", measureSetId: 100 },
                { value: 1, tooltipText: "Middle", measureSetId: 101 },
            ]);
        });

        it("spaces the measure set marks evenly, whatever their measures", () => {
            const { result } = renderUseMatrix({ measureSets: [earlySet, middleSet, lateSet] });
            const { marks, minValue, maxValue } = result.current.timeline;

            expect(marks.slice(1).map((mark) => mark.value)).toEqual([0, 1, 2]);
            expect(minValue).toBe(-1);
            expect(maxValue).toBe(2);
        });

        it("keeps a measure set without measures as a mark", () => {
            const { result } = renderUseMatrix({ measureSets: [earlySet], measures: [] });

            expect(result.current.timeline.marks.map((mark) => mark.tooltipText)).toEqual(["Start", "Early"]);
        });

        it("starts on the Start position", () => {
            const { result } = renderUseMatrix(linkedSetup());

            expect(result.current.timeline.sliderIndex).toBe(-1);
        });
    });

    describe("slider", () => {
        it("enables no measure set while it rests on Start", () => {
            const { result } = renderUseMatrix(linkedSetup());

            expect(activeFlags(result)).toEqual([false, false, false]);
            expect(result.current.measureSetToggles.map((toggle) => toggle.enabled)).toEqual([false, false, false]);
        });

        it("enables the measure sets up to and including the selected one", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setTimelineIndex(1));

            expect(result.current.timeline.sliderIndex).toBe(1);
            expect(activeFlags(result)).toEqual([true, true, false]);
            expect(result.current.measureSetToggles.map((toggle) => toggle.enabled)).toEqual([true, true, false]);
        });

        it("disables every measure set again when moved back to Start", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setTimelineIndex(2));
            act(() => result.current.setTimelineIndex(-1));

            expect(activeFlags(result)).toEqual([false, false, false]);
        });

        it("overwrites individual checkbox choices when it moves", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.toggleMeasureSet(lateSet.id));
            expect(activeFlags(result)).toEqual([false, false, true]);

            act(() => result.current.setTimelineIndex(0));

            expect(activeFlags(result)).toEqual([true, false, false]);
        });

        it("clamps an index beyond the last measure set to the last measure set", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setTimelineIndex(99));

            expect(result.current.timeline.sliderIndex).toBe(2);
            expect(activeFlags(result)).toEqual([true, true, true]);
        });

        it("clamps an index below Start to Start", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setTimelineIndex(-5));

            expect(result.current.timeline.sliderIndex).toBe(-1);
            expect(activeFlags(result)).toEqual([false, false, false]);
        });
    });

    describe("measure set toggles", () => {
        it("lists every measure set in order with its description and the number of its measures", () => {
            const { result } = renderUseMatrix({
                measureSets: [earlySet, middleSet],
                measureCountByMeasureSetId: new Map([
                    [100, 2],
                    [101, 1],
                ]),
            });

            expect(result.current.measureSetToggles).toEqual([
                { id: 100, name: "Early", description: "Quick wins", measureCount: 2, enabled: false },
                { id: 101, name: "Middle", description: "", measureCount: 1, enabled: false },
            ]);
        });

        it("enables a single measure set without moving the slider", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.toggleMeasureSet(middleSet.id));

            expect(activeFlags(result)).toEqual([false, true, false]);
            expect(result.current.timeline.sliderIndex).toBe(-1);
        });

        it("disables an enabled measure set again", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.toggleMeasureSet(middleSet.id));
            act(() => result.current.toggleMeasureSet(middleSet.id));

            expect(activeFlags(result)).toEqual([false, false, false]);
        });

        it("can switch off a measure set that the slider enabled", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setTimelineIndex(2));
            act(() => result.current.toggleMeasureSet(middleSet.id));

            expect(activeFlags(result)).toEqual([true, false, true]);
            expect(result.current.timeline.sliderIndex).toBe(2);
        });

        it("counts the enabled measures of a threat", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setTimelineIndex(1));

            expect(result.current.threats[0]?.activeMeasures).toBe(2);
        });

        it("forgets an enabled measure set once it no longer exists", () => {
            const { result, rerender } = renderUseMatrix(linkedSetup());
            act(() => result.current.toggleMeasureSet(lateSet.id));
            expect(activeFlags(result)).toEqual([false, false, true]);

            const reduced = linkedSetup([earlySet, middleSet]);
            mockUseMeasures({ items: reduced.measures ?? [] });
            mockUseMeasureSets({ items: reduced.measureSets ?? [] });
            mockUseMeasureImpacts({ items: reduced.measureImpacts ?? [] });
            rerender();

            expect(result.current.measureSetToggles.map((toggle) => toggle.id)).toEqual([100, 101]);
            expect(activeFlags(result)).toEqual([false, false]);
        });

        it("keeps the slider on an existing mark when measure sets are removed", () => {
            const { result, rerender } = renderUseMatrix(linkedSetup());
            act(() => result.current.setTimelineIndex(2));

            mockUseMeasureSets({ items: [earlySet] });
            rerender();

            expect(result.current.timeline.sliderIndex).toBe(0);
        });
    });

    describe("measure set toggles expansion", () => {
        it("starts collapsed", () => {
            const { result } = renderUseMatrix(linkedSetup());

            expect(result.current.isMeasureSetTogglesExpanded).toBe(false);
        });

        it("follows the slider alone from the start", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setTimelineIndex(1));

            expect(activeFlags(result)).toEqual([true, true, false]);
        });

        it("shows the toggles when expanded", () => {
            const { result } = renderUseMatrix(linkedSetup());

            act(() => result.current.setMeasureSetTogglesExpanded(true));

            expect(result.current.isMeasureSetTogglesExpanded).toBe(true);
        });

        it("keeps the slider selection when expanded", () => {
            const { result } = renderUseMatrix(linkedSetup());
            act(() => result.current.setTimelineIndex(1));

            act(() => result.current.setMeasureSetTogglesExpanded(true));

            expect(activeFlags(result)).toEqual([true, true, false]);
        });

        it("keeps the individual toggle choices while expanded", () => {
            const { result } = renderUseMatrix(linkedSetup());
            act(() => result.current.setMeasureSetTogglesExpanded(true));

            act(() => result.current.setTimelineIndex(0));
            act(() => result.current.toggleMeasureSet(lateSet.id));

            expect(activeFlags(result)).toEqual([true, false, true]);
        });

        it("hides the toggles when collapsed again", () => {
            const { result } = renderUseMatrix(linkedSetup());
            act(() => result.current.setMeasureSetTogglesExpanded(true));

            act(() => result.current.setMeasureSetTogglesExpanded(false));

            expect(result.current.isMeasureSetTogglesExpanded).toBe(false);
        });

        it("lets the enabled measure sets follow the slider alone once collapsed again", () => {
            const { result } = renderUseMatrix(linkedSetup());
            act(() => result.current.setMeasureSetTogglesExpanded(true));
            act(() => result.current.setTimelineIndex(0));
            act(() => result.current.toggleMeasureSet(lateSet.id));
            act(() => result.current.toggleMeasureSet(earlySet.id));
            expect(activeFlags(result)).toEqual([false, false, true]);

            act(() => result.current.setMeasureSetTogglesExpanded(false));

            expect(activeFlags(result)).toEqual([true, false, false]);
            expect(result.current.measureSetToggles.map((toggle) => toggle.enabled)).toEqual([true, false, false]);
            expect(result.current.timeline.sliderIndex).toBe(0);
        });

        it("enables no measure set when collapsed while the slider rests on Start", () => {
            const { result } = renderUseMatrix(linkedSetup());
            act(() => result.current.setMeasureSetTogglesExpanded(true));
            act(() => result.current.toggleMeasureSet(middleSet.id));

            act(() => result.current.setMeasureSetTogglesExpanded(false));

            expect(activeFlags(result)).toEqual([false, false, false]);
            expect(result.current.timeline.sliderIndex).toBe(-1);
        });

        it("keeps following the slider while collapsed again", () => {
            const { result } = renderUseMatrix(linkedSetup());
            act(() => result.current.setMeasureSetTogglesExpanded(true));
            act(() => result.current.setMeasureSetTogglesExpanded(false));

            act(() => result.current.setTimelineIndex(1));
            expect(activeFlags(result)).toEqual([true, true, false]);

            act(() => result.current.setTimelineIndex(-1));
            expect(activeFlags(result)).toEqual([false, false, false]);
        });

        it("starts from the slider selection when expanded again", () => {
            const { result } = renderUseMatrix(linkedSetup());
            act(() => result.current.setMeasureSetTogglesExpanded(true));
            act(() => result.current.setTimelineIndex(1));
            act(() => result.current.toggleMeasureSet(lateSet.id));
            act(() => result.current.setMeasureSetTogglesExpanded(false));

            act(() => result.current.setMeasureSetTogglesExpanded(true));

            expect(result.current.isMeasureSetTogglesExpanded).toBe(true);
            expect(activeFlags(result)).toEqual([true, true, false]);

            act(() => result.current.toggleMeasureSet(lateSet.id));
            expect(activeFlags(result)).toEqual([true, true, true]);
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
