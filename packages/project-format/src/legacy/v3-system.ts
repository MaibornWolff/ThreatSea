import { CUSTOM_COMPONENT_TYPE_POINTS_OF_ATTACK, STANDARD_ICONS } from "../constraints.js";
import {
    customComponentTypePointsOfAttack,
    deletedComponentType,
    pointOfAttackTypesByDeletedTypeId,
} from "../deleted-component-type.js";
import {
    type ProjectFileV1Annotation,
    type ProjectFileV1CommunicationInterface,
    type ProjectFileV1Component,
    type ProjectFileV1ComponentType,
    type ProjectFileV1Connection,
    type ProjectFileV1PointOfAttack,
    type ProjectFileV1PointOfAttackOnConnection,
} from "../project/v1.schema.js";
import { defaultConnectionName } from "../connection-name.js";
import { cleanLegacyAnnotation } from "../legacy-annotation.js";
import { quoteValue } from "../issues.js";
import { toKey } from "../keys.js";
import {
    connectionInterfaceEnd,
    isStandardComponentType,
    nonEmptyString,
    normalizeSymbol,
    ownComponentSymbol,
    uniqueAssetKeys,
} from "../shared-rules.js";
import { STANDARD_ICON_DATA_URLS, standardComponentTypeForSymbol } from "../standard-icons.js";
import {
    type LegacyEntry,
    type LegacyRecord,
    LegacyUpgradeError,
    optionalBoolean,
    optionalRecords,
    optionalText,
    pointerOfContext,
    passThrough,
    requireOldId,
    requireRecord,
    requireRecords,
    requireSystemId,
} from "./legacy-input.js";

type StandardIcon = (typeof STANDARD_ICONS)[number];

export interface UpgradedLegacyV3System {
    componentTypes: ProjectFileV1ComponentType[];
    components: ProjectFileV1Component[];
    communicationInterfaces: ProjectFileV1CommunicationInterface[];
    pointsOfAttack: ProjectFileV1PointOfAttack[];
    pointsOfAttackOnConnections?: ProjectFileV1PointOfAttackOnConnection[];
    connections: ProjectFileV1Connection[];
    annotations: ProjectFileV1Annotation[];
}

interface CommunicationInterfaceSources {
    ownerComponentId?: string;
    communicationInterfaceRecord?: LegacyRecord;
    communicationInterfaceContext?: string;
    pointOfAttack?: LegacyRecord;
    pointOfAttackIndex?: number;
}

const COMMUNICATION_INTERFACES = "COMMUNICATION_INTERFACES";
const COMMUNICATION_INFRASTRUCTURE = "COMMUNICATION_INFRASTRUCTURE";

function isStandardIcon(value: unknown): value is StandardIcon {
    return (STANDARD_ICONS as readonly unknown[]).includes(value);
}

/** The component type's points of attack are copied by the exporter's rule; a value no custom type may list is rejected. */
function checkedComponentTypePointsOfAttack(pointsOfAttack: unknown[], context: string): unknown[] {
    pointsOfAttack.forEach((type, index) => {
        if (
            type !== COMMUNICATION_INTERFACES &&
            !(CUSTOM_COMPONENT_TYPE_POINTS_OF_ATTACK as readonly unknown[]).includes(type)
        ) {
            // Converting a list or an object to text can throw, so only text is quoted.
            throw new LegacyUpgradeError(
                typeof type === "string"
                    ? `${context} has an unknown point of attack type ${quoteValue(type)}`
                    : `${context} has a point of attack type that is not text`,
                pointerOfContext(`${context}.pointsOfAttack[${index}]`)
            );
        }
    });
    return pointsOfAttack;
}

