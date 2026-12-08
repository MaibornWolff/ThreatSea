import { createReducer } from "@reduxjs/toolkit";
import { MeasuresActions } from "#application/actions/measures.actions.ts";
import { measuresAdapter } from "#application/adapters/measures.adapter.ts";

type MeasuresAdapterState = ReturnType<typeof measuresAdapter.getInitialState>;

type MeasuresState = MeasuresAdapterState & {
    isPending: boolean;
};

const defaultState: MeasuresState = {
    ...measuresAdapter.getInitialState(),
    isPending: false,
};

const measuresReducer = createReducer(defaultState, (builder) => {
    builder.addCase(MeasuresActions.getMeasures.pending, (state) => {
        state.isPending = true;
    });

    builder.addCase(MeasuresActions.getMeasures.fulfilled, (state, action) => {
        measuresAdapter.setAll(state, action);
        state.isPending = false;
    });

    builder.addCase(MeasuresActions.getMeasures.rejected, (state) => {
        state.isPending = false;
    });

    builder.addCase(MeasuresActions.setMeasure, (state, action) => {
        measuresAdapter.upsertOne(state, action.payload);
        state.isPending = false;
    });

    builder.addCase(MeasuresActions.removeMeasure, (state, action) => {
        measuresAdapter.removeOne(state, action.payload.id);
        state.isPending = false;
    });

    builder.addCase(MeasuresActions.reassignMeasureSet, (state, action) => {
        const { fromMeasureSetId, toMeasureSetId } = action.payload;
        const affected = Object.values(state.entities).filter((measure) => measure.measureSetId === fromMeasureSetId);
        measuresAdapter.updateMany(
            state,
            affected.map((measure) => ({ id: measure.id, changes: { measureSetId: toMeasureSetId } }))
        );
    });
});

export default measuresReducer;
