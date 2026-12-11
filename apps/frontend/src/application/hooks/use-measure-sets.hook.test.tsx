import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MeasureSetsAPI } from "#api/measure-sets.api.ts";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { MeasureSetsActions } from "#application/actions/measure-sets.actions.ts";
import { createStore } from "#application/store.ts";
import { createMeasureSet } from "#test-utils/builders.ts";
import { useMeasureSets } from "./use-measure-sets.hook";

// Spy on the real module instead of vi.mock: under isolate:false a module
// mock cannot reach closures cached by earlier test files (see AGENTS.md).
// restoreMocks removes spies after every test, so install them in beforeEach.
const spyOnApi = () => ({
    getMeasureSets: vi.spyOn(MeasureSetsAPI, "getMeasureSets"),
    createMeasureSet: vi.spyOn(MeasureSetsAPI, "createMeasureSet"),
    updateMeasureSet: vi.spyOn(MeasureSetsAPI, "updateMeasureSet"),
    reorderMeasureSets: vi.spyOn(MeasureSetsAPI, "reorderMeasureSets"),
    deleteMeasureSet: vi.spyOn(MeasureSetsAPI, "deleteMeasureSet"),
});
let api: ReturnType<typeof spyOnApi>;
beforeEach(() => {
    api = spyOnApi();
    api.getMeasureSets.mockResolvedValue([]);
    api.deleteMeasureSet.mockResolvedValue(undefined);
});

const makeWrapper = (store: ReturnType<typeof createStore>) =>
    function Wrapper({ children }: { children: ReactNode }) {
        return <Provider store={store}>{children}</Provider>;
    };

/** Default set first, then two more sets, all of project 1 (the order the server would return). */
const threeSets = (): MeasureSet[] => [
    createMeasureSet({ id: 1, name: "Default", position: 0, isDefault: true }),
    createMeasureSet({ id: 2, name: "Quarter 1", position: 1 }),
    createMeasureSet({ id: 3, name: "Quarter 2", position: 2 }),
];

/** A store that already holds the given sets, as after a successful load. */
const storeWith = (measureSets: MeasureSet[]) => {
    const store = createStore();
    store.dispatch(MeasureSetsActions.getMeasureSets.fulfilled(measureSets, "req", { projectId: 1 }));
    return store;
};

const names = (measureSets: MeasureSet[]) => measureSets.map((measureSet) => measureSet.name);

const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((promiseResolve) => {
        resolve = promiseResolve;
    });
    return { promise, resolve };
};

