/**
 * Module that builds the Project File (format version 1) of a stored project.
 */
import { asc, eq, inArray } from "drizzle-orm";
import {
    checkProjectFileIntegrity,
    cleanLegacyAnnotation,
    compileProjectFileV1,
    customComponentTypePointsOfAttack,
    defaultConnectionName,
    deletedComponentType,
    byThreatThenMeasure,
    connectionInterfaceEnd,
    IMAGE_DATA_URL_PATTERN,
    isRecord,
    isStandardComponentType,
    nonEmptyString,
    normalizeSymbol,
    ownComponentSymbol,
    pointOfAttackTypesByDeletedTypeId,
    PROJECT_SCHEMA_ID,
    schemaErrorsToIssues,
    STANDARD_ICON_DATA_URLS,
    toKey,
    toThreatKey,
    uniqueAssetKeys,
    type ProjectFileV1,
    type ProjectFileV1Annotation,
    type ProjectFileV1CommunicationInterface,
    type ProjectFileV1Component,
    type ProjectFileV1ComponentType,
    type ProjectFileV1Connection,
    type ProjectFileV1PointOfAttack,
    type ProjectFileV1PointOfAttackOnConnection,
} from "@repo/project-format";
import { APP_VERSION } from "#config/config.js";
import { db, TransactionType } from "#db/index.js";
import {
    assets,
    CatalogMeasure,
    catalogMeasures,
    catalogs,
    CatalogThreat,
    catalogThreats,
    ComponentType,
    componentTypes,
    genericThreats,
    measureImpacts,
    measures,
    projects,
    systems,
    threats,
} from "#db/schema.js";
import { NotFoundError } from "#errors/not-found.error.js";
import { ProjectExportError } from "#errors/project-export.error.js";
import { Logger } from "#logging/index.js";
import { getCatalogsByUserId } from "#services/catalogs.service.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { Annotation, Component, Connection, ConnectionPoint, PointOfAttack, SystemData } from "#types/system.types.js";

type ProjectFileSystem = Pick<
    ProjectFileV1,
    | "components"
    | "communicationInterfaces"
    | "pointsOfAttack"
    | "pointsOfAttackOnConnections"
    | "connections"
    | "annotations"
>;

const projectFileValidator = compileProjectFileV1();

// A stored standard icon path becomes the standard icon; any other path names an image ThreatSea does not ship, so
// only an uploaded image or a standard icon is written.
function importableSymbol(storedSymbol: unknown): string | undefined {
    const symbol = nonEmptyString(storedSymbol);
    if (symbol === undefined) {
        return undefined;
    }
    const normalizedSymbol = normalizeSymbol(symbol);
    return IMAGE_DATA_URL_PATTERN.test(normalizedSymbol) ? normalizedSymbol : undefined;
}

function keyFromMap<Identifier>(
    keys: Map<Identifier, string>,
    identifier: Identifier | null,
    description: string
): string {
    const key = identifier === null ? undefined : keys.get(identifier);
    if (key === undefined) {
        throw exportError(`Cannot export ${description} "${String(identifier)}": it has no exported counterpart`);
    }
    return key;
}

function isOptionalString(value: unknown): boolean {
    return value === undefined || value === null || typeof value === "string";
}

function storedList(data: Record<string, unknown>, property: string): Record<string, unknown>[] {
    const list = data[property] ?? [];
    if (!Array.isArray(list)) {
        throw exportError(`Cannot export the system: its ${property} are not a list`);
    }
    list.forEach((entry: unknown, index) => {
        if (!isRecord(entry) || typeof entry["id"] !== "string") {
            throw exportError(`Cannot export the system: entry ${index} of its ${property} has no string id`);
        }
    });
    return list as Record<string, unknown>[];
}

function validateComponent(component: Record<string, unknown>): void {
    if (typeof component["type"] !== "string" && typeof component["type"] !== "number") {
        throw exportError(`Cannot export component "${component["id"]}": its type is neither a name nor an id`);
    }
    const communicationInterfaces = component["communicationInterfaces"] ?? [];
    if (
        !Array.isArray(communicationInterfaces) ||
        !communicationInterfaces.every((entry) => isRecord(entry) && typeof entry["id"] === "string")
    ) {
        throw exportError(
            `Cannot export component "${component["id"]}": its communication interfaces are not a list of entries with a string id`
        );
    }
}

