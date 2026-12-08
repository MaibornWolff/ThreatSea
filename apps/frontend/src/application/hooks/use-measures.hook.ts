import { useCallback } from "react";
import type { Measure } from "#api/types/measure.types.ts";
import { MeasuresActions } from "#application/actions/measures.actions.ts";
import { measuresSelectors } from "#application/selectors/measures.selectors.ts";
import { useAppDispatch, useAppSelector } from "./use-app-redux.hook.ts";

export const useMeasures = ({ projectId }: { projectId: number }) => {
    const dispatch = useAppDispatch();

    /** The measures of the project ordered by the position of their measure set, then by name. */
    const items = useAppSelector((state) => measuresSelectors.selectWithSetByProjectId(state, projectId));
    const isPending = useAppSelector((state) => state.measures.isPending);

    const loadMeasures = useCallback(() => {
        dispatch(MeasuresActions.getMeasures({ projectId }));
    }, [projectId, dispatch]);

    const deleteMeasure = (data: Measure) => {
        dispatch(MeasuresActions.deleteMeasure({ ...data, projectId }));
    };

    return {
        items,
        isPending,
        loadMeasures,
        deleteMeasure,
    };
};