describe("useMeasureSets", () => {
    describe("loading", () => {
        it("loads the measure sets of the project in display order", async () => {
            api.getMeasureSets.mockResolvedValue([
                createMeasureSet({ id: 3, name: "Last", position: 2 }),
                createMeasureSet({ id: 1, name: "First", position: 0, isDefault: true }),
                createMeasureSet({ id: 2, name: "Middle", position: 1 }),
            ]);
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(createStore()),
            });

            act(() => {
                result.current.loadMeasureSets();
            });

            await waitFor(() => expect(names(result.current.items)).toEqual(["First", "Middle", "Last"]));
            expect(api.getMeasureSets).toHaveBeenCalledWith({ projectId: 1 });
            expect(result.current.isPending).toBe(false);
        });

        it("is pending while the request is running", async () => {
            const request = deferred<MeasureSet[]>();
            api.getMeasureSets.mockReturnValue(request.promise);
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(createStore()),
            });

            act(() => {
                result.current.loadMeasureSets();
            });
            expect(result.current.isPending).toBe(true);

            await act(async () => {
                request.resolve(threeSets());
                await request.promise;
            });
            expect(result.current.isPending).toBe(false);
        });

        it("sends a single request for loads started together", async () => {
            const wrapper = makeWrapper(createStore());
            api.getMeasureSets.mockResolvedValue(threeSets());
            const first = renderHook(() => useMeasureSets({ projectId: 1 }), { wrapper });
            const second = renderHook(() => useMeasureSets({ projectId: 1 }), { wrapper });

            act(() => {
                first.result.current.loadMeasureSets();
                second.result.current.loadMeasureSets();
            });

            await waitFor(() => expect(first.result.current.items).toHaveLength(3));
            expect(api.getMeasureSets).toHaveBeenCalledTimes(1);
            expect(second.result.current.items).toHaveLength(3);
        });

        it("keeps the sets that were on screen when a refresh fails", async () => {
            const store = storeWith(threeSets());
            api.getMeasureSets.mockRejectedValue(new Error("boom"));
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), { wrapper: makeWrapper(store) });

            act(() => {
                result.current.loadMeasureSets();
            });

            await waitFor(() => expect(api.getMeasureSets).toHaveBeenCalled());
            await waitFor(() => expect(result.current.isPending).toBe(false));
            expect(names(result.current.items)).toEqual(["Default", "Quarter 1", "Quarter 2"]);
        });
    });

    describe("items and default measure set", () => {
        it("only lists the measure sets of the given project", () => {
            const store = storeWith([
                ...threeSets(),
                createMeasureSet({ id: 10, name: "Other project", projectId: 2, position: 0, isDefault: true }),
            ]);
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), { wrapper: makeWrapper(store) });

            expect(names(result.current.items)).toEqual(["Default", "Quarter 1", "Quarter 2"]);
        });

        it("exposes the default set of the project, even when it is not the first one", () => {
            const store = storeWith([
                createMeasureSet({ id: 1, name: "Quarter 1", position: 0 }),
                createMeasureSet({ id: 2, name: "Default", position: 1, isDefault: true }),
                createMeasureSet({ id: 10, name: "Other default", projectId: 2, position: 0, isDefault: true }),
            ]);
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), { wrapper: makeWrapper(store) });

            expect(result.current.defaultMeasureSet?.name).toBe("Default");
        });

        it("has no default set before anything was loaded", () => {
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(createStore()),
            });

            expect(result.current.items).toEqual([]);
            expect(result.current.defaultMeasureSet).toBeUndefined();
        });
    });

    describe("createMeasureSet", () => {
        it("sends the name and description for the project and adds the created set at the end", async () => {
            api.createMeasureSet.mockResolvedValue(
                createMeasureSet({ id: 4, name: "Quarter 3", description: "Roll-out", position: 3 })
            );
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(threeSets())),
            });

            act(() => {
                result.current.createMeasureSet({ name: "Quarter 3", description: "Roll-out" });
            });

            await waitFor(() =>
                expect(names(result.current.items)).toEqual(["Default", "Quarter 1", "Quarter 2", "Quarter 3"])
            );
            expect(api.createMeasureSet).toHaveBeenCalledWith({
                projectId: 1,
                name: "Quarter 3",
                description: "Roll-out",
            });
            expect(result.current.items[3]?.description).toBe("Roll-out");
        });

        it("leaves the sets untouched when the request fails", async () => {
            api.createMeasureSet.mockRejectedValue(new Error("duplicate"));
            const store = storeWith(threeSets());
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), { wrapper: makeWrapper(store) });

            act(() => {
                result.current.createMeasureSet({ name: "Quarter 1", description: "" });
            });

            await waitFor(() => expect(store.getState().alert.type).toBe("error"));
            expect(names(result.current.items)).toEqual(["Default", "Quarter 1", "Quarter 2"]);
        });
    });

    describe("updateMeasureSet", () => {
        it("sends the new name and description for the given set and shows them", async () => {
            const sets = threeSets();
            api.updateMeasureSet.mockResolvedValue({ ...sets[1]!, name: "Q1 2026", description: "First quarter" });
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.updateMeasureSet(sets[1]!, { name: "Q1 2026", description: "First quarter" });
            });

            await waitFor(() => expect(names(result.current.items)).toEqual(["Default", "Q1 2026", "Quarter 2"]));
            expect(api.updateMeasureSet).toHaveBeenCalledWith({
                id: 2,
                projectId: 1,
                name: "Q1 2026",
                description: "First quarter",
            });
            expect(result.current.items[1]?.description).toBe("First quarter");
        });

        it("can update the default set", async () => {
            const sets = threeSets();
            api.updateMeasureSet.mockResolvedValue({ ...sets[0]!, name: "Backlog" });
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.updateMeasureSet(sets[0]!, { name: "Backlog", description: "" });
            });

            await waitFor(() => expect(result.current.defaultMeasureSet?.name).toBe("Backlog"));
        });
    });

    describe("reorderMeasureSets", () => {
        it("sends the new order of the ids and applies the positions returned by the server", async () => {
            const sets = threeSets();
            api.reorderMeasureSets.mockResolvedValue([
                { ...sets[2]!, position: 0 },
                { ...sets[0]!, position: 1 },
                { ...sets[1]!, position: 2 },
            ]);
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.reorderMeasureSets([3, 1, 2]);
            });

            await waitFor(() => expect(names(result.current.items)).toEqual(["Quarter 2", "Default", "Quarter 1"]));
            expect(api.reorderMeasureSets).toHaveBeenCalledWith({ projectId: 1, measureSetIds: [3, 1, 2] });
        });
    });

    describe("moveMeasureSet", () => {
        const reorderedResponse = (ids: number[]) => {
            const byId = new Map(threeSets().map((measureSet) => [measureSet.id, measureSet]));
            return ids.map((id, position) => ({ ...byId.get(id)!, position }));
        };

        it("swaps a set with its predecessor when moving it up", async () => {
            const sets = threeSets();
            api.reorderMeasureSets.mockResolvedValue(reorderedResponse([2, 1, 3]));
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.moveMeasureSet(sets[1]!, "up");
            });

            expect(api.reorderMeasureSets).toHaveBeenCalledWith({ projectId: 1, measureSetIds: [2, 1, 3] });
            await waitFor(() => expect(names(result.current.items)).toEqual(["Quarter 1", "Default", "Quarter 2"]));
        });

        it("swaps a set with its successor when moving it down", async () => {
            const sets = threeSets();
            api.reorderMeasureSets.mockResolvedValue(reorderedResponse([1, 3, 2]));
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.moveMeasureSet(sets[1]!, "down");
            });

            expect(api.reorderMeasureSets).toHaveBeenCalledWith({ projectId: 1, measureSetIds: [1, 3, 2] });
            await waitFor(() => expect(names(result.current.items)).toEqual(["Default", "Quarter 2", "Quarter 1"]));
        });

        it("does nothing when moving the first set up", () => {
            const sets = threeSets();
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.moveMeasureSet(sets[0]!, "up");
            });

            expect(api.reorderMeasureSets).not.toHaveBeenCalled();
        });

        it("does nothing when moving the last set down", () => {
            const sets = threeSets();
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.moveMeasureSet(sets[2]!, "down");
            });

            expect(api.reorderMeasureSets).not.toHaveBeenCalled();
        });

        it("does nothing for a set that is not part of the project", () => {
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(threeSets())),
            });

            act(() => {
                result.current.moveMeasureSet(createMeasureSet({ id: 99, projectId: 2 }), "up");
            });

            expect(api.reorderMeasureSets).not.toHaveBeenCalled();
        });
    });

    describe("deleteMeasureSet", () => {
        it("deletes the set for the project and renumbers the remaining sets", async () => {
            const sets = threeSets();
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), {
                wrapper: makeWrapper(storeWith(sets)),
            });

            act(() => {
                result.current.deleteMeasureSet(sets[1]!);
            });

            await waitFor(() => expect(names(result.current.items)).toEqual(["Default", "Quarter 2"]));
            expect(api.deleteMeasureSet).toHaveBeenCalledWith(expect.objectContaining({ id: 2, projectId: 1 }));
            expect(result.current.items.map((measureSet) => measureSet.position)).toEqual([0, 1]);
        });

        it("keeps the set when the request fails", async () => {
            api.deleteMeasureSet.mockRejectedValue(new Error("nope"));
            const sets = threeSets();
            const store = storeWith(sets);
            const { result } = renderHook(() => useMeasureSets({ projectId: 1 }), { wrapper: makeWrapper(store) });

            act(() => {
                result.current.deleteMeasureSet(sets[1]!);
            });

            await waitFor(() => expect(store.getState().alert.type).toBe("error"));
            expect(names(result.current.items)).toEqual(["Default", "Quarter 1", "Quarter 2"]);
        });
    });
});