function upgradeComponentTypes(entries: LegacyEntry[], symbolByType: Map<string, string>) {
    return entries.map(({ oldId, index, record }): ProjectFileV1ComponentType => {
        const key = `TYPE-${oldId}`;
        const pointsOfAttack = record["pointsOfAttack"];
        const componentType: ProjectFileV1ComponentType = {
            key,
            name: passThrough(record["name"]),
            // 1.x let a component type list communication interfaces, and twice; Format Version 1 does neither.
            pointsOfAttack: Array.isArray(pointsOfAttack)
                ? customComponentTypePointsOfAttack(
                      checkedComponentTypePointsOfAttack(pointsOfAttack, `componentTypes[${index}]`)
                  )
                : passThrough(pointsOfAttack),
        };
        const rawSymbol = nonEmptyString(record["symbol"]);
        const symbol = rawSymbol === undefined ? undefined : normalizeSymbol(rawSymbol);
        const symbolIcon = standardComponentTypeForSymbol(symbol);
        const standardIcon = nonEmptyString(record["standardIcon"]);

        if (standardIcon !== undefined) {
            componentType.standardIcon = passThrough(standardIcon);
            if (symbol !== undefined && symbolIcon === null) {
                componentType.symbol = symbol;
            }
            if (isStandardIcon(standardIcon)) {
                symbolByType.set(key, STANDARD_ICON_DATA_URLS[standardIcon]);
            }
        } else if (symbol !== undefined) {
            if (isStandardIcon(symbolIcon)) {
                componentType.standardIcon = symbolIcon;
            } else {
                componentType.symbol = symbol;
            }
            symbolByType.set(key, symbol);
        }
        return componentType;
    });
}

/**
 * 1.x let a user delete a component type its components still used. Such a type is rebuilt as the exporter does it,
 * keyed by the old id the components refer to.
 */
function deletedComponentTypes(
    componentRecords: LegacyRecord[],
    pointOfAttackRecords: LegacyRecord[],
    storedComponentTypeIds: Set<number>,
    symbolByType: Map<string, string>
): { oldComponentTypeId: number; componentType: ProjectFileV1ComponentType }[] {
    const components: { id: string; typeId: number }[] = [];
    const symbolByComponentTypeId = new Map<number, string | undefined>();
    for (const record of componentRecords) {
        const componentTypeId = record["type"];
        if (
            typeof componentTypeId !== "number" ||
            !Number.isInteger(componentTypeId) ||
            componentTypeId < 1 ||
            storedComponentTypeIds.has(componentTypeId)
        ) {
            continue;
        }
        if (!symbolByComponentTypeId.has(componentTypeId)) {
            const symbol = nonEmptyString(record["symbol"]);
            symbolByComponentTypeId.set(componentTypeId, symbol === undefined ? undefined : normalizeSymbol(symbol));
        }
        const componentId = record["id"];
        if (typeof componentId === "string") {
            components.push({ id: componentId, typeId: componentTypeId });
        }
    }
    const deletedTypeIds = new Set(symbolByComponentTypeId.keys());
    const pointOfAttackTypesByComponentTypeId = pointOfAttackTypesByDeletedTypeId(
        components,
        pointOfAttackRecords.map((pointOfAttack) => ({
            componentId: pointOfAttack["componentId"],
            type: pointOfAttack["type"],
        })),
        deletedTypeIds
    );
    return [...deletedTypeIds].map((componentTypeId) => {
        const componentType = deletedComponentType(
            `TYPE-${componentTypeId}`,
            pointOfAttackTypesByComponentTypeId.get(componentTypeId) ?? [],
            symbolByComponentTypeId.get(componentTypeId)
        );
        if (componentType.symbol !== undefined) {
            symbolByType.set(componentType.key, componentType.symbol);
        }
        return { oldComponentTypeId: componentTypeId, componentType };
    });
}

function componentTypeOf(value: unknown, context: string): string {
    if (typeof value === "number") {
        return `TYPE-${requireOldId(value, context)}`;
    }
    if (typeof value === "string") {
        return value;
    }
    throw new LegacyUpgradeError(
        `${context} must be a standard type or a component type id`,
        pointerOfContext(context)
    );
}

function upgradeComponents(
    records: LegacyRecord[],
    symbolByType: Map<string, string>,
    componentKeyById: Map<string, string>
) {
    return records.map((record, index): ProjectFileV1Component => {
        const context = `system.data.components[${index}]`;
        const componentId = requireSystemId(record["id"], `${context}.id`);
        if (componentKeyById.has(componentId)) {
            throw new LegacyUpgradeError(
                `${context} repeats component id ${quoteValue(componentId)}`,
                pointerOfContext(`${context}.id`)
            );
        }
        const key = toKey("C", index + 1);
        componentKeyById.set(componentId, key);

        const type = componentTypeOf(record["type"], `${context}.type`);
        const component: ProjectFileV1Component = {
            key,
            id: componentId,
            // A missing name is left to the schema check; one of the wrong type is rejected here, before it is used.
            name:
                optionalText(record["name"], `component ${quoteValue(componentId)}`, "name", context) ??
                passThrough(record["name"]),
            type,
            x: passThrough(record["x"]),
            y: passThrough(record["y"]),
        };
        const subject = `component ${quoteValue(componentId)}`;
        const description = optionalText(record["description"], subject, "description", context);
        if (description !== undefined) {
            component.description = description;
        }
        const typeSymbol = isStandardComponentType(type) ? STANDARD_ICON_DATA_URLS[type] : symbolByType.get(type);
        const symbol = ownComponentSymbol(optionalText(record["symbol"], subject, "symbol", context), typeSymbol);
        if (symbol !== undefined) {
            component.symbol = symbol;
        }
        return component;
    });
}

