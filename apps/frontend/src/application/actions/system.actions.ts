/**
 * @module systems.actions - Defines the actions
 *     for the system view.
 */
import { createAsyncThunk, createAction, type Update } from "@reduxjs/toolkit";
import { SystemAPI } from "#api/system.api.ts";
import type {
    Annotation,
    AnnotationChanges,
    Component,
    Connection,
    ConnectionPoint,
    PointOfAttack,
    SystemComponent,
    SystemConnection,
    UpdateSystemRequest,
} from "#api/types/system.types.ts";
import type { SystemConnectionPoint } from "#application/adapters/system-connection-point.adapter.ts";

// Lets getSystem wait for an in-flight save so a fast leave-and-return
// doesn't race PUT vs GET and overwrite the unsaved edit with stale data.
let inFlightSave: Promise<unknown> | undefined;

export const trackInFlightSave = (promise: Promise<unknown>): void => {
    inFlightSave = promise;
    promise.finally(() => {
        if (inFlightSave === promise) {
            inFlightSave = undefined;
        }
    });
};

/**
 * Wrapper class that defines the actions functions
 * for the system actions.
 */
export class SystemActions {
    /**
     * Action that gets the system using the backend api.
     * @function getSystem
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to fetch the system view.
     * @returns Action function for getting the system view.
     */
    static getSystem = createAsyncThunk("[system] get system", async (data: { projectId: number }) => {
        if (inFlightSave) {
            await inFlightSave.catch(() => undefined);
        }
        return await SystemAPI.getSystem(data);
    });

    static clearSystem = createAction<void>("[system] clear system");

    /**
     * Action that updates the system using the backend api.
     * @function updateSystem
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to update the system view.
     * @returns Action function for updating the system view.
     */
    static updateSystem = createAsyncThunk("[system] update system", async (data: UpdateSystemRequest) => {
        return await SystemAPI.updateSystem(data);
    });

    /**
     * Action that saves the system view.
     * @function saveSystem
     * @param {string} type - Action type.
     * @returns Action function for saving the system view.
     */
    static saveSystem = createAction<{ projectId: number; image: string | null | undefined }>("[system] save system");

    /**
     * Action that sets a component in the system view when its dragged.
     * @function setComponents
     * @param {string} type - Action type.
     * @returns Action function for setting a component in the system view.
     */
    static setComponents = createAction<Component[]>("[system] set components");

    /**
     * Action that sets a connection line in the system view.
     * @function setConnections
     * @param {string} type - Action type.
     * @returns Action function for setting a connection line in the system view.
     */
    static setConnections = createAction<Connection[]>("[system] set connections");

    /**
     * Action that sets the pending state of a request.
     * @function setPendingState
     * @param {string} type - Action type.
     * @returns Action function for setting the pending state of a request.
     */
    static setPendingState = createAction<boolean>("[system] set pending state");

    /**
     * Action that creates a component in the system view.
     * @function createComponent
     * @param {string} type - Action type.
     * @returns Action function for creating a component in the system view.
     */
    static createComponent =
        createAction<Omit<Component, "width" | "height" | "selected">>("[system] create component");

    /**
     * Action that creates a connection line in the system view.
     * @function createConnection
     * @param {string} type - Action type.
     * @returns Action function for creating a connection line in the system view.
     */
    static createConnection = createAction<SystemConnection>("[system] create connection");

    /**
     * Action that removes a component in the system view.
     * @function removeComponent
     * @param {string} type - Action type.
     * @returns Action function for removing a component in the system view.
     */
    static removeComponent = createAction<Pick<Component, "id">>("[system] remove component");

    /**
     * Action that sets the name of a component.
     * @function setComponentName
     * @param {string} type - Action type.
     * @returns Action function for setting the name of a component.
     */
    static setComponentName = createAction<Update<SystemComponent, string>>("[system] set component name");

    /**
     * Action that creates a connection point in the system view.
     * @function createConnectionPoint
     * @param {string} type - Action type.
     * @returns Action function for creating a connection point in the system view.
     */
    static createConnectionPoint = createAction<SystemConnectionPoint>("[system] create connection point");

