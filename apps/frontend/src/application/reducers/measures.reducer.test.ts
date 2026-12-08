import measuresReducer from "./measures.reducer";
import { MeasuresActions } from "#application/actions/measures.actions.ts";
import type { Measure } from "#api/types/measure.types.ts";
import { createMeasure } from "#test-utils/builders.ts";

const getInitialState = () => measuresReducer(undefined, { type: "@@INIT" });

const withMeasures = (...measures: Measure[]) =>
    measuresReducer(getInitialState(), MeasuresActions.getMeasures.fulfilled(measures, "req", { projectId: 1 }));

describe("measuresReducer – reassignMeasureSet", () => {
    it("moves every measure of the source set into the target set", () => {
        const state = withMeasures(
            createMeasure({ id: 1, measureSetId: 2 }),
            createMeasure({ id: 2, measureSetId: 2 }),
            createMeasure({ id: 3, measureSetId: 3 })
        );

        const next = measuresReducer(
            state,
            MeasuresActions.reassignMeasureSet({ fromMeasureSetId: 2, toMeasureSetId: 1 })
        );

        expect(next.entities[1]?.measureSetId).toBe(1);
        expect(next.entities[2]?.measureSetId).toBe(1);
    });

    it("leaves measures of other sets alone", () => {
        const state = withMeasures(
            createMeasure({ id: 1, measureSetId: 2 }),
            createMeasure({ id: 3, measureSetId: 3 })
        );

        const next = measuresReducer(
            state,
            MeasuresActions.reassignMeasureSet({ fromMeasureSetId: 2, toMeasureSetId: 1 })
        );

        expect(next.entities[3]?.measureSetId).toBe(3);
    });

    it("keeps all other fields of a moved measure", () => {
        const state = withMeasures(createMeasure({ id: 1, name: "Rotate keys", measureSetId: 2 }));

        const next = measuresReducer(
            state,
            MeasuresActions.reassignMeasureSet({ fromMeasureSetId: 2, toMeasureSetId: 1 })
        );

        expect(next.entities[1]).toMatchObject({ id: 1, name: "Rotate keys", measureSetId: 1 });
    });

    it("does nothing when no measure belongs to the source set", () => {
        const state = withMeasures(createMeasure({ id: 1, measureSetId: 3 }));

        const next = measuresReducer(
            state,
            MeasuresActions.reassignMeasureSet({ fromMeasureSetId: 2, toMeasureSetId: 1 })
        );

        expect(next.entities).toEqual(state.entities);
    });
});
