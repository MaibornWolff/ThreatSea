import { measuresSelectors } from "./measures.selectors";
import { measureSetsAdapter } from "#application/adapters/measure-sets.adapter.ts";
import { measuresAdapter } from "#application/adapters/measures.adapter.ts";
import type { RootState } from "#application/store.types.ts";
import type { Measure } from "#api/types/measure.types.ts";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { createMeasure, createMeasureSet } from "#test-utils/builders.ts";

const withState = (measures: Measure[], measureSets: MeasureSet[]) =>
    ({
        measures: measuresAdapter.upsertMany(measuresAdapter.getInitialState({ isPending: false }), measures),
        measureSets: measureSetsAdapter.upsertMany(
            measureSetsAdapter.getInitialState({ isPending: false }),
            measureSets
        ),
    }) as RootState;

describe("measuresSelectors.selectCountsByMeasureSetId", () => {
    it("counts the measures of the project per measure set", () => {
        const state = withState(
            [
                createMeasure({ id: 1, measureSetId: 1 }),
                createMeasure({ id: 2, measureSetId: 1 }),
                createMeasure({ id: 3, measureSetId: 2 }),
            ],
            [createMeasureSet({ id: 1 }), createMeasureSet({ id: 2 })]
        );

        expect(measuresSelectors.selectCountsByMeasureSetId(state, 1)).toEqual(
            new Map([
                [1, 2],
                [2, 1],
            ])
        );
    });

    it("ignores the measures of other projects", () => {
        const state = withState(
            [
                createMeasure({ id: 1, projectId: 1, measureSetId: 1 }),
                createMeasure({ id: 2, projectId: 2, measureSetId: 1 }),
            ],
            [createMeasureSet({ id: 1 })]
        );

        expect(measuresSelectors.selectCountsByMeasureSetId(state, 1).get(1)).toBe(1);
    });

    it("has no entry for a measure set without measures", () => {
        const state = withState(
            [createMeasure({ id: 1, measureSetId: 1 })],
            [createMeasureSet({ id: 1 }), createMeasureSet({ id: 2 })]
        );

        expect(measuresSelectors.selectCountsByMeasureSetId(state, 1).has(2)).toBe(false);
    });
});

describe("measuresSelectors.selectWithSetByProjectId", () => {
    it("adds the name and the position of the measure set to each measure", () => {
        const state = withState(
            [createMeasure({ id: 1, measureSetId: 2 })],
            [createMeasureSet({ id: 2, name: "Quarter 1", position: 3 })]
        );

        expect(measuresSelectors.selectWithSetByProjectId(state, 1)).toEqual([
            expect.objectContaining({ id: 1, measureSetId: 2, measureSetName: "Quarter 1", measureSetPosition: 3 }),
        ]);
    });

    it("only returns the measures of the project", () => {
        const state = withState(
            [createMeasure({ id: 1, projectId: 1 }), createMeasure({ id: 2, projectId: 2 })],
            [createMeasureSet({ id: 1 })]
        );

        expect(measuresSelectors.selectWithSetByProjectId(state, 1).map((measure) => measure.id)).toEqual([1]);
    });

    it("orders the measures by the position of their set, not by the name of the set", () => {
        const state = withState(
            [
                createMeasure({ id: 1, name: "In Alpha", measureSetId: 1 }),
                createMeasure({ id: 2, name: "In Zeta", measureSetId: 2 }),
            ],
            [
                createMeasureSet({ id: 1, name: "Alpha", position: 1 }),
                createMeasureSet({ id: 2, name: "Zeta", position: 0 }),
            ]
        );

        expect(measuresSelectors.selectWithSetByProjectId(state, 1).map((measure) => measure.name)).toEqual([
            "In Zeta",
            "In Alpha",
        ]);
    });

    it("orders the measures of one set by name", () => {
        const state = withState(
            [
                createMeasure({ id: 1, name: "Charlie", measureSetId: 1 }),
                createMeasure({ id: 2, name: "alpha", measureSetId: 1 }),
                createMeasure({ id: 3, name: "Bravo", measureSetId: 1 }),
            ],
            [createMeasureSet({ id: 1 })]
        );

        expect(measuresSelectors.selectWithSetByProjectId(state, 1).map((measure) => measure.name)).toEqual([
            "alpha",
            "Bravo",
            "Charlie",
        ]);
    });

    it("gives a measure whose set is not loaded an empty set name and sorts it last", () => {
        const state = withState(
            [
                createMeasure({ id: 1, name: "Orphan", measureSetId: 99 }),
                createMeasure({ id: 2, name: "Known", measureSetId: 1 }),
            ],
            [createMeasureSet({ id: 1, name: "Quarter 1", position: 5 })]
        );

        const [first, second] = measuresSelectors.selectWithSetByProjectId(state, 1);

        expect(first).toMatchObject({ name: "Known", measureSetName: "Quarter 1" });
        expect(second).toMatchObject({ name: "Orphan", measureSetName: "" });
    });

    it("follows a reordering of the sets", () => {
        const measures = [
            createMeasure({ id: 1, name: "In A", measureSetId: 1 }),
            createMeasure({ id: 2, name: "In B", measureSetId: 2 }),
        ];

        const before = withState(measures, [
            createMeasureSet({ id: 1, name: "A", position: 0 }),
            createMeasureSet({ id: 2, name: "B", position: 1 }),
        ]);
        const after = withState(measures, [
            createMeasureSet({ id: 1, name: "A", position: 1 }),
            createMeasureSet({ id: 2, name: "B", position: 0 }),
        ]);

        expect(measuresSelectors.selectWithSetByProjectId(before, 1).map((measure) => measure.name)).toEqual([
            "In A",
            "In B",
        ]);
        expect(measuresSelectors.selectWithSetByProjectId(after, 1).map((measure) => measure.name)).toEqual([
            "In B",
            "In A",
        ]);
    });
});
