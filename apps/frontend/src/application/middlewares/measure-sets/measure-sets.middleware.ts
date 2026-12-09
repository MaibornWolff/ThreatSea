import { isFulfilled, isRejected } from "@reduxjs/toolkit";
import type { AppMiddleware } from "#application/middlewares/types.ts";
import { AlertActions } from "#application/actions/alert.actions.ts";
import { MeasureSetsActions } from "#application/actions/measure-sets.actions.ts";
import { MeasuresActions } from "#application/actions/measures.actions.ts";
import { measureSetsSelectors } from "#application/selectors/measure-sets.selectors.ts";

const asyncThunks = [
    MeasureSetsActions.createMeasureSet,
    MeasureSetsActions.updateMeasureSet,
    MeasureSetsActions.reorderMeasureSets,
    MeasureSetsActions.deleteMeasureSet,
] as const;

const isFullfiledAction = isFulfilled(...asyncThunks);

const isRejectedAction = isRejected(...asyncThunks);

const handleSuccessfulRequest: AppMiddleware =
    ({ dispatch, getState }) =>
    (next) =>
    (action) => {
        next(action);
        if (!isFullfiledAction(action)) {
            return;
        }

        // The reducer already stores the new order. Reordering needs no alert.
        if (MeasureSetsActions.reorderMeasureSets.fulfilled.match(action)) {
            return;
        }

        if (MeasureSetsActions.deleteMeasureSet.fulfilled.match(action)) {
            const { payload: measureSet } = action;
            // The backend moved the measures of the deleted set into the default set.
            const defaultMeasureSet = measureSetsSelectors.selectDefaultByProjectId(getState(), measureSet.projectId);
            if (defaultMeasureSet !== undefined) {
                dispatch(
                    MeasuresActions.reassignMeasureSet({
                        fromMeasureSetId: measureSet.id,
                        toMeasureSetId: defaultMeasureSet.id,
                    })
                );
            }
            dispatch(MeasureSetsActions.removeMeasureSet(measureSet));
            dispatch(
                AlertActions.openSuccessAlert({
                    text: `Measure set '${measureSet.name}' was deleted successfully`,
                })
            );
        } else {
            const { payload: measureSet } = action;
            dispatch(MeasureSetsActions.setMeasureSet(measureSet));
            dispatch(
                AlertActions.openSuccessAlert({
                    text: `Measure set '${measureSet.name}' was saved successfully`,
                })
            );
        }
    };

const handleFailedRequest: AppMiddleware =
    ({ dispatch }) =>
    (next) =>
    (action) => {
        next(action);
        if (!isRejectedAction(action)) {
            return;
        }

        if (MeasureSetsActions.reorderMeasureSets.rejected.match(action)) {
            dispatch(AlertActions.openErrorAlert({ text: "Failed to reorder the measure sets" }));
        } else if (MeasureSetsActions.deleteMeasureSet.rejected.match(action)) {
            dispatch(
                AlertActions.openErrorAlert({
                    text: `Failed to delete Measure set '${action.meta.arg.name}'`,
                })
            );
        } else {
            dispatch(
                AlertActions.openErrorAlert({
                    text: `Failed to save Measure set '${action.meta.arg.name}'`,
                })
            );
        }
    };

const measureSetsMiddlewares: AppMiddleware[] = [handleSuccessfulRequest, handleFailedRequest];

export default measureSetsMiddlewares;