function validateConnection(connection: Record<string, unknown>): void {
    for (const endpointName of ["from", "to"]) {
        const endpoint = connection[endpointName];
        if (!isRecord(endpoint) || typeof endpoint["id"] !== "string") {
            throw exportError(
                `Cannot export connection "${connection["id"]}": its ${endpointName} endpoint has no component id`
            );
        }
    }
}

function validatePointOfAttack(pointOfAttack: Record<string, unknown>): void {
    if (
        typeof pointOfAttack["type"] !== "string" ||
        !isOptionalString(pointOfAttack["componentId"]) ||
        !isOptionalString(pointOfAttack["connectionId"])
    ) {
        throw exportError(
            `Cannot export point of attack "${pointOfAttack["id"]}": its type, component id or connection id is malformed`
        );
    }
}

/**
 * Checks the shapes the exporter reads; the system save does not validate them, so a malformed stored system fails as a
 * project export error rather than a TypeError.
 */
function normalizeSystem(data: unknown): SystemData {
    if (data === null || data === undefined) {
        return {
            components: [],
            pointsOfAttack: [],
            connections: [],
            connectionPoints: [],
            annotations: [],
            lastAutoSaveDate: "",
        };
    }
    if (!isRecord(data)) {
        throw exportError("Cannot export the system: it is not an object");
    }
    const components = storedList(data, "components");
    components.forEach(validateComponent);
    const pointsOfAttack = storedList(data, "pointsOfAttack");
    pointsOfAttack.forEach(validatePointOfAttack);
    const connections = storedList(data, "connections");
    connections.forEach(validateConnection);
    const annotations = data["annotations"] ?? [];
    if (!Array.isArray(annotations) || !annotations.every(isRecord)) {
        throw exportError("Cannot export the system: its annotations are not a list of objects");
    }
    return {
        components: components as unknown as Component[],
        pointsOfAttack: pointsOfAttack as unknown as PointOfAttack[],
        connections: connections as unknown as Connection[],
        connectionPoints: storedList(data, "connectionPoints") as unknown as ConnectionPoint[],
        annotations: annotations as unknown as Annotation[],
        lastAutoSaveDate: typeof data["lastAutoSaveDate"] === "string" ? data["lastAutoSaveDate"] : "",
    };
}

type ComponentTypeSource =
    | { kind: "stored"; id: number; row: ComponentType }
    | { kind: "deleted"; id: number; components: Component[] };

function exportComponentTypes(componentTypeRows: ComponentType[], system: SystemData) {
    const storedIds = new Set(componentTypeRows.map((row) => row.id));
    const componentsByDeletedTypeId = new Map<number, Component[]>();
    for (const component of system.components) {
        if (typeof component.type === "number" && !storedIds.has(component.type)) {
            const typeComponents = componentsByDeletedTypeId.get(component.type) ?? [];
            componentsByDeletedTypeId.set(component.type, typeComponents);
            typeComponents.push(component);
        }
    }
    const sources: ComponentTypeSource[] = [
        ...componentTypeRows.map((row): ComponentTypeSource => ({ kind: "stored", id: row.id, row })),
        ...[...componentsByDeletedTypeId].map(([componentTypeId, components]): ComponentTypeSource => ({
            kind: "deleted",
            id: componentTypeId,
            components,
        })),
    ].sort((first, second) => first.id - second.id);

    const deletedTypePointsOfAttack = pointOfAttackTypesByDeletedTypeId(
        system.components.flatMap((component) =>
            typeof component.type === "number" ? [{ id: component.id, typeId: component.type }] : []
        ),
        system.pointsOfAttack,
        new Set(componentsByDeletedTypeId.keys())
    );

    const keyById = new Map<number, string>();
    const symbolByKey = new Map<string, string>();
    const exported = sources.map((source, index): ProjectFileV1ComponentType => {
        const key = `TYPE-${index + 1}`;
        keyById.set(source.id, key);
        if (source.kind === "deleted") {
            const storedSymbol = nonEmptyString(source.components[0]?.symbol);
            const deletedTypeSymbol = storedSymbol === undefined ? undefined : normalizeSymbol(storedSymbol);
            const componentType = deletedComponentType(
                key,
                deletedTypePointsOfAttack.get(source.id) ?? [],
                deletedTypeSymbol
            );
            if (componentType.symbol !== undefined) {
                symbolByKey.set(key, componentType.symbol);
            }
            return componentType;
        }
        const componentType: ProjectFileV1ComponentType = {
            key,
            name: source.row.name,
            // Rows written before the API refused them may list communication interfaces or a type twice.
            pointsOfAttack: customComponentTypePointsOfAttack(source.row.pointsOfAttack),
        };
        const symbol = importableSymbol(source.row.symbol);
        if (symbol !== undefined) {
            componentType.symbol = symbol;
            symbolByKey.set(key, symbol);
        }
        if (source.row.standardIcon !== null) {
            componentType.standardIcon = source.row.standardIcon;
            symbolByKey.set(key, STANDARD_ICON_DATA_URLS[source.row.standardIcon]);
        }
        return componentType;
    });
    return { componentTypes: exported, componentTypeKeyById: keyById, symbolByComponentTypeKey: symbolByKey };
}

