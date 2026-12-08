import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "#application/store.ts";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { measureSetsAdapter } from "#application/adapters/measure-sets.adapter.ts";

const selectMeasureSetsAll = measureSetsAdapter.getSelectors((state: RootState) => state.measureSets).selectAll;
const selectProjectId = (_state: RootState, projectId: number) => projectId;

export const measureSetsSelectors = {
    /** The measure sets of a project in display order (the adapter keeps them sorted). */
    selectByProjectId: createSelector([selectMeasureSetsAll, selectProjectId], (measureSets, projectId): MeasureSet[] =>
        measureSets.filter((item) => item.projectId === projectId)
    ),

    selectDefaultByProjectId: createSelector(
        [selectMeasureSetsAll, selectProjectId],
        (measureSets, projectId): MeasureSet | undefined =>
            measureSets.find((item) => item.projectId === projectId && item.isDefault)
    ),

    selectAll: selectMeasureSetsAll,
};