    /**
     * Action that changes a connection line in the system view when its dragged.
     * @function setConnectionPoint
     * @param {string} type - Action type.
     * @returns Action function for changing a connection line in the system view.
     */
    static setConnectionPoint = createAction<Update<SystemConnectionPoint, string>>("[system] set connection point");

    /**
     * Action that removes a connection point in the system view.
     * @function removeConnectionPoint
     * @param {string} type - Action type.
     * @returns Action function for removing a connection point in the system view.
     */
    static removeConnectionPoint = createAction<Pick<SystemConnectionPoint, "id">>("[system] remove connection point");

    /**
     * Action that creates a connection line in the system view.
     * @function removeConnection
     * @param {string} type - Action type.
     * @returns Action function for creating a connection line in the system view.
     */
    static removeConnection =
        createAction<Pick<SystemConnection, "id" | "connectionPoints">>("[editor] remove connection");

    /**
     * Action that refreshes a system.
     * @function refresh
     * @param {string} type - Action type.
     * @returns Action function for refreshing a system.
     */
    static refresh = createAction<void>("[editor] refresh");

    /**
     * Action that sets a component in the system.
     * @function setComponent
     * @param {string} type - Action type.
     * @returns Action function for setting a component in the system.
     */
    static setComponent = createAction<Update<SystemComponent, string>>("[system] set component");

    /**
     * Action that sets a connection line in the system.
     * @function setConnection
     * @param {string} type - Action type.
     * @returns Action function for setting a connection line in the system.
     */
    static setConnection = createAction<Update<SystemConnection, string>>("[system] set connection");

    /**
     * Action that indicates a system change.
     * @function setHasChanged
     * @param {string} type - Action type.
     * @returns Action function for indicating a system change
     */
    static setHasChanged = createAction<boolean>("[system] set has changed");

    /**
     * Action that sets the id of the system. Each system view is different
     * for every user that has joined
     * @function setSystemId
     * @param {string} type - Action type.
     * @returns Action function for setting the system id.
     */
    static setSystemId = createAction<number>("[system] set system id");

    /**
     * Action that indicates that the auto save is blocked.
     * @function autoSavedBlocked
     * @param {string} type - Action type.
     * @returns Action function for indicating that the auto save is blocked.
     */
    static autoSavedBlocked = createAction<void>("[system] auto save blocked");

    /**
     * Action that sets the auto save to blocked.
     * @function setAutoSavedBlocked
     * @param {string} type - Action type.
     * @returns Action function for setting the auto save to blocked.
     */
    static setAutoSavedBlocked = createAction<boolean>("[system] set auto save blocked");

    /**
     * Action that indicates that the system is properly initialised.
     * @function setInitialized
     * @param {string} type - Action type.
     * @returns Action function for indicating that the system is initialised.
     */
    static setInitialized = createAction<boolean>("[system] set initialized");

    static setLoadedProjectId = createAction<number | null>("[system] set loaded project id");

    /**
     * Action that sets the connection points in the system view
     * @function setConnectionPoints
     * @param {string} type - Action type.
     * @returns Action function for changing the connection points.
     */
    static setConnectionPoints = createAction<ConnectionPoint[]>("[system] set connection points");

    static createAnnotation = createAction<Annotation>("[system] create annotation");

    static setAnnotation = createAction<{ id: string; changes: AnnotationChanges }>("[system] set annotation");

    static removeAnnotation = createAction<Pick<Annotation, "id">>("[system] remove annotation");

    static setAnnotations = createAction<Annotation[]>("[system] set annotations");

    /**
     * Hydrates the store from a fetched system. Unlike the `set*` editing actions this replaces
     * the entities of the project (and any entity sharing an incoming id) instead of merging into them.
     */
    static loadSystem = createAction<{
        projectId: number;
        components: Component[];
        connections: Connection[];
        pointsOfAttack: PointOfAttack[];
        connectionPoints: ConnectionPoint[];
        annotations: Annotation[];
    }>("[system] load system");

    static setDefaultAnnotationColor = createAction<{ projectId: number; color: string }>(
        "[system] set default annotation color"
    );

    static setDefaultAnnotationColorFromBackend = createAction<{ projectId: number; color: string | null }>(
        "[system] set default annotation color from backend"
    );
}