function assetKeysOf(
    value: unknown,
    assetKeyByOldId: Map<number, string>,
    pointOfAttackId: string,
    pointOfAttackIndex: number
): string[] {
    if (!Array.isArray(value) || !value.every((oldAssetId) => oldAssetId === null || Number.isInteger(oldAssetId))) {
        throw new LegacyUpgradeError(
            `point of attack ${quoteValue(pointOfAttackId)} has an asset list that cannot be read`,
            `/system/data/pointsOfAttack/${pointOfAttackIndex}/assets`
        );
    }
    // 1.x keeps the ids of deleted assets in the diagram, some as null; they are dropped here as 1.x drops them on every save.
    return uniqueAssetKeys(value as (number | null)[], assetKeyByOldId);
}

function firstNonEmptyString(...candidates: unknown[]): string | undefined {
    return candidates.map(nonEmptyString).find((candidate) => candidate !== undefined);
}

/**
 * Systems made before 1.0 kept points of attack on connections, and 1.6.4 still stores and exports them. Format Version 1
 * keeps only a communication infrastructure one whose connection is in the file. Says whether the record is another
 * point of attack on a connection, so the caller drops it, or throws when threats use it rather than losing those threats
 * silently.
 */
function isUnusedConnectionPointOfAttack(
    record: LegacyRecord,
    pointOfAttackId: string,
    index: number,
    threatenedPointOfAttackIds: Set<string>
): boolean {
    const connectionId = record["connectionId"];
    if (typeof connectionId !== "string" || connectionId === "") {
        return false;
    }
    if (threatenedPointOfAttackIds.has(pointOfAttackId)) {
        throw new LegacyUpgradeError(
            `point of attack ${quoteValue(pointOfAttackId)} belongs to connection ${quoteValue(connectionId)} and has threats; ` +
                "on a connection, only a communication infrastructure point of attack whose connection is in the file can be kept",
            `/system/data/pointsOfAttack/${index}/connectionId`
        );
    }
    return true;
}

