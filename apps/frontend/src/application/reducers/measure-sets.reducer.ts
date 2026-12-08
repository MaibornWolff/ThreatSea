import { createReducer } from "@reduxjs/toolkit";
import { MeasureSetsActions } from "#application/actions/measure-sets.actions.ts";
import { measureSetsAdapter } from "#application/adapters/measure-sets.adapter.ts";

type MeasureSetsAdapterState = ReturnType<typeof measureSetsAdapter.getInitialState>;

type MeasureSetsState = MeasureSetsAdapterState & {
    isPending: boolean;
};

const defaultState: MeasureSetsState = {
    ...measureSetsAdapter.getInitialState(),
    isPending: false,
};

const measureSetsReducer = createReducer(defaultState, (builder) => {
    builder.addCase(MeasureSetsActions.getMeasureSets.pending, (state) => {
        state.isPending = true;
    });

    builder.addCase(MeasureSetsActions.getMeasureSets.fulfilled, (state, action) => {
        measureSetsAdapter.setAll(state, action);
        state.isPending = false;
    });

    builder.addCase(MeasureSetsActions.getMeasureSets.rejected, (state) => {
        state.isPending = false;
    });

    builder.addCase(MeasureSetsActions.setMeasureSet, (state, action) => {
        measureSetsAdapter.upsertOne(state, action.payload);
        state.isPending = false;
    });

    builder.addCase(MeasureSetsActions.reorderMeasureSets.fulfilled, (state, action) => {
        measureSetsAdapter.upsertMany(state, action.payload);
    });

    builder.addCase(MeasureSetsActions.removeMeasureSet, (state, action) => {
        measureSetsAdapter.removeOne(state, action.payload.id);

        // The backend renumbers the remaining sets of the project to 0..n-1 after a delete.
        // Mirror that, so the store matches the server without a refetch.
        const remaining = measureSetsAdapter
            .getSelectors()
            .selectAll(state)
            .filter((measureSet) => measureSet.projectId === action.payload.projectId);
        measureSetsAdapter.updateMany(
            state,
            remaining.map((measureSet, index) => ({ id: measureSet.id, changes: { position: index } }))
        );
        state.isPending = false;
    });
});

export default measureSetsReducer;
