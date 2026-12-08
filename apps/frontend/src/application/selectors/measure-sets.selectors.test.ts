import { measureSetsSelectors } from "./measure-sets.selectors";
import { measureSetsAdapter } from "#application/adapters/measure-sets.adapter.ts";
import type { RootState } from "#application/store.types.ts";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { createMeasureSet } from "#test-utils/builders.ts";

const withMeasureSets = (measureSets: MeasureSet[]) =>
    ({
        measureSets: measureSetsAdapter.upsertMany(
            measureSetsAdapter.getInitialState({ isPending: false }),
            measureSets
        ),
    }) as RootState;

describe("measureSetsSelectors", () => {
    describe("selectByProjectId", () => {
        it("returns only the sets of the project", () => {
            const state = withMeasureSets([
                createMeasureSet({ id: 1, projectId: 1 }),
                createMeasureSet({ id: 2, projectId: 2 }),
                createMeasureSet({ id: 3, projectId: 1, position: 1 }),
            ]);

            expect(measureSetsSelectors.selectByProjectId(state, 1).map((set) => set.id)).toEqual([1, 3]);
        });

        it("returns the sets in display order, whatever the insertion order", () => {
            const state = withMeasureSets([
                createMeasureSet({ id: 1, name: "Third", position: 2 }),
                createMeasureSet({ id: 2, name: "First", position: 0 }),
                createMeasureSet({ id: 3, name: "Second", position: 1 }),
            ]);

            expect(measureSetsSelectors.selectByProjectId(state, 1).map((set) => set.name)).toEqual([
                "First",
                "Second",
                "Third",
            ]);
        });

        it("returns an empty list for a project without sets", () => {
            const state = withMeasureSets([createMeasureSet({ id: 1, projectId: 1 })]);

            expect(measureSetsSelectors.selectByProjectId(state, 99)).toEqual([]);
        });
    });

    describe("selectDefaultByProjectId", () => {
        it("returns the default set of the project", () => {
            const state = withMeasureSets([
                createMeasureSet({ id: 1, name: "Quarter 1", position: 0 }),
                createMeasureSet({ id: 2, name: "Default", position: 1, isDefault: true }),
            ]);

            expect(measureSetsSelectors.selectDefaultByProjectId(state, 1)?.name).toBe("Default");
        });

        it("ignores the default sets of other projects", () => {
            const state = withMeasureSets([
                createMeasureSet({ id: 1, projectId: 1 }),
                createMeasureSet({ id: 2, projectId: 2, isDefault: true }),
            ]);

            expect(measureSetsSelectors.selectDefaultByProjectId(state, 1)).toBeUndefined();
        });

        it("returns undefined when nothing is loaded", () => {
            expect(measureSetsSelectors.selectDefaultByProjectId(withMeasureSets([]), 1)).toBeUndefined();
        });
    });
});