function upgradeCommunicationInterfaces(
    componentRecords: LegacyRecord[],
    pointOfAttackRecords: LegacyRecord[],
    connectionPointRecords: LegacyRecord[],
    componentKeyById: Map<string, string>,
    assetKeyByOldId: Map<number, string>,
    threatenedPointOfAttackIds: Set<string>
): ProjectFileV1CommunicationInterface[] {
    const sourcesById = new Map<string, CommunicationInterfaceSources>();
    const sourcesOf = (communicationInterfaceId: string) => {
        const sources = sourcesById.get(communicationInterfaceId) ?? {};
        sourcesById.set(communicationInterfaceId, sources);
        return sources;
    };
    // One record of each source can describe an interface; a second would overwrite the first, so it is rejected.
    const requireFirst = (
        sources: CommunicationInterfaceSources,
        field: "communicationInterfaceRecord" | "pointOfAttack",
        id: string,
        idContext: string
    ) => {
        if (sources[field] !== undefined) {
            throw new LegacyUpgradeError(
                `communication interface ${quoteValue(id)} appears twice`,
                pointerOfContext(idContext)
            );
        }
    };
    componentRecords.forEach((component, componentIndex) => {
        const context = `system.data.components[${componentIndex}].communicationInterfaces`;
        optionalRecords(component["communicationInterfaces"], context).forEach(
            (communicationInterfaceRecord, index) => {
                const idContext = `${context}[${index}].id`;
                const communicationInterfaceId = requireSystemId(communicationInterfaceRecord["id"], idContext);
                const sources = sourcesOf(communicationInterfaceId);
                requireFirst(sources, "communicationInterfaceRecord", communicationInterfaceId, idContext);
                sources.ownerComponentId = component["id"] as string;
                sources.communicationInterfaceRecord = communicationInterfaceRecord;
                sources.communicationInterfaceContext = `${context}[${index}]`;
            }
        );
    });
    pointOfAttackRecords.forEach((pointOfAttack, index) => {
        if (pointOfAttack["type"] === COMMUNICATION_INTERFACES) {
            const idContext = `system.data.pointsOfAttack[${index}].id`;
            const pointOfAttackId = requireSystemId(pointOfAttack["id"], idContext);
            const sources = sourcesOf(pointOfAttackId);
            requireFirst(sources, "pointOfAttack", pointOfAttackId, idContext);
            sources.pointOfAttack = pointOfAttack;
            sources.pointOfAttackIndex = index;
        }
    });
    const connectionPointNameById = new Map(
        connectionPointRecords.map((connectionPoint) => [connectionPoint["id"], connectionPoint["name"]])
    );

    return [...sourcesById].flatMap(
        ([
            communicationInterfaceId,
            {
                ownerComponentId,
                communicationInterfaceRecord,
                communicationInterfaceContext,
                pointOfAttack,
                pointOfAttackIndex,
            },
        ]): ProjectFileV1CommunicationInterface[] => {
            const componentId = ownerComponentId ?? pointOfAttack?.["componentId"];
            const componentKey = typeof componentId === "string" ? componentKeyById.get(componentId) : undefined;
            if (
                componentKey === undefined &&
                ownerComponentId === undefined &&
                isUnusedConnectionPointOfAttack(
                    pointOfAttack!,
                    communicationInterfaceId,
                    pointOfAttackIndex!,
                    threatenedPointOfAttackIds
                )
            ) {
                return [];
            }
            if (componentKey === undefined) {
                throw new LegacyUpgradeError(
                    `communication interface ${quoteValue(communicationInterfaceId)} belongs to no component in the file`,
                    `/system/data/pointsOfAttack/${pointOfAttackIndex!}/componentId`
                );
            }
            const icon =
                communicationInterfaceRecord === undefined
                    ? undefined
                    : optionalText(
                          communicationInterfaceRecord["icon"],
                          `communication interface ${quoteValue(communicationInterfaceId)}`,
                          "icon",
                          communicationInterfaceContext!
                      );
            return [
                {
                    id: communicationInterfaceId,
                    component: componentKey,
                    name:
                        firstNonEmptyString(
                            connectionPointNameById.get(communicationInterfaceId),
                            pointOfAttack?.["name"],
                            communicationInterfaceRecord?.["name"]
                        ) ?? "",
                    icon: icon ?? null,
                    assets:
                        pointOfAttack === undefined
                            ? []
                            : assetKeysOf(
                                  pointOfAttack["assets"],
                                  assetKeyByOldId,
                                  communicationInterfaceId,
                                  pointOfAttackIndex!
                              ),
                },
            ];
        }
    );
}

function upgradePointsOfAttack(
    records: LegacyRecord[],
    componentKeyById: Map<string, string>,
    connectionIds: Set<string>,
    threatenedPointOfAttackIds: Set<string>,
    assetKeyByOldId: Map<number, string>
): Pick<UpgradedLegacyV3System, "pointsOfAttack" | "pointsOfAttackOnConnections"> {
    const pointsOfAttackOnConnections: ProjectFileV1PointOfAttackOnConnection[] = [];
    const pointsOfAttack = records.flatMap((record, index): ProjectFileV1PointOfAttack[] => {
        if (record["type"] === COMMUNICATION_INTERFACES) {
            return [];
        }
        const pointOfAttackId = requireSystemId(record["id"], `system.data.pointsOfAttack[${index}].id`);
        const type = passThrough<ProjectFileV1PointOfAttack["type"]>(record["type"]);
        const componentId = record["componentId"];
        const componentKey = typeof componentId === "string" ? componentKeyById.get(componentId) : undefined;
        if (componentKey !== undefined) {
            return [
                {
                    id: pointOfAttackId,
                    component: componentKey,
                    type,
                    assets: assetKeysOf(record["assets"], assetKeyByOldId, pointOfAttackId, index),
                },
            ];
        }
        const connectionId = record["connectionId"];
        if (
            record["type"] === COMMUNICATION_INFRASTRUCTURE &&
            typeof connectionId === "string" &&
            connectionIds.has(connectionId)
        ) {
            pointsOfAttackOnConnections.push({
                id: pointOfAttackId,
                connection: connectionId,
                assets: assetKeysOf(record["assets"], assetKeyByOldId, pointOfAttackId, index),
            });
            return [];
        }
        if (isUnusedConnectionPointOfAttack(record, pointOfAttackId, index, threatenedPointOfAttackIds)) {
            return [];
        }
        throw new LegacyUpgradeError(
            `point of attack ${quoteValue(pointOfAttackId)} belongs to no component in the file`,
            `/system/data/pointsOfAttack/${index}/componentId`
        );
    });
    return pointsOfAttackOnConnections.length === 0
        ? { pointsOfAttack }
        : { pointsOfAttack, pointsOfAttackOnConnections };
}

