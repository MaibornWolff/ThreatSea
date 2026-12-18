/**
 * Module that rebuilds the stored system JSON from a Project File: everything the file leaves out (editor state,
 * the three representations of a communication interface, database ids) is recreated as the editor would have stored it.
 */
import {
    isStandardComponentType,
    numberOfKey,
    STANDARD_ICON_DATA_URLS,
    type ProjectFileV1,
    type ProjectFileV1Component,
    type ProjectFileV1Connection,
} from "@repo/project-format";
import { SYSTEM_SAVE_LIMIT_BYTES } from "#config/config.js";
import { SystemTooLargeError } from "#errors/system-too-large.error.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import {
    AnchorOrientation,
    Annotation,
    CommunicationInterface,
    Component,
    ComponentType,
    Connection,
    ConnectionPoint,
    PointOfAttack,
    SystemData,
} from "#types/system.types.js";

// The editor places components on a grid of this many pixels.
const GRID_SIZE = 5;
const COMPONENT_SIZE = 80;

function assetIdsOf(assetKeys: string[], assetIdByKey: Map<string, number>): number[] {
    return assetKeys.map((assetKey) => assetIdByKey.get(assetKey)!);
}

/**
 * Rebuilds the stored system of an imported project.
 *
 * @param {ProjectFileV1} file - A Project File that passed schema and integrity validation.
 * @param {number} projectId - The id of the new project.
 * @param {Map<string, number>} componentTypeIdByKey - The id of the new component type row per `TYPE-n` key.
 * @param {Map<string, number>} assetIdByKey - The id of the new asset row per `A-n` key.
 * @param {Date} now - The import time, stored as the last save of the system in the editor's format.
 * @returns {SystemData} The system JSON as the editor stores it.
 * @throws {SystemTooLargeError} When the symbols of the components alone exceed the editor's save limit; the check
 * stops before the next component is built, so a small file cannot make the server build hundreds of megabytes.
 */
export function buildSystemData(
    file: ProjectFileV1,
    projectId: number,
    componentTypeIdByKey: Map<string, number>,
    assetIdByKey: Map<string, number>,
    now: Date
): SystemData {
    // Like the editor, which places a component of a type with a standard icon with that icon's data URL.
    const symbolByComponentTypeKey = new Map<string, string>();
    for (const componentType of file.componentTypes) {
        const symbol =
            componentType.symbol ??
            (componentType.standardIcon !== undefined
                ? STANDARD_ICON_DATA_URLS[componentType.standardIcon]
                : undefined);
        if (symbol !== undefined) {
            symbolByComponentTypeKey.set(componentType.key, symbol);
        }
    }
    const storedTypeOf = (type: ProjectFileV1Component["type"]): ComponentType | number =>
        isStandardComponentType(type) ? (type as ComponentType) : componentTypeIdByKey.get(type)!;
    const typeSymbolOf = (type: ProjectFileV1Component["type"]): string | null =>
        (isStandardComponentType(type) ? STANDARD_ICON_DATA_URLS[type] : symbolByComponentTypeKey.get(type)) ?? null;

    const componentByKey = new Map(file.components.map((component) => [component.key, component]));
    const componentOfKey = (componentKey: string) => componentByKey.get(componentKey)!;

    const communicationInterfacesByComponentId = new Map<string, CommunicationInterface[]>();
    const communicationInterfacePointsOfAttack: PointOfAttack[] = [];
    const connectionPoints: ConnectionPoint[] = [];
    for (const communicationInterface of file.communicationInterfaces) {
        const component = componentOfKey(communicationInterface.component);
        const componentCommunicationInterfaces = communicationInterfacesByComponentId.get(component.id) ?? [];
        communicationInterfacesByComponentId.set(component.id, componentCommunicationInterfaces);
        componentCommunicationInterfaces.push({
            id: communicationInterface.id,
            name: communicationInterface.name,
            icon: communicationInterface.icon,
            type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
            projectId,
            componentId: component.id,
            componentName: component.name,
        });
        communicationInterfacePointsOfAttack.push({
            id: communicationInterface.id,
            name: communicationInterface.name,
            type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
            componentId: component.id,
            componentName: component.name,
            connectionId: null,
            connectionPointId: null,
            projectId,
            assets: assetIdsOf(communicationInterface.assets, assetIdByKey),
        });
        connectionPoints.push({
            id: communicationInterface.id,
            name: communicationInterface.name,
            connectionId: "",
            projectId,
            componentId: component.id,
            componentName: component.name,
        });
    }

    let symbolLength = 0;
    const components = file.components.map((component): Component => {
        const symbol = component.symbol ?? typeSymbolOf(component.type);
        symbolLength += symbol?.length ?? 0;
        if (symbolLength > SYSTEM_SAVE_LIMIT_BYTES) {
            throw new SystemTooLargeError();
        }
        return {
            id: component.id,
            name: component.name,
            ...(component.description !== undefined ? { description: component.description } : {}),
            type: storedTypeOf(component.type),
            x: component.x,
            y: component.y,
            gridX: component.x / GRID_SIZE,
            gridY: component.y / GRID_SIZE,
            width: COMPONENT_SIZE,
            height: COMPONENT_SIZE,
            selected: false,
            projectId,
            symbol,
            number: numberOfKey(component.key),
            communicationInterfaces: communicationInterfacesByComponentId.get(component.id) ?? [],
        };
    });

    const pointsOfAttack = [
        ...file.pointsOfAttack.map((pointOfAttack): PointOfAttack => ({
            id: pointOfAttack.id,
            name: null,
            type: pointOfAttack.type,
            componentId: componentOfKey(pointOfAttack.component).id,
            componentName: null,
            connectionId: null,
            connectionPointId: null,
            projectId,
            assets: assetIdsOf(pointOfAttack.assets, assetIdByKey),
        })),
        ...communicationInterfacePointsOfAttack,
        // Stored as systems made before 1.0 stored them, so the editor shows them on their connection as before.
        ...(file.pointsOfAttackOnConnections ?? []).map((pointOfAttack): PointOfAttack => ({
            id: pointOfAttack.id,
            name: null,
            type: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
            componentId: null,
            componentName: null,
            connectionId: pointOfAttack.connection,
            connectionPointId: null,
            projectId,
            assets: assetIdsOf(pointOfAttack.assets, assetIdByKey),
        })),
    ];

    const endpointOf = (endpoint: ProjectFileV1Connection["from"]): Connection["from"] => {
        const component = componentOfKey(endpoint.component);
        return {
            id: component.id,
            anchor: endpoint.anchor as AnchorOrientation,
            type: storedTypeOf(component.type),
            communicationInterfaceId: endpoint.communicationInterface ?? null,
        };
    };
    const connections = file.connections.map((connection): Connection => ({
        id: connection.id,
        name: connection.name,
        from: endpointOf(connection.from),
        to: endpointOf(connection.to),
        connectionPoints: [],
        connectionPointsMeta: [],
        waypoints: [...connection.waypoints],
        recalculate: false,
        pinned: connection.pinned,
        projectId,
        communicationInterfaceId: connection.from.communicationInterface ?? null,
        communicationInterface: null,
    }));

    return {
        components,
        pointsOfAttack,
        connections,
        connectionPoints,
        annotations: file.annotations.map((annotation): Annotation => ({ ...annotation, projectId })),
        // The editor saves a localized date string; the server knows no user language, so it uses English.
        lastAutoSaveDate: now.toLocaleString("en"),
    };
}
