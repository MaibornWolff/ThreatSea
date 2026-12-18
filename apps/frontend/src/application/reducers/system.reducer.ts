import { createReducer } from "@reduxjs/toolkit";
import { PointsOfAttackActions } from "#application/actions/points-of-attack.actions.ts";
import { SystemActions } from "#application/actions/system.actions.ts";
import { pointsOfAttackAdapter } from "#application/adapters/points-of-attack.adapter.ts";
import { systemAnnotationsAdapter } from "#application/adapters/system-annotations.adapter.ts";
import { systemComponentsAdapter } from "#application/adapters/system-components.adapter.ts";
import {
    systemConnectionPointsAdapter,
    type SystemConnectionPoint,
} from "#application/adapters/system-connection-point.adapter.ts";
import { systemConnectionsAdapter } from "#application/adapters/system-connections.adapter.ts";
import type { SystemConnection, SystemPointOfAttack } from "#api/types/system.types.ts";

type ComponentsState = ReturnType<typeof systemComponentsAdapter.getInitialState>;
type ConnectionsState = ReturnType<typeof systemConnectionsAdapter.getInitialState>;
type ConnectionPointsState = ReturnType<typeof systemConnectionPointsAdapter.getInitialState>;
type PointsOfAttackState = ReturnType<typeof pointsOfAttackAdapter.getInitialState>;
type AnnotationsState = ReturnType<typeof systemAnnotationsAdapter.getInitialState>;

export interface SystemState {
    id: number | null;
    components: ComponentsState;
    connections: ConnectionsState;
    connectionPoints: ConnectionPointsState;
    pointsOfAttack: PointsOfAttackState;
    annotations: AnnotationsState;
    defaultAnnotationColorByProject: Record<number, string>;
    isPending: boolean;
    initialized: boolean;
    hasChanged: boolean;
    blockAutoSave: boolean;
    refreshCounter: number;
    loadedProjectId: number | null;
    // Whether the backend holds a thumbnail; true until a load says otherwise so nothing is captured early.
    hasImage: boolean;
    latestLoadRequestId: string | null;
}

const defaultState: SystemState = {
    id: null,
    components: systemComponentsAdapter.getInitialState(),
    connections: systemConnectionsAdapter.getInitialState(),
    connectionPoints: systemConnectionPointsAdapter.getInitialState(),
    pointsOfAttack: pointsOfAttackAdapter.getInitialState(),
    annotations: systemAnnotationsAdapter.getInitialState(),
    defaultAnnotationColorByProject: {},
    isPending: false,
    initialized: false,
    hasChanged: false,
    blockAutoSave: false,
    refreshCounter: 0,
    loadedProjectId: null,
    hasImage: true,
    latestLoadRequestId: null,
};

const findIdsToReplace = <T extends { id: string; projectId?: number | null }>(
    state: { ids: T["id"][]; entities: Record<string, T | undefined> },
    projectId: number,
    incomingIds: T["id"][]
): T["id"][] => {
    const incoming = new Set(incomingIds);
    return state.ids.filter((entityId) => {
        const entity = state.entities[entityId];
        return entity?.projectId === projectId || incoming.has(entityId);
    });
};