/** Reads the communication interface id of a connection or endpoint; 1.x wrote null or an empty string for none. */
function optionalCommunicationInterfaceId(record: LegacyRecord, subject: string, context: string): string | undefined {
    const value = record["communicationInterfaceId"];
    if (value !== undefined && value !== null && typeof value !== "string") {
        throw new LegacyUpgradeError(
            `${subject} communicationInterfaceId must be a string`,
            pointerOfContext(`${context}.communicationInterfaceId`)
        );
    }
    return nonEmptyString(value);
}

function upgradeConnections(
    records: LegacyRecord[],
    componentKeyById: Map<string, string>,
    componentNameById: Map<string, string>,
    communicationInterfaceIdsByComponentKey: Map<string, Set<string>>
) {
    const owns = (componentKey: string, communicationInterfaceId: string) =>
        communicationInterfaceIdsByComponentKey.get(componentKey)?.has(communicationInterfaceId) === true;
    const isForeignCommunicationInterface = (componentKey: string, communicationInterfaceId: string | undefined) =>
        communicationInterfaceId !== undefined && !owns(componentKey, communicationInterfaceId);

    return records.flatMap((record, index): ProjectFileV1Connection[] => {
        const context = `system.data.connections[${index}]`;
        const connectionId = requireSystemId(record["id"], `${context}.id`);
        const subject = `connection ${quoteValue(connectionId)}`;
        const endpoint = (field: "from" | "to") => {
            const endpointRecord = requireRecord(record[field], `${context}.${field}`);
            const componentId = endpointRecord["id"];
            const componentKey = typeof componentId === "string" ? componentKeyById.get(componentId) : undefined;
            if (componentKey === undefined) {
                throw new LegacyUpgradeError(
                    `${subject} ${field} belongs to no component in the file`,
                    pointerOfContext(`${context}.${field}.id`)
                );
            }
            return {
                endpointRecord,
                componentKey,
                name: componentNameById.get(componentId as string) ?? "",
                communicationInterfaceId: optionalCommunicationInterfaceId(
                    endpointRecord,
                    `${subject} ${field}`,
                    `${context}.${field}`
                ),
            };
        };
        const from = endpoint("from");
        const to = endpoint("to");
        const connectionCommunicationInterfaceId = optionalCommunicationInterfaceId(record, subject, context);
        const waypoints = record["waypoints"];
        if (
            waypoints !== undefined &&
            !(Array.isArray(waypoints) && Array.from(waypoints).every((value) => typeof value === "number"))
        ) {
            throw new LegacyUpgradeError(
                `${subject} waypoints must be a list of numbers`,
                pointerOfContext(`${context}.waypoints`)
            );
        }
        // A connection to a communication interface its component lacks is dropped. So is one whose only communication
        // interface is stored on the connection itself and belongs to neither endpoint's component; once an endpoint
        // names its own, a stale one on the connection is ignored, like the export does. 1.x connections own no points
        // of attack, so no communication interface, point of attack or threat goes with it.
        if (
            isForeignCommunicationInterface(from.componentKey, from.communicationInterfaceId) ||
            isForeignCommunicationInterface(to.componentKey, to.communicationInterfaceId) ||
            (from.communicationInterfaceId === undefined &&
                to.communicationInterfaceId === undefined &&
                connectionCommunicationInterfaceId !== undefined &&
                !owns(from.componentKey, connectionCommunicationInterfaceId) &&
                !owns(to.componentKey, connectionCommunicationInterfaceId))
        ) {
            return [];
        }
        // Older connections stored one communication interface on the connection itself. Like the export, it goes to
        // whichever endpoint's component owns it (source first), unless that endpoint names its own.
        const connectionEnds = {
            from: { component: from.componentKey, communicationInterface: from.communicationInterfaceId },
            to: { component: to.componentKey, communicationInterface: to.communicationInterfaceId },
        };
        if (connectionCommunicationInterfaceId !== undefined) {
            const end = connectionInterfaceEnd(connectionEnds, connectionCommunicationInterfaceId, owns);
            if (end !== undefined) {
                connectionEnds[end].communicationInterface = connectionCommunicationInterfaceId;
            }
        }
        const fromCommunicationInterfaceId = connectionEnds.from.communicationInterface;
        const toCommunicationInterfaceId = connectionEnds.to.communicationInterface;
        const connection: ProjectFileV1Connection = {
            id: connectionId,
            name: optionalText(record["name"], subject, "name", context) ?? defaultConnectionName(from.name, to.name),
            from: { component: from.componentKey, anchor: passThrough(from.endpointRecord["anchor"]) },
            to: { component: to.componentKey, anchor: passThrough(to.endpointRecord["anchor"]) },
            waypoints: waypoints === undefined ? [] : passThrough(waypoints),
            pinned: optionalBoolean(record["pinned"], subject, "pinned", context) ?? false,
        };
        if (fromCommunicationInterfaceId !== undefined) {
            connection.from.communicationInterface = fromCommunicationInterfaceId;
        }
        if (toCommunicationInterfaceId !== undefined) {
            connection.to.communicationInterface = toCommunicationInterfaceId;
        }
        return [connection];
    });
}

