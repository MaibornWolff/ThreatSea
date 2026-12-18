import systemReducer from "./system.reducer";
import { SystemActions } from "#application/actions/system.actions.ts";
import {
    createAnnotation,
    createConnection,
    createConnectionPoint,
    createPointOfAttack,
    createSystemComponent,
} from "#test-utils/builders.ts";

const getInitialState = () => systemReducer(undefined, { type: "@@INIT" });

describe("systemReducer", () => {
    describe("initial state", () => {
        it("has loadedProjectId set to null", () => {
            expect(getInitialState().loadedProjectId).toBeNull();
        });

        it("has empty annotations entity state", () => {
            expect(getInitialState().annotations.ids).toEqual([]);
            expect(getInitialState().annotations.entities).toEqual({});
        });
    });

    describe("hasImage", () => {
        const loadWith = (image: string | null) => {
            const pending = systemReducer(getInitialState(), SystemActions.getSystem.pending("req", { projectId: 1 }));
            return systemReducer(
                pending,
                SystemActions.getSystem.fulfilled({ id: 1, projectId: 1, data: null, image }, "req", { projectId: 1 })
            );
        };

        it("is false after loading a system without an image", () => {
            expect(loadWith(null).hasImage).toBe(false);
        });

        it("is true after loading a system with an image", () => {
            expect(loadWith("data:image/png;base64,abc").hasImage).toBe(true);
        });

        it("becomes true once a save stores an image", () => {
            const next = systemReducer(
                { ...loadWith(null), loadedProjectId: 1 },
                SystemActions.updateSystem.fulfilled(
                    { id: 1, projectId: 1, data: null, image: "data:image/png;base64,abc" },
                    "req2",
                    { projectId: 1, data: null, image: "data:image/png;base64,abc" }
                )
            );
            expect(next.hasImage).toBe(true);
        });
    });

    describe("setLoadedProjectId", () => {
        it("stores a numeric project id", () => {
            const next = systemReducer(getInitialState(), SystemActions.setLoadedProjectId(7));
            expect(next.loadedProjectId).toBe(7);
        });

        it("clears the value when dispatched with null", () => {
            const seeded = systemReducer(getInitialState(), SystemActions.setLoadedProjectId(7));
            const next = systemReducer(seeded, SystemActions.setLoadedProjectId(null));
            expect(next.loadedProjectId).toBeNull();
        });
    });

    describe("createAnnotation", () => {
        it("adds an annotation to the entity state", () => {
            const annotation = createAnnotation({ type: "rect" });
            const next = systemReducer(getInitialState(), SystemActions.createAnnotation(annotation));

            expect(next.annotations.ids).toEqual(["ann-1"]);
            expect(next.annotations.entities["ann-1"]).toEqual(annotation);
        });

        it("marks the system as changed and blocks auto-save", () => {
            const next = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect" }))
            );

            expect(next.hasChanged).toBe(true);
            expect(next.blockAutoSave).toBe(true);
        });

        it("preserves existing annotations when adding a new one", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect", id: "ann-1" }))
            );
            const next = systemReducer(
                seeded,
                SystemActions.createAnnotation(createAnnotation({ type: "rect", id: "ann-2" }))
            );

            expect(next.annotations.ids).toEqual(["ann-1", "ann-2"]);
        });
    });

    describe("setAnnotation", () => {
        it("updates an existing annotation with the provided changes", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect", stroke: "#000000" }))
            );
            const next = systemReducer(
                seeded,
                SystemActions.setAnnotation({ id: "ann-1", changes: { type: "rect", stroke: "#ff0000" } })
            );

            expect(next.annotations.entities["ann-1"]?.stroke).toBe("#ff0000");
            expect(next.annotations.entities["ann-1"]?.x).toBe(0);
        });

        it("marks the system as changed and blocks auto-save", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect" }))
            );
            const fresh = { ...seeded, hasChanged: false, blockAutoSave: false };
            const next = systemReducer(
                fresh,
                SystemActions.setAnnotation({ id: "ann-1", changes: { type: "rect", x: 99 } })
            );

            expect(next.hasChanged).toBe(true);
            expect(next.blockAutoSave).toBe(true);
        });

        it("is a no-op for an unknown id", () => {
            const next = systemReducer(
                getInitialState(),
                SystemActions.setAnnotation({ id: "missing", changes: { type: "rect", stroke: "#fff" } })
            );

            expect(next.annotations.ids).toEqual([]);
        });
    });

    describe("removeAnnotation", () => {
        it("removes the annotation by id", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect" }))
            );
            const next = systemReducer(seeded, SystemActions.removeAnnotation({ id: "ann-1" }));

            expect(next.annotations.ids).toEqual([]);
            expect(next.annotations.entities["ann-1"]).toBeUndefined();
        });

        it("marks the system as changed and blocks auto-save", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect" }))
            );
            const fresh = { ...seeded, hasChanged: false, blockAutoSave: false };
            const next = systemReducer(fresh, SystemActions.removeAnnotation({ id: "ann-1" }));

            expect(next.hasChanged).toBe(true);
            expect(next.blockAutoSave).toBe(true);
        });

        it("leaves other annotations intact", () => {
            let state = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect", id: "ann-1" }))
            );
            state = systemReducer(
                state,
                SystemActions.createAnnotation(createAnnotation({ type: "rect", id: "ann-2" }))
            );

            const next = systemReducer(state, SystemActions.removeAnnotation({ id: "ann-1" }));

            expect(next.annotations.ids).toEqual(["ann-2"]);
        });
    });

    describe("loadSystem", () => {
        const emptyPayload = {
            components: [],
            connections: [],
            pointsOfAttack: [],
            connectionPoints: [],
            annotations: [],
        };

        it("replaces components sharing an id with another project's instead of merging", () => {
            const first = systemReducer(
                getInitialState(),
                SystemActions.loadSystem({
                    ...emptyPayload,
                    projectId: 1,
                    components: [createSystemComponent({ id: "abc", projectId: 1, description: "A" })],
                })
            );
            const { description: _description, ...withoutDescription } = createSystemComponent({
                id: "abc",
                projectId: 2,
            });
            const second = systemReducer(
                first,
                SystemActions.loadSystem({ ...emptyPayload, projectId: 2, components: [withoutDescription] })
            );

            expect(second.components.entities["abc"]).toEqual(withoutDescription);
            expect(second.components.entities["abc"]?.description).toBeUndefined();
            expect(second.components.entities["abc"]?.projectId).toBe(2);

            const third = systemReducer(
                second,
                SystemActions.loadSystem({
                    ...emptyPayload,
                    projectId: 1,
                    components: [createSystemComponent({ id: "abc", projectId: 1, description: "A" })],
                })
            );
            expect(third.components.entities["abc"]?.description).toBe("A");
            expect(third.components.entities["abc"]?.projectId).toBe(1);
        });

        it("replaces connections, connection points, points of attack and annotations", () => {
            const first = systemReducer(
                getInitialState(),
                SystemActions.loadSystem({
                    projectId: 1,
                    components: [],
                    connections: [createConnection({ id: "c", projectId: 1, name: "A" })],
                    connectionPoints: [createConnectionPoint({ id: "cp", projectId: 1, componentName: "A" })],
                    pointsOfAttack: [createPointOfAttack({ id: "p", projectId: 1, componentName: "A" })],
                    annotations: [createAnnotation({ type: "rect", id: "a", projectId: 1, fill: "red" })],
                })
            );
            const second = systemReducer(
                first,
                SystemActions.loadSystem({
                    projectId: 2,
                    components: [],
                    connections: [createConnection({ id: "c", projectId: 2, name: "B" })],
                    connectionPoints: [createConnectionPoint({ id: "cp", projectId: 2, componentName: null })],
                    pointsOfAttack: [createPointOfAttack({ id: "p", projectId: 2, componentName: null })],
                    annotations: [createAnnotation({ type: "rect", id: "a", projectId: 2 })],
                })
            );

            expect(second.connections.entities["c"]).toMatchObject({ projectId: 2, name: "B" });
            expect(second.connectionPoints.entities["cp"]?.componentName).toBeNull();
            expect(second.pointsOfAttack.entities["p"]?.componentName).toBeNull();
            expect(second.annotations.entities["a"]?.projectId).toBe(2);
            expect(second.annotations.entities["a"]?.fill).not.toBe("red");
        });

        it("drops entities of the reloaded project that no longer exist", () => {
            const first = systemReducer(
                getInitialState(),
                SystemActions.loadSystem({
                    ...emptyPayload,
                    projectId: 1,
                    components: [createSystemComponent({ id: "gone", projectId: 1 })],
                })
            );
            const second = systemReducer(first, SystemActions.loadSystem({ ...emptyPayload, projectId: 1 }));

            expect(second.components.ids).toEqual([]);
        });

        it("does not mark the system as changed", () => {
            const next = systemReducer(
                getInitialState(),
                SystemActions.loadSystem({
                    ...emptyPayload,
                    projectId: 1,
                    components: [createSystemComponent()],
                })
            );
            expect(next.hasChanged).toBe(false);
        });
    });

    describe("setAnnotations", () => {
        it("hydrates the entity state with the provided annotations", () => {
            const annotations = [
                createAnnotation({ type: "rect", id: "ann-1" }),
                createAnnotation({ id: "ann-2", type: "circle", radius: 25 }),
            ];

            const next = systemReducer(getInitialState(), SystemActions.setAnnotations(annotations));

            expect(next.annotations.ids).toEqual(["ann-1", "ann-2"]);
            expect(next.annotations.entities["ann-2"]?.type).toBe("circle");
        });

        it("upserts: existing entries are updated and new ones are appended", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect", id: "ann-1", stroke: "#000" }))
            );

            const next = systemReducer(
                seeded,
                SystemActions.setAnnotations([
                    createAnnotation({ type: "rect", id: "ann-1", stroke: "#fff" }),
                    createAnnotation({ type: "rect", id: "ann-2" }),
                ])
            );

            expect(next.annotations.entities["ann-1"]?.stroke).toBe("#fff");
            expect(next.annotations.entities["ann-2"]).toBeDefined();
        });

        it("does not mark the system as changed (load-path setter, not a user edit)", () => {
            const fresh = { ...getInitialState(), hasChanged: false, blockAutoSave: false };
            const next = systemReducer(fresh, SystemActions.setAnnotations([createAnnotation({ type: "rect" })]));

            expect(next.hasChanged).toBe(false);
            expect(next.blockAutoSave).toBe(false);
        });

        it("accepts an empty array (used for legacy load fallback)", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect" }))
            );
            const next = systemReducer(seeded, SystemActions.setAnnotations([]));

            expect(next.annotations.ids).toEqual(["ann-1"]);
        });
    });

    describe("clearSystem", () => {
        it("resets annotations back to empty", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.createAnnotation(createAnnotation({ type: "rect" }))
            );
            const next = systemReducer(seeded, SystemActions.clearSystem());

            expect(next.annotations.ids).toEqual([]);
        });

        it("clears all per-project default colors", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.setDefaultAnnotationColor({ projectId: 1, color: "#123456" })
            );
            const next = systemReducer(seeded, SystemActions.clearSystem());

            expect(next.defaultAnnotationColorByProject).toEqual({});
        });
    });

    describe("setDefaultAnnotationColor", () => {
        it("stores the chosen color under the given projectId, keeping other projects untouched", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.setDefaultAnnotationColor({ projectId: 1, color: "#aaaaaa" })
            );
            const next = systemReducer(
                seeded,
                SystemActions.setDefaultAnnotationColor({ projectId: 2, color: "#bbbbbb" })
            );

            expect(next.defaultAnnotationColorByProject).toEqual({ 1: "#aaaaaa", 2: "#bbbbbb" });
        });

        it("marks the system as changed and unblocks auto-save so it kicks off shortly after", () => {
            const next = systemReducer(
                getInitialState(),
                SystemActions.setDefaultAnnotationColor({ projectId: 1, color: "#abcdef" })
            );

            expect(next.hasChanged).toBe(true);
            expect(next.blockAutoSave).toBe(true);
        });
    });

    describe("setDefaultAnnotationColorFromBackend", () => {
        it("stores the loaded color under the given projectId without flipping change/auto-save flags", () => {
            const fresh = { ...getInitialState(), hasChanged: false, blockAutoSave: false };
            const next = systemReducer(
                fresh,
                SystemActions.setDefaultAnnotationColorFromBackend({ projectId: 1, color: "#abcdef" })
            );

            expect(next.defaultAnnotationColorByProject).toEqual({ 1: "#abcdef" });
            expect(next.hasChanged).toBe(false);
            expect(next.blockAutoSave).toBe(false);
        });

        it("removes the entry when the loaded value is null (project has never been customized)", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.setDefaultAnnotationColor({ projectId: 1, color: "#abcdef" })
            );
            const next = systemReducer(
                seeded,
                SystemActions.setDefaultAnnotationColorFromBackend({ projectId: 1, color: null })
            );

            expect(next.defaultAnnotationColorByProject).toEqual({});
        });

        it("never touches other projects' entries", () => {
            const seeded = systemReducer(
                getInitialState(),
                SystemActions.setDefaultAnnotationColor({ projectId: 1, color: "#aaaaaa" })
            );
            const next = systemReducer(
                seeded,
                SystemActions.setDefaultAnnotationColorFromBackend({ projectId: 2, color: "#bbbbbb" })
            );

            expect(next.defaultAnnotationColorByProject).toEqual({ 1: "#aaaaaa", 2: "#bbbbbb" });
        });
    });

    describe("updateSystem.fulfilled", () => {
        const seedComponents = (...components: ReturnType<typeof createSystemComponent>[]) =>
            systemReducer(getInitialState(), SystemActions.setComponents(components));

        const fulfilled = (components: ReturnType<typeof createSystemComponent>[]) =>
            SystemActions.updateSystem.fulfilled(
                {
                    id: 1,
                    projectId: 1,
                    image: null,
                    data: {
                        components,
                        connections: [],
                        pointsOfAttack: [],
                        connectionPoints: [],
                        lastAutoSaveDate: "",
                    },
                },
                "request-id",
                { projectId: 1, data: null }
            );

        it("copies the server-assigned numbers onto the components in state", () => {
            const component = createSystemComponent({ id: "c1" });
            const next = systemReducer(seedComponents(component), fulfilled([{ ...component, number: 3 }]));

            expect(next.components.entities["c1"]?.number).toBe(3);
        });

        it("keeps edits made while the save was in flight", () => {
            const component = createSystemComponent({ id: "c1", name: "Renamed" });
            const next = systemReducer(
                seedComponents(component),
                fulfilled([{ ...component, name: "Old", number: 3 }])
            );

            expect(next.components.entities["c1"]?.name).toBe("Renamed");
            expect(next.components.entities["c1"]?.number).toBe(3);
        });

        it("leaves components created during the save without a number", () => {
            const saved = createSystemComponent({ id: "c1" });
            const created = createSystemComponent({ id: "c2" });
            const next = systemReducer(seedComponents(saved, created), fulfilled([{ ...saved, number: 3 }]));

            expect(next.components.entities["c2"]?.number).toBeUndefined();
        });

        it("ignores numbers for components deleted during the save", () => {
            const kept = createSystemComponent({ id: "c1" });
            const deleted = createSystemComponent({ id: "c3" });
            const next = systemReducer(seedComponents(kept), fulfilled([kept, { ...deleted, number: 4 }]));

            expect(next.components.ids).toEqual(["c1"]);
        });

        it("applies numbers without touching the auto-save block set by user edits", () => {
            const component = createSystemComponent({ id: "c1" });
            const seeded = { ...seedComponents(component), hasChanged: true, blockAutoSave: true };
            const next = systemReducer(seeded, fulfilled([{ ...component, number: 3 }]));

            expect(next.hasChanged).toBe(false);
            expect(next.blockAutoSave).toBe(true);
        });

        it("keeps the component entity untouched when the numbers are already applied", () => {
            const component = createSystemComponent({ id: "c1", number: 3 });
            const seeded = seedComponents(component);
            const next = systemReducer(seeded, fulfilled([{ ...component, number: 3 }]));

            expect(next.components.entities["c1"]).toBe(seeded.components.entities["c1"]);
        });
    });
});
