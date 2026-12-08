import { useCallback } from "react";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { MeasureSetsActions } from "#application/actions/measure-sets.actions.ts";
import { measureSetsSelectors } from "#application/selectors/measure-sets.selectors.ts";
import { useAppDispatch, useAppSelector } from "./use-app-redux.hook.ts";

export type MeasureSetMoveDirection = "up" | "down";

export const useMeasureSets = ({ projectId }: { projectId: number }) => {
    const dispatch = useAppDispatch();

    /** The measure sets of the project in display order. */
    const items = useAppSelector((state) => measureSetsSelectors.selectByProjectId(state, projectId));
    const defaultMeasureSet = useAppSelector((state) =>
        measureSetsSelectors.selectDefaultByProjectId(state, projectId)
    );
    const isPending = useAppSelector((state) => state.measureSets.isPending);

    const loadMeasureSets = useCallback(() => {
        dispatch(MeasureSetsActions.getMeasureSets({ projectId }));
    }, [projectId, dispatch]);

    const createMeasureSet = (name: string) => {
        dispatch(MeasureSetsActions.createMeasureSet({ projectId, name }));
    };

    const renameMeasureSet = (measureSet: MeasureSet, name: string) => {
        dispatch(MeasureSetsActions.updateMeasureSet({ id: measureSet.id, projectId, name }));
    };

    const reorderMeasureSets = (measureSetIds: number[]) => {
        dispatch(MeasureSetsActions.reorderMeasureSets({ projectId, measureSetIds }));
    };

    /** Swaps a measure set with its neighbour. Does nothing at the ends of the list. */
    const moveMeasureSet = (measureSet: MeasureSet, direction: MeasureSetMoveDirection) => {
        const index = items.findIndex((item) => item.id === measureSet.id);
        const targetIndex = direction === "up" ? index - 1 : index + 1;
        if (index === -1 || targetIndex < 0 || targetIndex >= items.length) {
            return;
        }

        const measureSetIds = items.map((item) => item.id);
        [measureSetIds[index], measureSetIds[targetIndex]] = [measureSetIds[targetIndex]!, measureSetIds[index]!];
        reorderMeasureSets(measureSetIds);
    };

    const deleteMeasureSet = (measureSet: MeasureSet) => {
        dispatch(MeasureSetsActions.deleteMeasureSet({ ...measureSet, projectId }));
    };

    return {
        items,
        defaultMeasureSet,
        isPending,
        loadMeasureSets,
        createMeasureSet,
        renameMeasureSet,
        reorderMeasureSets,
        moveMeasureSet,
        deleteMeasureSet,
    };
};