function exportComponents(
    components: Component[],
    componentTypeKeyById: Map<number, string>,
    symbolByComponentTypeKey: Map<string, string>
): ProjectFileV1Component[] {
    return [...components]
        .sort((first, second) => (first.number ?? 0) - (second.number ?? 0))
        .map((component): ProjectFileV1Component => {
            if (component.number === undefined) {
                throw exportError(`Cannot export component "${component.id}": it has no reference number`);
            }
            const type =
                typeof component.type === "number"
                    ? keyFromMap(componentTypeKeyById, component.type, "component type")
                    : component.type;
            const exported: ProjectFileV1Component = {
                key: toKey("C", component.number),
                id: component.id,
                name: component.name,
                type,
                x: component.x,
                y: component.y,
            };
            if (typeof component.description === "string") {
                exported.description = component.description;
            }
            const typeSymbol = isStandardComponentType(type)
                ? STANDARD_ICON_DATA_URLS[type]
                : symbolByComponentTypeKey.get(type);
            const symbol = ownComponentSymbol(nonEmptyString(component.symbol), typeSymbol);
            if (symbol !== undefined) {
                exported.symbol = symbol;
            }
            return exported;
        });
}

function exportAssetKeys(assetIds: unknown, assetKeyById: Map<number, string>): string[] {
    if (!Array.isArray(assetIds)) {
        return [];
    }
    // A deleted asset can stay in the diagram until the next save, so unknown ids are dropped.
    return uniqueAssetKeys(
        assetIds.filter((assetId): assetId is number | null => typeof assetId === "number" || assetId === null),
        assetKeyById
    );
}

function exportCommunicationInterfaces(
    data: SystemData,
    componentKeyById: Map<string, string>,
    assetKeyById: Map<number, string>
): ProjectFileV1CommunicationInterface[] {
    const communicationInterfacePointsOfAttack = new Map(
        data.pointsOfAttack
            .filter((pointOfAttack) => pointOfAttack.type === POINTS_OF_ATTACK.COMMUNICATION_INTERFACES)
            .map((pointOfAttack) => [pointOfAttack.id, pointOfAttack])
    );
    const connectionPointNameById = new Map(
        data.connectionPoints.map((connectionPoint) => [connectionPoint.id, connectionPoint.name])
    );
    // Only the communication interfaces of components are exported. A communication interface point of attack that none
    // of them has is marked as dropped by exportPointsOfAttack, and buildProjectFile leaves out its generic threats,
    // threats and the measure impacts on those.
    const exported = data.components.flatMap((component) =>
        (component.communicationInterfaces ?? []).map((communicationInterface): ProjectFileV1CommunicationInterface => {
            const pointOfAttack = communicationInterfacePointsOfAttack.get(communicationInterface.id);
            return {
                id: communicationInterface.id,
                component: keyFromMap(componentKeyById, component.id, "the component of communication interface"),
                // The order of the legacy upgrade: the first non-empty name wins.
                name:
                    nonEmptyString(connectionPointNameById.get(communicationInterface.id)) ??
                    nonEmptyString(pointOfAttack?.name) ??
                    nonEmptyString(communicationInterface.name) ??
                    "",
                icon: typeof communicationInterface.icon === "string" ? communicationInterface.icon : null,
                assets: exportAssetKeys(pointOfAttack?.assets, assetKeyById),
            };
        })
    );
    // Reference order, so the file is the same after a round trip. Insertion order is the stored position within a
    // component, and the sort is stable.
    const referenceNumberByComponentKey = new Map(
        data.components.map((component) => [componentKeyById.get(component.id), component.number ?? 0])
    );
    // A communication interface stored twice is exported once, at its first position with its last entry.
    return [
        ...new Map(
            exported.map((communicationInterface) => [communicationInterface.id, communicationInterface])
        ).values(),
    ].sort(
        (first, second) =>
            (referenceNumberByComponentKey.get(first.component) ?? 0) -
            (referenceNumberByComponentKey.get(second.component) ?? 0)
    );
}

