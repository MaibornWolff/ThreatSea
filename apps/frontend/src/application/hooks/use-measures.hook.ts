import { useCallback } from "react";
import type { Measure } from "#api/types/measure.types.ts";
import { MeasureSetsActions } from "#application/actions/measure-sets.actions.ts";
import { MeasuresActions } from "#application/actions/measures.actions.ts";
import { measuresSelectors } from "#application/selectors/measures.selectors.ts";
import { useAppDispatch, useAppSelector } from "./use-app-redux.hook.ts";

export const useMeasures = ({ projectId }: { projectId: number }) => {
    const dispatch = useAppDispatch();

    /** The measures of the project ordered by the position of their measure set, then by name. */
    const items = useAppSelector((state) => measuresSelectors.selectWithSetByProjectId(state, projectId));
    /** The number of measures per measure set id. Sets without measures have no entry. */
    const measureCountByMeasureSetId = useAppSelector((state) =>
        measuresSelectors.selectCountsByMeasureSetId(state, projectId)
    );
    const isPending = useAppSelector((state) => state.measures.isPending);

    /** Loads the measures together with the measure sets that `items` joins them with. */
    const loadMeasures = useCallback(() => {
        dispatch(MeasureSetsActions.getMeasureSets({ projectId }));
        dispatch(MeasuresActions.getMeasures({ projectId }));
    }, [projectId, dispatch]);

    const deleteMeasure = (data: Measure) => {
        dispatch(MeasuresActions.deleteMeasure({ ...data, projectId }));
    };

    return {
        items,
        measureCountByMeasureSetId,
        isPending,
        loadMeasures,
        deleteMeasure,
    };
};