const systemReducer = createReducer(defaultState, (builder) => {
    builder.addCase(SystemActions.getSystem.pending, (state, action) => {
        state.isPending = true;
        // No project counts as loaded until this request lands, so nothing is saved from stale state meanwhile.
        state.loadedProjectId = null;
        state.latestLoadRequestId = action.meta.requestId;
    });

    builder.addCase(SystemActions.getSystem.fulfilled, (state, action) => {
        if (action.meta.requestId === state.latestLoadRequestId) {
            state.hasImage = Boolean(action.payload?.image);
        }
    });

    builder.addCase(SystemActions.loadSystem, (state, action) => {
        // Hydrating from the backend is not a user change, so `hasChanged` stays untouched.
        const { projectId, components, connections, pointsOfAttack, connectionPoints, annotations } = action.payload;

        // Two projects (e.g. an imported file imported twice) can share entity ids. The adapters key by id only,
        // so upserting would merge the other project's leftovers into the loaded one; replace instead.
        systemComponentsAdapter.removeMany(
            state.components,
            findIdsToReplace(
                state.components,
                projectId,
                components.map((component) => component.id)
            )
        );
        systemComponentsAdapter.setMany(state.components, components);

        systemConnectionsAdapter.removeMany(
            state.connections,
            findIdsToReplace(
                state.connections,
                projectId,
                connections.map((connection) => connection.id)
            )
        );
        systemConnectionsAdapter.setMany(
            state.connections,
            connections.map((connection) => ({ communicationInterface: null, ...connection }))
        );

        systemConnectionPointsAdapter.removeMany(
            state.connectionPoints,
            findIdsToReplace(
                state.connectionPoints,
                projectId,
                connectionPoints.map((connectionPoint) => connectionPoint.id)
            )
        );
        systemConnectionPointsAdapter.setMany(
            state.connectionPoints,
            connectionPoints.map((connectionPoint) => ({
                componentId: null,
                componentName: null,
                ...connectionPoint,
            }))
        );

        pointsOfAttackAdapter.removeMany(
            state.pointsOfAttack,
            findIdsToReplace(
                state.pointsOfAttack,
                projectId,
                pointsOfAttack.map((pointOfAttack) => pointOfAttack.id)
            )
        );
        pointsOfAttackAdapter.setMany(
            state.pointsOfAttack,
            pointsOfAttack.map((pointOfAttack) => ({ componentName: null, ...pointOfAttack }))
        );

        systemAnnotationsAdapter.removeMany(
            state.annotations,
            findIdsToReplace(
                state.annotations,
                projectId,
                annotations.map((annotation) => annotation.id)
            )
        );
        systemAnnotationsAdapter.setMany(state.annotations, annotations);
    });

    builder.addCase(SystemActions.createComponent, (state, action) => {
        systemComponentsAdapter.addOne(state.components, {
            id: action.payload.id,
            name: action.payload.name,
            type: action.payload.type,
            x: action.payload.x,
            y: action.payload.y,
            gridX: action.payload.gridX,
            gridY: action.payload.gridY,
            width: 80,
            height: 80,
            selected: false,
            projectId: action.payload.projectId,
            symbol: action.payload.symbol,
            alwaysShowAnchors: false,
        });
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.setComponents, (state, action) => {
        systemComponentsAdapter.upsertMany(state.components, action);
        state.hasChanged = true;
    });

    builder.addCase(SystemActions.setComponent, (state, action) => {
        systemComponentsAdapter.updateOne(state.components, action);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.removeComponent, (state, action) => {
        systemComponentsAdapter.removeOne(state.components, action.payload.id);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.createConnection, (state, action) => {
        systemConnectionsAdapter.addOne(state.connections, {
            id: action.payload.id,
            name: action.payload.name,
            from: action.payload.from,
            to: action.payload.to,
            connectionPoints: action.payload.connectionPoints,
            connectionPointsMeta: action.payload.connectionPointsMeta,
            waypoints: action.payload.waypoints,
            recalculate: action.payload.recalculate,
            pinned: action.payload.pinned ?? false,
            projectId: action.payload.projectId,
            visible: true,
            communicationInterface: action.payload.communicationInterface,
        });
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.setConnections, (state, action) => {
        const systemConnections: SystemConnection[] = action.payload.map((connection) => ({
            communicationInterface: state.connections.entities[connection.id]?.communicationInterface ?? null,
            ...connection,
        }));

        systemConnectionsAdapter.upsertMany(state.connections, { payload: systemConnections, type: action.type });
        state.hasChanged = true;
    });

    builder.addCase(SystemActions.setConnection, (state, action) => {
        systemConnectionsAdapter.updateOne(state.connections, action);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.removeConnection, (state, action) => {
        systemConnectionsAdapter.removeOne(state.connections, action.payload.id);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.setPendingState, (state, action) => {
        state.isPending = action.payload;
    });

    builder.addCase(SystemActions.setHasChanged, (state, action) => {
        state.hasChanged = action.payload;
    });

    builder.addCase(SystemActions.setComponentName, (state, action) => {
        systemComponentsAdapter.updateOne(state.components, action);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(PointsOfAttackActions.createPointOfAttack, (state, action) => {
        pointsOfAttackAdapter.addOne(state.pointsOfAttack, {
            id: action.payload.id,
            type: action.payload.type,
            componentId: action.payload.componentId,
            connectionId: action.payload.connectionId,
            projectId: action.payload.projectId,
            connectionPointId: action.payload.connectionPointId,
            name: action.payload.name,
            componentName: action.payload.componentName,
            assets: [],
        });
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(PointsOfAttackActions.setPointOfAttack, (state, action) => {
        pointsOfAttackAdapter.updateOne(state.pointsOfAttack, action.payload);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(PointsOfAttackActions.setPointsOfAttack, (state, action) => {
        const pointsOfAttack: SystemPointOfAttack[] = action.payload.map((pointOfAttack) => ({
            componentName: state.pointsOfAttack.entities[pointOfAttack.id]?.componentName ?? null,
            ...pointOfAttack,
        }));

        pointsOfAttackAdapter.upsertMany(state.pointsOfAttack, { payload: pointsOfAttack, type: action.type });
        state.hasChanged = true;
    });

    builder.addCase(PointsOfAttackActions.removePointOfAttack, (state, action) => {
        pointsOfAttackAdapter.removeOne(state.pointsOfAttack, action.payload.id);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(PointsOfAttackActions.removePointsOfAttack, (state, action) => {
        pointsOfAttackAdapter.removeMany(state.pointsOfAttack, action);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.clearSystem, () => {
        return defaultState;
    });

    builder.addCase(SystemActions.setSystemId, (state, action) => {
        state.id = action.payload;
    });

    builder.addCase(SystemActions.createConnectionPoint, (state, action) => {
        systemConnectionPointsAdapter.addOne(state.connectionPoints, {
            id: action.payload.id,
            name: action.payload.name,
            connectionId: action.payload.connectionId,
            projectId: action.payload.projectId,
            componentId: action.payload.componentId,
            componentName: action.payload.componentName,
        });
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.setConnectionPoints, (state, action) => {
        const systemConnectionPoints: SystemConnectionPoint[] = action.payload.map((connectionPoint) => ({
            componentId: state.connectionPoints.entities[connectionPoint.id]?.componentId ?? null,
            componentName: state.connectionPoints.entities[connectionPoint.id]?.componentName ?? null,
            ...connectionPoint,
        }));

        systemConnectionPointsAdapter.upsertMany(state.connectionPoints, {
            payload: systemConnectionPoints,
            type: action.type,
        });
    });

    builder.addCase(SystemActions.setConnectionPoint, (state, action) => {
        systemConnectionPointsAdapter.updateOne(state.connectionPoints, action.payload);
        state.hasChanged = true;
    });

    builder.addCase(SystemActions.removeConnectionPoint, (state, action) => {
        systemConnectionPointsAdapter.removeOne(state.connectionPoints, action.payload.id);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.refresh, (state) => {
        state.refreshCounter += 1;
    });

    builder.addCase(SystemActions.updateSystem.fulfilled, (state, action) => {
        state.hasChanged = false;
        if (action.meta.arg.image && action.payload.projectId === state.loadedProjectId) {
            state.hasImage = true;
        }
        // Only adopt server-assigned numbers; the response may predate edits made while the save was in flight.
        for (const savedComponent of action.payload.data?.components ?? []) {
            const stateComponent = state.components.entities[savedComponent.id];
            if (savedComponent.number !== undefined && stateComponent) {
                stateComponent.number = savedComponent.number;
            }
        }
    });

    builder.addCase(SystemActions.autoSavedBlocked, (state) => {
        state.blockAutoSave = false;
    });

    builder.addCase(SystemActions.setAutoSavedBlocked, (state, action) => {
        state.blockAutoSave = action.payload;
    });

    builder.addCase(SystemActions.setInitialized, (state, action) => {
        state.initialized = action.payload;
    });

    builder.addCase(SystemActions.setLoadedProjectId, (state, action) => {
        state.loadedProjectId = action.payload;
    });

    builder.addCase(SystemActions.createAnnotation, (state, action) => {
        systemAnnotationsAdapter.addOne(state.annotations, action.payload);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.setAnnotation, (state, action) => {
        systemAnnotationsAdapter.updateOne(state.annotations, action.payload);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.removeAnnotation, (state, action) => {
        systemAnnotationsAdapter.removeOne(state.annotations, action.payload.id);
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.setAnnotations, (state, action) => {
        // Load-path setter (dispatched from the `getSystem` success middleware).
        // Hydrating from the backend is not a user change, so we leave
        // `hasChanged` alone — otherwise opening a project would immediately
        // mark it dirty and trigger an unnecessary autosave round-trip.
        systemAnnotationsAdapter.upsertMany(state.annotations, action);
    });

    builder.addCase(SystemActions.setDefaultAnnotationColor, (state, action) => {
        state.defaultAnnotationColorByProject[action.payload.projectId] = action.payload.color;
        state.hasChanged = true;
        state.blockAutoSave = true;
    });

    builder.addCase(SystemActions.setDefaultAnnotationColorFromBackend, (state, action) => {
        const { projectId, color } = action.payload;
        if (color === null) {
            delete state.defaultAnnotationColorByProject[projectId];
        } else {
            state.defaultAnnotationColorByProject[projectId] = color;
        }
    });
});

export default systemReducer;