function exportPointsOfAttack(
    data: SystemData,
    componentKeyById: Map<string, string>,
    assetKeyById: Map<number, string>,
    exportedCommunicationInterfaceIds: Set<string>,
    connectionIds: Set<string>,
    threatenedPointOfAttackIds: Set<string>
): Pick<ProjectFileSystem, "pointsOfAttack" | "pointsOfAttackOnConnections"> & {
    droppedPointOfAttackIds: Set<string>;
} {
    const droppedPointOfAttackIds = new Set<string>();
    const pointsOfAttackOnConnections: ProjectFileV1PointOfAttackOnConnection[] = [];
    const pointsOfAttack = data.pointsOfAttack.flatMap((pointOfAttack): ProjectFileV1PointOfAttack[] => {
        // A communication interface is exported as such, never as a point of attack. When no component has that
        // communication interface any more the file cannot name it: its point of attack is left out when no threat
        // uses it, and the export fails when one does rather than losing those threats silently.
        if (pointOfAttack.type === POINTS_OF_ATTACK.COMMUNICATION_INTERFACES) {
            if (!exportedCommunicationInterfaceIds.has(pointOfAttack.id)) {
                if (threatenedPointOfAttackIds.has(pointOfAttack.id)) {
                    throw exportError(
                        `Cannot export point of attack "${pointOfAttack.id}": its communication interface no longer ` +
                            "exists and it has threats"
                    );
                }
                droppedPointOfAttackIds.add(pointOfAttack.id);
            }
            return [];
        }
        const type = pointOfAttack.type as ProjectFileV1PointOfAttack["type"];
        const componentKey =
            pointOfAttack.componentId === null ? undefined : componentKeyById.get(pointOfAttack.componentId);
        if (componentKey !== undefined) {
            return [
                {
                    id: pointOfAttack.id,
                    component: componentKey,
                    type,
                    assets: exportAssetKeys(pointOfAttack.assets, assetKeyById),
                },
            ];
        }
        // Systems made before 1.0 kept points of attack on connections. A communication infrastructure one on an
        // existing connection is kept as it is; any other one that no threat uses is left out with its generic threats,
        // and one with threats fails the export rather than losing those threats silently.
        if (
            pointOfAttack.type === POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE &&
            pointOfAttack.connectionId !== null &&
            connectionIds.has(pointOfAttack.connectionId)
        ) {
            pointsOfAttackOnConnections.push({
                id: pointOfAttack.id,
                connection: pointOfAttack.connectionId,
                assets: exportAssetKeys(pointOfAttack.assets, assetKeyById),
            });
            return [];
        }
        if (nonEmptyString(pointOfAttack.connectionId) !== undefined) {
            if (!threatenedPointOfAttackIds.has(pointOfAttack.id)) {
                droppedPointOfAttackIds.add(pointOfAttack.id);
                return [];
            }
            throw exportError(
                `Cannot export point of attack "${pointOfAttack.id}": it belongs to connection ` +
                    `"${pointOfAttack.connectionId}" and has threats`
            );
        }
        throw exportError(`Cannot export point of attack "${pointOfAttack.id}": it belongs to no component`);
    });
    return pointsOfAttackOnConnections.length === 0
        ? { pointsOfAttack, droppedPointOfAttackIds }
        : { pointsOfAttack, pointsOfAttackOnConnections, droppedPointOfAttackIds };
}

