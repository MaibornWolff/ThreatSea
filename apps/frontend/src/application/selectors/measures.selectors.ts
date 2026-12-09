import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "#application/store.ts";
import type { Measure } from "#api/types/measure.types.ts";
import { measuresAdapter } from "#application/adapters/measures.adapter.ts";

/** A measure together with the name and display position of the measure set it belongs to. */
export type MeasureWithSet = Measure & {
    measureSetName: string;
    measureSetPosition: number;
};

const selectMeasuresEntities = (state: RootState) => state.measures.entities;
const selectMeasureSetsEntities = (state: RootState) => state.measureSets.entities;
const selectProjectId = (_state: RootState, projectId: number) => projectId;

const selectByProjectId = createSelector(
    [selectMeasuresEntities, selectProjectId],
    (entities, projectId): Measure[] => {
        return Object.values(entities).filter((item) => item.projectId === projectId);
    }
);

export const measuresSelectors = {
    selectByProjectId,

    /** The number of measures of a project per measure set id. Sets without measures have no entry. */
    selectCountsByMeasureSetId: createSelector([selectByProjectId], (measures): Map<number, number> => {
        const counts = new Map<number, number>();
        for (const measure of measures) {
            counts.set(measure.measureSetId, (counts.get(measure.measureSetId) ?? 0) + 1);
        }
        return counts;
    }),

    /**
     * The measures of a project joined with their measure set, ordered by the
     * position of the set and then by name. A measure whose set is not loaded
     * (yet) sorts last and has an empty set name.
     */
    selectWithSetByProjectId: createSelector(
        [selectMeasuresEntities, selectMeasureSetsEntities, selectProjectId],
        (measureEntities, measureSetEntities, projectId): MeasureWithSet[] =>
            Object.values(measureEntities)
                .filter((item) => item.projectId === projectId)
                .map((measure) => {
                    const measureSet = measureSetEntities[measure.measureSetId];
                    return {
                        ...measure,
                        measureSetName: measureSet?.name ?? "",
                        measureSetPosition: measureSet?.position ?? Number.MAX_SAFE_INTEGER,
                    };
                })
                .sort(
                    (first, second) =>
                        first.measureSetPosition - second.measureSetPosition || first.name.localeCompare(second.name)
                )
    ),

    selectAll: measuresAdapter.getSelectors((state: RootState) => state.measures).selectAll,
};