function upgradeAnnotation({ projectId: _projectId, ...annotation }: LegacyRecord): ProjectFileV1Annotation {
    return passThrough(cleanLegacyAnnotation(annotation));
}

/** Upgrades the stored editor system plus the component types its components refer to. */
export function upgradeLegacyV3System(
    systemData: unknown,
    componentTypeEntries: LegacyEntry[],
    assetKeyByOldId: Map<number, string>,
    threatenedPointOfAttackIds: Set<string>
): UpgradedLegacyV3System {
    const symbolByType = new Map<string, string>();
    const componentTypes = upgradeComponentTypes(componentTypeEntries, symbolByType);
    if (systemData === undefined || systemData === null) {
        return {
            componentTypes,
            components: [],
            communicationInterfaces: [],
            pointsOfAttack: [],
            connections: [],
            annotations: [],
        };
    }
    const data = requireRecord(systemData, "system.data");
    const componentRecords = requireRecords(data["components"], "system.data.components");
    const pointOfAttackRecords = requireRecords(data["pointsOfAttack"], "system.data.pointsOfAttack");
    const connectionPointRecords = optionalRecords(data["connectionPoints"], "system.data.connectionPoints");

    const storedComponentTypeIds = new Set(componentTypeEntries.map(({ oldId }) => oldId));
    const allComponentTypes = [
        ...componentTypeEntries.map(({ oldId }, index) => ({
            oldComponentTypeId: oldId,
            componentType: componentTypes[index]!,
        })),
        ...deletedComponentTypes(componentRecords, pointOfAttackRecords, storedComponentTypeIds, symbolByType),
    ].sort((first, second) => first.oldComponentTypeId - second.oldComponentTypeId);

    const componentKeyById = new Map<string, string>();
    const components = upgradeComponents(componentRecords, symbolByType, componentKeyById);
    const communicationInterfaces = upgradeCommunicationInterfaces(
        componentRecords,
        pointOfAttackRecords,
        connectionPointRecords,
        componentKeyById,
        assetKeyByOldId,
        threatenedPointOfAttackIds
    );
    const communicationInterfaceIdsByComponentKey = new Map<string, Set<string>>();
    for (const communicationInterface of communicationInterfaces) {
        const communicationInterfaceIds =
            communicationInterfaceIdsByComponentKey.get(communicationInterface.component) ?? new Set<string>();
        communicationInterfaceIds.add(communicationInterface.id);
        communicationInterfaceIdsByComponentKey.set(communicationInterface.component, communicationInterfaceIds);
    }
    const connections = upgradeConnections(
        requireRecords(data["connections"], "system.data.connections"),
        componentKeyById,
        new Map(components.map((component) => [component.id, component.name])),
        communicationInterfaceIdsByComponentKey
    );
    return {
        componentTypes: allComponentTypes.map(({ componentType }) => componentType),
        components,
        communicationInterfaces,
        ...upgradePointsOfAttack(
            pointOfAttackRecords,
            componentKeyById,
            new Set(connections.map((connection) => connection.id)),
            threatenedPointOfAttackIds,
            assetKeyByOldId
        ),
        connections,
        annotations: optionalRecords(data["annotations"], "system.data.annotations").map(upgradeAnnotation),
    };
}