function exportConnections(
    connections: Connection[],
    componentNameById: Map<string, string>,
    componentKeyById: Map<string, string>,
    communicationInterfaceComponentKeyById: Map<string, string>
): ProjectFileV1Connection[] {
    return connections.map((connection): ProjectFileV1Connection => {
        const exported: ProjectFileV1Connection = {
            id: connection.id,
            name:
                typeof connection.name === "string"
                    ? connection.name
                    : defaultConnectionName(
                          componentNameById.get(connection.from.id) ?? "",
                          componentNameById.get(connection.to.id) ?? ""
                      ),
            from: {
                component: keyFromMap(componentKeyById, connection.from.id, "the from component of a connection"),
                anchor: connection.from.anchor,
            },
            to: {
                component: keyFromMap(componentKeyById, connection.to.id, "the to component of a connection"),
                anchor: connection.to.anchor,
            },
            waypoints: Array.isArray(connection.waypoints) ? connection.waypoints : [],
            pinned: connection.pinned === true,
        };
        // Deleting a communication interface leaves its id on connections, so only a communication interface of the endpoint's own component is kept.
        const ownCommunicationInterfaceId = (communicationInterfaceId: unknown, componentKey: string) => {
            const ownId = nonEmptyString(communicationInterfaceId);
            return ownId !== undefined && communicationInterfaceComponentKeyById.get(ownId) === componentKey
                ? ownId
                : undefined;
        };
        const fromCommunicationInterfaceId = ownCommunicationInterfaceId(
            connection.from.communicationInterfaceId,
            exported.from.component
        );
        if (fromCommunicationInterfaceId !== undefined) {
            exported.from.communicationInterface = fromCommunicationInterfaceId;
        }
        const toCommunicationInterfaceId = ownCommunicationInterfaceId(
            connection.to.communicationInterfaceId,
            exported.to.component
        );
        if (toCommunicationInterfaceId !== undefined) {
            exported.to.communicationInterface = toCommunicationInterfaceId;
        }
        // Older rows stored one communication interface per connection; it belongs to whichever endpoint's component owns it.
        const legacyCommunicationInterfaceId = nonEmptyString(connection.communicationInterfaceId);
        if (legacyCommunicationInterfaceId !== undefined) {
            const end = connectionInterfaceEnd(
                exported,
                legacyCommunicationInterfaceId,
                (componentKey, communicationInterfaceId) =>
                    communicationInterfaceComponentKeyById.get(communicationInterfaceId) === componentKey
            );
            if (end !== undefined) {
                exported[end].communicationInterface = legacyCommunicationInterfaceId;
            }
        }
        return exported;
    });
}

function exportSystem(
    system: SystemData,
    componentTypeKeyById: Map<number, string>,
    symbolByComponentTypeKey: Map<string, string>,
    assetKeyById: Map<number, string>,
    threatenedPointOfAttackIds: Set<string>
): ProjectFileSystem & { droppedPointOfAttackIds: Set<string> } {
    const components = exportComponents(system.components, componentTypeKeyById, symbolByComponentTypeKey);
    const componentKeyById = new Map(components.map((component) => [component.id, component.key]));
    const communicationInterfaces = exportCommunicationInterfaces(system, componentKeyById, assetKeyById);
    const communicationInterfaceComponentKeyById = new Map(
        communicationInterfaces.map((communicationInterface) => [
            communicationInterface.id,
            communicationInterface.component,
        ])
    );
    const { droppedPointOfAttackIds, ...exportedPointsOfAttack } = exportPointsOfAttack(
        system,
        componentKeyById,
        assetKeyById,
        new Set(communicationInterfaceComponentKeyById.keys()),
        new Set(system.connections.map((connection) => connection.id)),
        threatenedPointOfAttackIds
    );
    return {
        components,
        communicationInterfaces,
        ...exportedPointsOfAttack,
        droppedPointOfAttackIds,
        connections: exportConnections(
            system.connections,
            new Map(components.map((component) => [component.id, component.name])),
            componentKeyById,
            communicationInterfaceComponentKeyById
        ),
        annotations: (system.annotations ?? []).map(
            ({ projectId: _projectId, ...annotation }) =>
                cleanLegacyAnnotation(annotation as Record<string, unknown>) as ProjectFileV1Annotation
        ),
    };
}

// A project keeps the catalog entries it references when it moves to another catalog, so the file appends them.
function foreignCatalogIds(referencedIds: (number | null)[], currentRows: { id: number }[]): number[] {
    const currentIds = new Set(currentRows.map((row) => row.id));
    return [
        ...new Set(
            referencedIds.filter(
                (catalogEntryId): catalogEntryId is number => catalogEntryId !== null && !currentIds.has(catalogEntryId)
            )
        ),
    ];
}

