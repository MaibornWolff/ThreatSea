import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MeasureSetsAPI } from "#api/measure-sets.api.ts";
import { MeasuresAPI } from "#api/measures.api.ts";
import { createStore } from "#application/store.ts";
import { createMeasure, createMeasureSet } from "#test-utils/builders.ts";
import { useMeasures } from "./use-measures.hook";

// Spy on the real modules instead of vi.mock: under isolate:false a module
// mock cannot reach closures cached by earlier test files (see AGENTS.md).
const makeWrapper = (store: ReturnType<typeof createStore>) =>
    function Wrapper({ children }: { children: ReactNode }) {
        return <Provider store={store}>{children}</Provider>;
    };

const renderUseMeasures = () =>
    renderHook(() => useMeasures({ projectId: 1 }), { wrapper: makeWrapper(createStore()) });

describe("useMeasures", () => {
    beforeEach(() => {
        vi.spyOn(MeasureSetsAPI, "getMeasureSets").mockResolvedValue([
            createMeasureSet({ id: 1, name: "Quarter 1", position: 0 }),
            createMeasureSet({ id: 2, name: "Quarter 2", position: 1 }),
        ]);
        vi.spyOn(MeasuresAPI, "getMeasures").mockResolvedValue([
            createMeasure({ id: 1, name: "Late", measureSetId: 2 }),
            createMeasure({ id: 2, name: "Early", measureSetId: 1 }),
            createMeasure({ id: 3, name: "Also early", measureSetId: 1 }),
        ]);
    });

    it("loads the measure sets together with the measures, so that the measures can name their set", async () => {
        const { result } = renderUseMeasures();

        act(() => {
            result.current.loadMeasures();
        });

        await waitFor(() =>
            expect(result.current.items.map((measure) => measure.measureSetName)).toEqual([
                "Quarter 1",
                "Quarter 1",
                "Quarter 2",
            ])
        );
        expect(MeasureSetsAPI.getMeasureSets).toHaveBeenCalledWith({ projectId: 1 });
        expect(MeasuresAPI.getMeasures).toHaveBeenCalledWith({ projectId: 1 });
    });

    it("counts the loaded measures per measure set", async () => {
        const { result } = renderUseMeasures();

        act(() => {
            result.current.loadMeasures();
        });

        await waitFor(() => expect(result.current.items).toHaveLength(3));
        expect(result.current.measureCountByMeasureSetId).toEqual(
            new Map([
                [1, 2],
                [2, 1],
            ])
        );
    });
});
