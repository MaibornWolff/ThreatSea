import { MeasureSetsAPI } from "#api/measure-sets.api.ts";
import { MeasureSetsActions } from "#application/actions/measure-sets.actions.ts";
import { MeasuresActions } from "#application/actions/measures.actions.ts";
import { createStore } from "#application/store.ts";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import type { Measure } from "#api/types/measure.types.ts";
import { createMeasure, createMeasureSet } from "#test-utils/builders.ts";

const defaultSet = createMeasureSet({ id: 1, name: "Default", position: 0, isDefault: true });
const quarterOne = createMeasureSet({ id: 2, name: "Quarter 1", position: 1 });
const quarterTwo = createMeasureSet({ id: 3, name: "Quarter 2", position: 2 });

/** A store that already holds the given sets and measures, as after the pages loaded them. */
const storeWith = (measureSets: MeasureSet[], measures: Measure[] = []) => {
    const store = createStore();
    store.dispatch(MeasureSetsActions.getMeasureSets.fulfilled(measureSets, "req", { projectId: 1 }));
    store.dispatch(MeasuresActions.getMeasures.fulfilled(measures, "req", { projectId: 1 }));
    return store;
};

describe("measure-sets.middleware", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("create and rename", () => {
        it("stores the created set and shows a success alert with its name", async () => {
            vi.spyOn(MeasureSetsAPI, "createMeasureSet").mockResolvedValue(quarterTwo);
            const store = storeWith([defaultSet, quarterOne]);

            store.dispatch(MeasureSetsActions.createMeasureSet({ projectId: 1, name: "Quarter 2", description: "" }));

            await vi.waitFor(() => expect(store.getState().alert.visible).toBe(true));
            expect(store.getState().alert).toMatchObject({
                type: "success",
                text: "Measure set 'Quarter 2' was saved successfully",
            });
            expect(store.getState().measureSets.ids).toEqual([1, 2, 3]);
        });

        it("stores the renamed set and shows a success alert with the new name", async () => {
            vi.spyOn(MeasureSetsAPI, "updateMeasureSet").mockResolvedValue({ ...quarterOne, name: "Q1 2026" });
            const store = storeWith([defaultSet, quarterOne]);

            store.dispatch(
                MeasureSetsActions.updateMeasureSet({ id: 2, projectId: 1, name: "Q1 2026", description: "" })
            );

            await vi.waitFor(() => expect(store.getState().alert.visible).toBe(true));
            expect(store.getState().alert).toMatchObject({
                type: "success",
                text: "Measure set 'Q1 2026' was saved successfully",
            });
            expect(store.getState().measureSets.entities[2]?.name).toBe("Q1 2026");
        });

        it("shows an error alert with the requested name when saving fails", async () => {
            vi.spyOn(MeasureSetsAPI, "createMeasureSet").mockRejectedValue(new Error("duplicate"));
            const store = storeWith([defaultSet]);

            store.dispatch(MeasureSetsActions.createMeasureSet({ projectId: 1, name: "Default", description: "" }));

            await vi.waitFor(() => expect(store.getState().alert.visible).toBe(true));
            expect(store.getState().alert).toMatchObject({
                type: "error",
                text: "Failed to save Measure set 'Default'",
            });
            expect(store.getState().measureSets.ids).toEqual([1]);
        });

        it("shows an error alert with the requested name when renaming fails", async () => {
            vi.spyOn(MeasureSetsAPI, "updateMeasureSet").mockRejectedValue(new Error("duplicate"));
            const store = storeWith([defaultSet, quarterOne]);

            store.dispatch(
                MeasureSetsActions.updateMeasureSet({ id: 2, projectId: 1, name: "Default", description: "" })
            );

            await vi.waitFor(() => expect(store.getState().alert.visible).toBe(true));
            expect(store.getState().alert).toMatchObject({
                type: "error",
                text: "Failed to save Measure set 'Default'",
            });
            expect(store.getState().measureSets.entities[2]?.name).toBe("Quarter 1");
        });
    });

    describe("reorder", () => {
        it("applies the new order without showing an alert", async () => {
            vi.spyOn(MeasureSetsAPI, "reorderMeasureSets").mockResolvedValue([
                { ...quarterOne, position: 0 },
                { ...defaultSet, position: 1 },
            ]);
            const store = storeWith([defaultSet, quarterOne]);

            await store.dispatch(MeasureSetsActions.reorderMeasureSets({ projectId: 1, measureSetIds: [2, 1] }));

            expect(store.getState().measureSets.ids).toEqual([2, 1]);
            expect(store.getState().alert.visible).toBe(false);
        });

        it("shows an error alert and keeps the order when reordering fails", async () => {
            vi.spyOn(MeasureSetsAPI, "reorderMeasureSets").mockRejectedValue(new Error("nope"));
            const store = storeWith([defaultSet, quarterOne]);

            store.dispatch(MeasureSetsActions.reorderMeasureSets({ projectId: 1, measureSetIds: [2, 1] }));

            await vi.waitFor(() => expect(store.getState().alert.visible).toBe(true));
            expect(store.getState().alert).toMatchObject({
                type: "error",
                text: "Failed to reorder the measure sets",
            });
            expect(store.getState().measureSets.ids).toEqual([1, 2]);
        });
    });

    describe("delete", () => {
        it("removes the set, moves its measures into the default set and shows a success alert", async () => {
            vi.spyOn(MeasureSetsAPI, "deleteMeasureSet").mockResolvedValue(undefined);
            const store = storeWith(
                [defaultSet, quarterOne, quarterTwo],
                [
                    createMeasure({ id: 10, measureSetId: 2 }),
                    createMeasure({ id: 11, measureSetId: 2 }),
                    createMeasure({ id: 12, measureSetId: 3 }),
                ]
            );

            store.dispatch(MeasureSetsActions.deleteMeasureSet(quarterOne));

            await vi.waitFor(() => expect(store.getState().alert.visible).toBe(true));
            expect(store.getState().alert).toMatchObject({
                type: "success",
                text: "Measure set 'Quarter 1' was deleted successfully",
            });
            expect(store.getState().measureSets.ids).toEqual([1, 3]);
            const { entities } = store.getState().measures;
            expect(entities[10]?.measureSetId).toBe(1);
            expect(entities[11]?.measureSetId).toBe(1);
            expect(entities[12]?.measureSetId).toBe(3);
        });

        it("renumbers the remaining sets after the delete", async () => {
            vi.spyOn(MeasureSetsAPI, "deleteMeasureSet").mockResolvedValue(undefined);
            const store = storeWith([defaultSet, quarterOne, quarterTwo]);

            await store.dispatch(MeasureSetsActions.deleteMeasureSet(quarterOne));

            const { entities } = store.getState().measureSets;
            expect(entities[1]?.position).toBe(0);
            expect(entities[3]?.position).toBe(1);
        });

        it("still removes the set when the project has no default set in the store", async () => {
            vi.spyOn(MeasureSetsAPI, "deleteMeasureSet").mockResolvedValue(undefined);
            const store = storeWith([quarterOne], [createMeasure({ id: 10, measureSetId: 2 })]);

            await store.dispatch(MeasureSetsActions.deleteMeasureSet(quarterOne));

            expect(store.getState().measureSets.ids).toEqual([]);
            // Nothing to move the measure to, so it is left as it is until the next load.
            expect(store.getState().measures.entities[10]?.measureSetId).toBe(2);
        });

        it("shows an error alert and keeps the set and its measures when deleting fails", async () => {
            vi.spyOn(MeasureSetsAPI, "deleteMeasureSet").mockRejectedValue(new Error("default set"));
            const store = storeWith([defaultSet, quarterOne], [createMeasure({ id: 10, measureSetId: 2 })]);

            store.dispatch(MeasureSetsActions.deleteMeasureSet(quarterOne));

            await vi.waitFor(() => expect(store.getState().alert.visible).toBe(true));
            expect(store.getState().alert).toMatchObject({
                type: "error",
                text: "Failed to delete Measure set 'Quarter 1'",
            });
            expect(store.getState().measureSets.ids).toEqual([1, 2]);
            expect(store.getState().measures.entities[10]?.measureSetId).toBe(2);
        });
    });
});