function loadForeignCatalogRows(
    table: typeof catalogThreats,
    ids: number[],
    transaction: TransactionType
): Promise<CatalogThreat[]>;
function loadForeignCatalogRows(
    table: typeof catalogMeasures,
    ids: number[],
    transaction: TransactionType
): Promise<CatalogMeasure[]>;
function loadForeignCatalogRows(
    table: typeof catalogThreats | typeof catalogMeasures,
    ids: number[],
    transaction: TransactionType
): Promise<(CatalogThreat | CatalogMeasure)[]> {
    return (
        transaction
            .select()
            // Safe: drizzle's from() takes no table union, and both tables select the same way; the overloads type the rows.
            .from(table as typeof catalogThreats)
            .where(inArray(table.id, ids))
            .orderBy(asc(table.id))
    );
}

async function loadProjectRows(projectId: number, userId: number, transaction: TransactionType) {
    const [project] = await transaction.select().from(projects).where(eq(projects.id, projectId));
    if (!project) {
        throw new NotFoundError("Project not found");
    }
    const [catalog] = await transaction.select().from(catalogs).where(eq(catalogs.id, project.catalogId));
    if (!catalog) {
        throw new NotFoundError("Catalog not found");
    }
    // The image column is a large data URL the export never reads.
    const [system] = await transaction
        .select({ data: systems.data })
        .from(systems)
        .where(eq(systems.projectId, projectId));
    const currentCatalogThreatRows = await transaction
        .select()
        .from(catalogThreats)
        .where(eq(catalogThreats.catalogId, catalog.id))
        .orderBy(asc(catalogThreats.id));
    const currentCatalogMeasureRows = await transaction
        .select()
        .from(catalogMeasures)
        .where(eq(catalogMeasures.catalogId, catalog.id))
        .orderBy(asc(catalogMeasures.id));
    const genericThreatRows = await transaction
        .select()
        .from(genericThreats)
        .where(eq(genericThreats.projectId, projectId))
        .orderBy(asc(genericThreats.number));
    const measureRows = await transaction
        .select()
        .from(measures)
        .where(eq(measures.projectId, projectId))
        .orderBy(asc(measures.number));
    const accessibleCatalogIds = new Set((await getCatalogsByUserId(userId, transaction)).map(({ id }) => id));
    const foreignCatalogMeasureRows = await loadForeignCatalogRows(
        catalogMeasures,
        foreignCatalogIds(
            measureRows.map((row) => row.catalogMeasureId),
            currentCatalogMeasureRows
        ),
        transaction
    );
    return {
        project,
        catalog,
        system,
        currentCatalogThreatRows,
        // Generic threats dropped with their point of attack may reference some of these; the export leaves those out.
        foreignCatalogThreatRows: await loadForeignCatalogRows(
            catalogThreats,
            foreignCatalogIds(
                genericThreatRows.map((row) => row.catalogThreatId),
                currentCatalogThreatRows
            ),
            transaction
        ),
        currentCatalogMeasureRows,
        // A measure of a catalog the user is no member of stays out of the file, so its measure exports unlinked.
        foreignCatalogMeasureRows: foreignCatalogMeasureRows.filter((row) => accessibleCatalogIds.has(row.catalogId)),
        componentTypeRows: await transaction
            .select()
            .from(componentTypes)
            .where(eq(componentTypes.projectId, projectId))
            .orderBy(asc(componentTypes.id)),
        assetRows: await transaction
            .select()
            .from(assets)
            .where(eq(assets.projectId, projectId))
            .orderBy(asc(assets.number)),
        genericThreatRows,
        threatRows: await transaction
            .select({ threat: threats })
            .from(threats)
            .innerJoin(genericThreats, eq(threats.genericThreatId, genericThreats.id))
            .where(eq(threats.projectId, projectId))
            .orderBy(asc(genericThreats.number), asc(threats.number)),
        measureRows,
        measureImpactRows: await transaction
            .select({ measureImpact: measureImpacts })
            .from(measureImpacts)
            .innerJoin(measures, eq(measureImpacts.measureId, measures.id))
            .where(eq(measures.projectId, projectId)),
    };
}

