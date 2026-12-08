import measureSetsReducer from "./measure-sets.reducer";
import { MeasureSetsActions } from "#application/actions/measure-sets.actions.ts";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { createMeasureSet } from "#test-utils/builders.ts";

const getInitialState = () => measureSetsReducer(undefined, { type: "@@INIT" });

const withSets = (...measureSets: MeasureSet[]) =>
    measureSetsReducer(
        getInitialState(),
        MeasureSetsActions.getMeasureSets.fulfilled(measureSets, "req", { projectId: 1 })
    );

/** The sets in the order the adapter keeps them, which is the display order. */
const orderedSets = (state: ReturnType<typeof getInitialState>) => state.ids.map((id) => state.entities[id]!);

describe("measureSetsReducer", () => {
    describe("initial state", () => {
        it("starts empty and idle", () => {
            const state = getInitialState();

            expect(state.ids).toHaveLength(0);
            expect(state.isPending).toBe(false);
        });
    });

    describe("getMeasureSets lifecycle", () => {
        it("marks the state as pending on pending", () => {
            const next = measureSetsReducer(
                getInitialState(),
                MeasureSetsActions.getMeasureSets.pending("req", { projectId: 1 })
            );

            expect(next.isPending).toBe(true);
        });

        it("replaces all sets on fulfilled and clears pending", () => {
            const pending = measureSetsReducer(
                withSets(createMeasureSet({ id: 9, name: "Stale" })),
                MeasureSetsActions.getMeasureSets.pending("req", { projectId: 1 })
            );
            const next = measureSetsReducer(
                pending,
                MeasureSetsActions.getMeasureSets.fulfilled([createMeasureSet({ id: 1, name: "Fresh" })], "req", {
                    projectId: 1,
                })
            );

            expect(next.ids).toEqual([1]);
            expect(next.isPending).toBe(false);
        });

        it("clears pending on rejected and keeps the sets", () => {
            const pending = measureSetsReducer(
                withSets(createMeasureSet({ id: 1 })),
                MeasureSetsActions.getMeasureSets.pending("req", { projectId: 1 })
            );
            const next = measureSetsReducer(
                pending,
                MeasureSetsActions.getMeasureSets.rejected(new Error("nope"), "req", { projectId: 1 })
            );

            expect(next.isPending).toBe(false);
            expect(next.ids).toEqual([1]);
        });
    });

    describe("ordering", () => {
        it("sorts the sets by position", () => {
            const state = withSets(
                createMeasureSet({ id: 1, name: "Third", position: 2 }),
                createMeasureSet({ id: 2, name: "First", position: 0 }),
                createMeasureSet({ id: 3, name: "Second", position: 1 })
            );

            expect(orderedSets(state).map((measureSet) => measureSet.name)).toEqual(["First", "Second", "Third"]);
        });

        it("falls back to the id for sets sharing a position", () => {
            const state = withSets(
                createMeasureSet({ id: 7, name: "Later", position: 0 }),
                createMeasureSet({ id: 3, name: "Earlier", position: 0 })
            );

            expect(orderedSets(state).map((measureSet) => measureSet.name)).toEqual(["Earlier", "Later"]);
        });
    });

    describe("setMeasureSet", () => {
        it("adds a new set at its position", () => {
            const state = withSets(
                createMeasureSet({ id: 1, name: "First", position: 0 }),
                createMeasureSet({ id: 2, name: "Last", position: 2 })
            );
            const next = measureSetsReducer(
                state,
                MeasureSetsActions.setMeasureSet(createMeasureSet({ id: 3, name: "Middle", position: 1 }))
            );

            expect(orderedSets(next).map((measureSet) => measureSet.name)).toEqual(["First", "Middle", "Last"]);
        });

        it("updates an existing set without duplicating it", () => {
            const state = withSets(createMeasureSet({ id: 5, name: "Old" }));
            const next = measureSetsReducer(
                state,
                MeasureSetsActions.setMeasureSet(createMeasureSet({ id: 5, name: "Renamed" }))
            );

            expect(next.entities[5]?.name).toBe("Renamed");
            expect(next.ids).toHaveLength(1);
        });
    });

    describe("reorderMeasureSets", () => {
        it("applies the positions returned by the server", () => {
            const state = withSets(
                createMeasureSet({ id: 1, name: "A", position: 0 }),
                createMeasureSet({ id: 2, name: "B", position: 1 }),
                createMeasureSet({ id: 3, name: "C", position: 2 })
            );
            const next = measureSetsReducer(
                state,
                MeasureSetsActions.reorderMeasureSets.fulfilled(
                    [
                        createMeasureSet({ id: 3, name: "C", position: 0 }),
                        createMeasureSet({ id: 1, name: "A", position: 1 }),
                        createMeasureSet({ id: 2, name: "B", position: 2 }),
                    ],
                    "req",
                    { projectId: 1, measureSetIds: [3, 1, 2] }
                )
            );

            expect(orderedSets(next).map((measureSet) => measureSet.name)).toEqual(["C", "A", "B"]);
        });
    });

    describe("removeMeasureSet", () => {
        it("removes the set and renumbers the remaining sets of the project to 0..n-1", () => {
            const state = withSets(
                createMeasureSet({ id: 1, name: "A", position: 0, isDefault: true }),
                createMeasureSet({ id: 2, name: "B", position: 1 }),
                createMeasureSet({ id: 3, name: "C", position: 2 })
            );
            const next = measureSetsReducer(state, MeasureSetsActions.removeMeasureSet(state.entities[2]!));

            expect(next.ids).toEqual([1, 3]);
            expect(orderedSets(next).map((measureSet) => measureSet.position)).toEqual([0, 1]);
        });

        it("does not touch the positions of other projects", () => {
            const state = withSets(
                createMeasureSet({ id: 1, projectId: 1, position: 0 }),
                createMeasureSet({ id: 2, projectId: 1, position: 1 }),
                createMeasureSet({ id: 3, projectId: 2, position: 4 })
            );
            const next = measureSetsReducer(state, MeasureSetsActions.removeMeasureSet(state.entities[2]!));

            expect(next.entities[3]?.position).toBe(4);
        });
    });
});