type CatalogEntryField =
    | "name"
    | "description"
    | "pointOfAttack"
    | "attacker"
    | "probability"
    | "confidentiality"
    | "integrity"
    | "availability";

// Catalog threats and measures share their fields; only a measure may leave the probability open.
function exportCatalogEntry<Row extends CatalogThreat | CatalogMeasure>(
    row: Row,
    key: string
): Pick<Row, CatalogEntryField> & { key: string } {
    return {
        key,
        name: row.name,
        description: row.description,
        pointOfAttack: row.pointOfAttack,
        attacker: row.attacker,
        probability: row.probability,
        confidentiality: row.confidentiality,
        integrity: row.integrity,
        availability: row.availability,
    };
}

function validateProjectFile(file: ProjectFileV1, projectId: number): void {
    // Both sources keep at most MAX_REPORTED_ISSUES issues, so the message stays bounded.
    const issues = projectFileValidator.Check(file)
        ? checkProjectFileIntegrity(file).issues
        : schemaErrorsToIssues(projectFileValidator.Errors(file));
    if (issues.length === 0) {
        return;
    }
    throw exportError(
        `Export of project ${projectId} produced an invalid project file:\n${JSON.stringify(issues, null, 2)}`
    );
}

/**
 * Builds the Project File of a project and checks it against the format's schema and integrity rules.
 *
 * @param {number} projectId - The id of the project.
 * @param {number} userId - The id of the exporting user; catalog measures of catalogs the user is no member of are left out.
 * @param {Date} now - The export time written to the generator block.
 * @returns {Promise<ProjectFileV1>} The Project File.
 * @throws {NotFoundError} If the project does not exist.
 * @throws {ProjectExportError} If the stored project is inconsistent and does not form a valid Project File.
 */
export async function buildProjectFile(projectId: number, userId: number, now: Date): Promise<ProjectFileV1> {
    // One snapshot, so a concurrent edit cannot leave the file pointing at rows read before it.
    const rows = await db.transaction((transaction) => loadProjectRows(projectId, userId, transaction), {
        isolationLevel: "repeatable read",
        accessMode: "read only",
    });

    const catalogMeasureRows = [...rows.currentCatalogMeasureRows, ...rows.foreignCatalogMeasureRows];
    const catalogMeasureKeyById = new Map(catalogMeasureRows.map((row, index) => [row.id, `CAT-M-${index + 1}`]));
    const system = normalizeSystem(rows.system?.data);
    const assetKeyById = new Map(rows.assetRows.map((row) => [row.id, toKey("A", row.number)]));
    const genericThreatById = new Map(rows.genericThreatRows.map((row) => [row.id, row]));
    const {
        componentTypes: exportedComponentTypes,
        componentTypeKeyById,
        symbolByComponentTypeKey,
    } = exportComponentTypes(rows.componentTypeRows, system);
    const { droppedPointOfAttackIds, ...exportedSystem } = exportSystem(
        system,
        componentTypeKeyById,
        symbolByComponentTypeKey,
        assetKeyById,
        new Set(rows.threatRows.map(({ threat }) => genericThreatById.get(threat.genericThreatId)!.pointOfAttackId))
    );
    // A dropped point of attack takes its generic threats, their threats and the measure impacts on those with it.
    const genericThreatRows = rows.genericThreatRows.filter((row) => !droppedPointOfAttackIds.has(row.pointOfAttackId));
    const droppedThreatIds = new Set(
        rows.threatRows
            .map(({ threat }) => threat)
            .filter((threat) =>
                droppedPointOfAttackIds.has(genericThreatById.get(threat.genericThreatId)!.pointOfAttackId)
            )
            .map((threat) => threat.id)
    );
    const threatRows = rows.threatRows.map(({ threat }) => threat).filter((threat) => !droppedThreatIds.has(threat.id));
    const threatKeyById = new Map(
        threatRows.map((threat) => [
            threat.id,
            toThreatKey(genericThreatById.get(threat.genericThreatId)!.number, threat.number),
        ])
    );
    const threatPositionById = new Map(threatRows.map((threat, position) => [threat.id, position]));
    const measureImpactRows = rows.measureImpactRows
        .map(({ measureImpact }) => measureImpact)
        .filter((measureImpact) => !droppedThreatIds.has(measureImpact.threatId));
    const measureKeyById = new Map(rows.measureRows.map((row) => [row.id, toKey("M", row.number)]));
    const measurePositionById = new Map(rows.measureRows.map((row, position) => [row.id, position]));
    const referencedCatalogThreatIds = new Set(genericThreatRows.map((row) => row.catalogThreatId));
    const catalogThreatRows = [
        ...rows.currentCatalogThreatRows,
        ...rows.foreignCatalogThreatRows.filter((row) => referencedCatalogThreatIds.has(row.id)),
    ];
    const catalogThreatKeyById = new Map(catalogThreatRows.map((row, index) => [row.id, `CAT-T-${index + 1}`]));

    const file: ProjectFileV1 = {
        $schema: PROJECT_SCHEMA_ID,
        generator: {
            name: "ThreatSea",
            ...(APP_VERSION === undefined ? {} : { version: APP_VERSION }),
            exportedAt: now.toISOString(),
        },
        project: {
            name: rows.project.name,
            description: rows.project.description,
            confidentialityLevel: rows.project.confidentialityLevel,
            lineOfToleranceGreen: rows.project.lineOfToleranceGreen as ProjectFileV1["project"]["lineOfToleranceGreen"],
            lineOfToleranceRed: rows.project.lineOfToleranceRed as ProjectFileV1["project"]["lineOfToleranceRed"],
        },
        catalog: {
            name: rows.catalog.name,
            language: rows.catalog.language,
            threats: catalogThreatRows.map((row) => exportCatalogEntry(row, catalogThreatKeyById.get(row.id)!)),
            measures: catalogMeasureRows.map((row) => exportCatalogEntry(row, catalogMeasureKeyById.get(row.id)!)),
        },
        componentTypes: exportedComponentTypes,
        ...exportedSystem,
        assets: rows.assetRows.map((row) => ({
            key: assetKeyById.get(row.id)!,
            name: row.name,
            description: row.description,
            confidentiality: row.confidentiality,
            integrity: row.integrity,
            availability: row.availability,
            confidentialityJustification: row.confidentialityJustification,
            integrityJustification: row.integrityJustification,
            availabilityJustification: row.availabilityJustification,
        })),
        genericThreats: genericThreatRows.map((row) => ({
            key: toKey("T", row.number),
            catalogThreat: keyFromMap(catalogThreatKeyById, row.catalogThreatId, "catalog threat"),
            pointOfAttack: row.pointOfAttackId,
            name: row.name,
            description: row.description,
            attacker: row.attacker,
        })),
        threats: threatRows.map((threat) => ({
            key: threatKeyById.get(threat.id)!,
            genericThreat: toKey("T", genericThreatById.get(threat.genericThreatId)!.number),
            name: threat.name,
            description: threat.description,
            probability: threat.probability,
            confidentiality: threat.confidentiality,
            integrity: threat.integrity,
            availability: threat.availability,
            status: threat.status,
        })),
        measures: rows.measureRows.map((row) => ({
            key: measureKeyById.get(row.id)!,
            catalogMeasure:
                row.catalogMeasureId === null ? null : (catalogMeasureKeyById.get(row.catalogMeasureId) ?? null),
            name: row.name,
            description: row.description,
            scheduledAt: row.scheduledAt,
        })),
        measureImpacts: measureImpactRows
            .sort(
                byThreatThenMeasure(
                    (measureImpact) => threatPositionById.get(measureImpact.threatId)!,
                    (measureImpact) => measurePositionById.get(measureImpact.measureId)!
                )
            )
            .map((measureImpact) => ({
                threat: keyFromMap(threatKeyById, measureImpact.threatId, "the threat of a measure impact"),
                measure: measureKeyById.get(measureImpact.measureId)!,
                description: measureImpact.description,
                setsOutOfScope: measureImpact.setsOutOfScope,
                impactsProbability: measureImpact.impactsProbability,
                impactsDamage: measureImpact.impactsDamage,
                probability: measureImpact.probability,
                damage: measureImpact.damage,
            })),
    };

    validateProjectFile(file, projectId);
    return file;
}

/**
 * Logs what is inconsistent and creates the error that carries the log id.
 *
 * @param {string} detail - What is inconsistent; logged, never sent to the client.
 * @returns {ProjectExportError} The error to throw.
 */
function exportError(detail: string): ProjectExportError {
    return new ProjectExportError(Logger.errorWithId(detail));
}
