import { IssueCollector, pointerOf, quoteValue, type FormatIssue } from "./issues.js";
import { MAX_REFERENCE_NUMBER } from "./keys.js";
import type { ProjectFileV1 } from "./project/v1.schema.js";
import { walkDocument } from "./walk.js";

// The key patterns allow no leading zero, so the digit count decides unless it equals the limit's; only then is the
// number compared (BigInt, because numbers above 2^53 lose precision as a Number).
function exceedsMaxReference(digits: string): boolean {
    const limitDigits = String(MAX_REFERENCE_NUMBER);
    if (digits.length !== limitDigits.length) {
        return digits.length > limitDigits.length;
    }
    return BigInt(digits) > BigInt(MAX_REFERENCE_NUMBER);
}

function indexByKey<T>(entities: T[], keyOf: (entity: T) => string): Map<string, number> {
    const index = new Map<string, number>();
    entities.forEach((entity, position) => {
        const key = keyOf(entity);
        if (!index.has(key)) {
            index.set(key, position);
        }
    });
    return index;
}

// Reports every string value and object key holding a lone surrogate (not valid UTF-16, so not storable as text), at
// the value's pointer or at the key's own property.
function reportMalformedStrings(file: unknown, collector: IssueCollector): void {
    const message = "contains an invalid Unicode character";
    walkDocument(file, (value, path) => {
        if (typeof value === "string") {
            if (!value.isWellFormed()) {
                collector.report(pointerOf(path), message);
            }
        } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
            for (const key in value) {
                if (!key.isWellFormed()) {
                    collector.report(pointerOf({ parent: path, segment: key }), message);
                }
            }
        }
        return collector.isFull ? "stop" : undefined;
    });
}

/**
 * Checks the cross-entity rules a JSON Schema cannot express, so that a schema-valid file never fails mid-insert.
 * The file must already have passed schema validation. An empty result means the file is consistent. A check that has
 * dropped an issue stops iterating, so a file with millions of issues costs no more memory.
 */
export function checkProjectFileIntegrity(file: ProjectFileV1): { issues: FormatIssue[]; hasMoreIssues: boolean } {
    const collector = new IssueCollector();
    const report = (pointer: string, message: string) => collector.report(pointer, message);
    const done = () => ({ issues: collector.issues, hasMoreIssues: collector.isFull });

    reportMalformedStrings(file, collector);
    if (collector.isFull) {
        return done();
    }

    const reportDuplicateKeys = (collection: string, keys: string[]) => {
        const seen = new Set<string>();
        for (const [position, key] of keys.entries()) {
            if (collector.isFull) {
                return;
            }
            if (seen.has(key)) {
                report(`/${collection}/${position}/key`, `duplicate key ${quoteValue(key)}`);
            }
            seen.add(key);
        }
    };

    reportDuplicateKeys(
        "catalog/threats",
        file.catalog.threats.map((catalogThreat) => catalogThreat.key)
    );
    reportDuplicateKeys(
        "catalog/measures",
        file.catalog.measures.map((catalogMeasure) => catalogMeasure.key)
    );
    reportDuplicateKeys(
        "componentTypes",
        file.componentTypes.map((componentType) => componentType.key)
    );
    reportDuplicateKeys(
        "components",
        file.components.map((component) => component.key)
    );
    reportDuplicateKeys(
        "assets",
        file.assets.map((asset) => asset.key)
    );
    reportDuplicateKeys(
        "genericThreats",
        file.genericThreats.map((genericThreat) => genericThreat.key)
    );
    reportDuplicateKeys(
        "threats",
        file.threats.map((threat) => threat.key)
    );
    reportDuplicateKeys(
        "measures",
        file.measures.map((measure) => measure.key)
    );

    const reportOverflowingKeys = (collection: string, keys: string[]) => {
        for (const [position, key] of keys.entries()) {
            if (collector.isFull) {
                return;
            }
            if (key.match(/[0-9]+/g)?.some(exceedsMaxReference)) {
                report(
                    `/${collection}/${position}/key`,
                    `key ${quoteValue(key)} has a number above ${MAX_REFERENCE_NUMBER}`
                );
            }
        }
    };
    reportOverflowingKeys(
        "components",
        file.components.map((component) => component.key)
    );
    reportOverflowingKeys(
        "assets",
        file.assets.map((asset) => asset.key)
    );
    reportOverflowingKeys(
        "genericThreats",
        file.genericThreats.map((genericThreat) => genericThreat.key)
    );
    reportOverflowingKeys(
        "threats",
        file.threats.map((threat) => threat.key)
    );
    reportOverflowingKeys(
        "measures",
        file.measures.map((measure) => measure.key)
    );

    const seenIds = new Set<string>();
    const checkId = (collection: string, entities: { id: string }[]) => {
        for (const [position, entity] of entities.entries()) {
            if (collector.isFull) {
                return;
            }
            if (seenIds.has(entity.id)) {
                report(`/${collection}/${position}/id`, `duplicate system id ${quoteValue(entity.id)}`);
            }
            seenIds.add(entity.id);
        }
    };
    checkId("components", file.components);
    checkId("communicationInterfaces", file.communicationInterfaces);
    checkId("pointsOfAttack", file.pointsOfAttack);
    checkId("pointsOfAttackOnConnections", file.pointsOfAttackOnConnections ?? []);
    checkId("connections", file.connections);
    checkId("annotations", file.annotations);
    if (collector.isFull) {
        return done();
    }

    const componentTypes = indexByKey(file.componentTypes, (componentType) => componentType.key);
    const componentPositionByKey = indexByKey(file.components, (component) => component.key);
    const assetPositionByKey = indexByKey(file.assets, (asset) => asset.key);
    const communicationInterfaces = indexByKey(
        file.communicationInterfaces,
        (communicationInterface) => communicationInterface.id
    );
    const pointsOfAttack = indexByKey(file.pointsOfAttack, (pointOfAttack) => pointOfAttack.id);
    const pointsOfAttackOnConnections = indexByKey(
        file.pointsOfAttackOnConnections ?? [],
        (pointOfAttack) => pointOfAttack.id
    );
    const connectionIds = new Set(file.connections.map((connection) => connection.id));
    const catalogThreats = indexByKey(file.catalog.threats, (catalogThreat) => catalogThreat.key);
    const catalogMeasures = indexByKey(file.catalog.measures, (catalogMeasure) => catalogMeasure.key);
    const genericThreats = indexByKey(file.genericThreats, (genericThreat) => genericThreat.key);
    const threatPositionByKey = indexByKey(file.threats, (threat) => threat.key);
    const measures = indexByKey(file.measures, (measure) => measure.key);

    const checkComponent = (pointer: string, key: string) => {
        if (!componentPositionByKey.has(key)) {
            report(pointer, `references unknown component ${quoteValue(key)}`);
        }
    };
    const checkAssets = (pointer: string, keys: string[]) => {
        const seen = new Set<string>();
        for (const [position, key] of keys.entries()) {
            if (collector.isFull) {
                return;
            }
            if (!assetPositionByKey.has(key)) {
                report(`${pointer}/${position}`, `references unknown asset ${quoteValue(key)}`);
            } else if (seen.has(key)) {
                report(`${pointer}/${position}`, `lists asset ${quoteValue(key)} more than once`);
            }
            seen.add(key);
        }
    };

    for (const [position, component] of file.components.entries()) {
        if (collector.isFull) {
            return done();
        }
        if (component.type.startsWith("TYPE-") && !componentTypes.has(component.type)) {
            report(`/components/${position}/type`, `references unknown component type ${quoteValue(component.type)}`);
        }
    }
    for (const [position, communicationInterface] of file.communicationInterfaces.entries()) {
        if (collector.isFull) {
            return done();
        }
        checkComponent(`/communicationInterfaces/${position}/component`, communicationInterface.component);
        checkAssets(`/communicationInterfaces/${position}/assets`, communicationInterface.assets);
    }
    for (const [position, pointOfAttack] of file.pointsOfAttack.entries()) {
        if (collector.isFull) {
            return done();
        }
        checkComponent(`/pointsOfAttack/${position}/component`, pointOfAttack.component);
        checkAssets(`/pointsOfAttack/${position}/assets`, pointOfAttack.assets);
    }
    for (const [position, pointOfAttack] of (file.pointsOfAttackOnConnections ?? []).entries()) {
        if (collector.isFull) {
            return done();
        }
        if (!connectionIds.has(pointOfAttack.connection)) {
            report(
                `/pointsOfAttackOnConnections/${position}/connection`,
                `references unknown connection ${quoteValue(pointOfAttack.connection)}`
            );
        }
        checkAssets(`/pointsOfAttackOnConnections/${position}/assets`, pointOfAttack.assets);
    }
    const seenPointOfAttackTypes = new Set<string>();
    for (const [position, pointOfAttack] of file.pointsOfAttack.entries()) {
        if (collector.isFull) {
            return done();
        }
        const combination = JSON.stringify([pointOfAttack.component, pointOfAttack.type]);
        if (seenPointOfAttackTypes.has(combination)) {
            report(
                `/pointsOfAttack/${position}`,
                `component ${quoteValue(pointOfAttack.component)} already has a point of attack of type ${pointOfAttack.type}`
            );
        }
        seenPointOfAttackTypes.add(combination);
    }
    for (const [position, connection] of file.connections.entries()) {
        if (collector.isFull) {
            return done();
        }
        for (const side of ["from", "to"] as const) {
            const endpoint = connection[side];
            const pointer = `/connections/${position}/${side}`;
            checkComponent(`${pointer}/component`, endpoint.component);
            const communicationInterfaceId = endpoint.communicationInterface;
            if (communicationInterfaceId === undefined) {
                continue;
            }
            const communicationInterfacePosition = communicationInterfaces.get(communicationInterfaceId);
            if (communicationInterfacePosition === undefined) {
                report(
                    `${pointer}/communicationInterface`,
                    `references unknown communication interface ${quoteValue(communicationInterfaceId)}`
                );
            } else if (file.communicationInterfaces[communicationInterfacePosition]?.component !== endpoint.component) {
                report(
                    `${pointer}/communicationInterface`,
                    `communication interface ${quoteValue(communicationInterfaceId)} does not belong to component ${quoteValue(endpoint.component)}`
                );
            }
        }
        if (connection.from.component === connection.to.component) {
            report(
                `/connections/${position}/from/component`,
                `connects component ${quoteValue(connection.from.component)} to itself`
            );
        }
        if (connection.waypoints.length % 2 !== 0) {
            report(
                `/connections/${position}/waypoints`,
                "has an odd number of values: every waypoint needs an x and a y"
            );
        }
    }

    const seenGenericThreats = new Set<string>();
    for (const [position, genericThreat] of file.genericThreats.entries()) {
        if (collector.isFull) {
            return done();
        }
        const pointer = `/genericThreats/${position}`;
        const catalogPosition = catalogThreats.get(genericThreat.catalogThreat);
        if (catalogPosition === undefined) {
            report(
                `${pointer}/catalogThreat`,
                `references unknown catalog threat ${quoteValue(genericThreat.catalogThreat)}`
            );
        }
        const pointOfAttackPosition = pointsOfAttack.get(genericThreat.pointOfAttack);
        const isCommunicationInterface = communicationInterfaces.has(genericThreat.pointOfAttack);
        const isOnConnection = pointsOfAttackOnConnections.has(genericThreat.pointOfAttack);
        if (pointOfAttackPosition === undefined && !isCommunicationInterface && !isOnConnection) {
            report(
                `${pointer}/pointOfAttack`,
                `references unknown point of attack ${quoteValue(genericThreat.pointOfAttack)}`
            );
        }

        const combination = JSON.stringify([genericThreat.catalogThreat, genericThreat.pointOfAttack]);
        if (seenGenericThreats.has(combination)) {
            report(pointer, "duplicates another generic threat of the same catalog threat and point of attack");
        }
        seenGenericThreats.add(combination);
    }

    for (const [position, threat] of file.threats.entries()) {
        if (collector.isFull) {
            return done();
        }
        if (!genericThreats.has(threat.genericThreat)) {
            report(
                `/threats/${position}/genericThreat`,
                `references unknown generic threat ${quoteValue(threat.genericThreat)}`
            );
        } else if (threat.key.split(".")[0] !== threat.genericThreat) {
            report(
                `/threats/${position}/key`,
                `key ${quoteValue(threat.key)} does not belong to ${quoteValue(threat.genericThreat)}`
            );
        }
    }

    for (const [position, measure] of file.measures.entries()) {
        if (collector.isFull) {
            return done();
        }
        if (measure.catalogMeasure !== null && !catalogMeasures.has(measure.catalogMeasure)) {
            report(
                `/measures/${position}/catalogMeasure`,
                `references unknown catalog measure ${quoteValue(measure.catalogMeasure)}`
            );
        }
    }

    const seenImpacts = new Set<string>();
    for (const [position, impact] of file.measureImpacts.entries()) {
        if (collector.isFull) {
            return done();
        }
        const pointer = `/measureImpacts/${position}`;
        if (!threatPositionByKey.has(impact.threat)) {
            report(`${pointer}/threat`, `references unknown threat ${quoteValue(impact.threat)}`);
        }
        if (!measures.has(impact.measure)) {
            report(`${pointer}/measure`, `references unknown measure ${quoteValue(impact.measure)}`);
        }
        const combination = JSON.stringify([impact.threat, impact.measure]);
        if (seenImpacts.has(combination)) {
            report(pointer, "duplicates another impact of the same threat and measure");
        }
        seenImpacts.add(combination);
        if (impact.impactsProbability && impact.probability === null) {
            report(`${pointer}/probability`, "must be set when the measure impacts probability");
        }
        if (impact.impactsDamage && impact.damage === null) {
            report(`${pointer}/damage`, "must be set when the measure impacts damage");
        }
    }

    for (const [position, componentType] of file.componentTypes.entries()) {
        if (collector.isFull) {
            return done();
        }
        if (componentType.symbol !== undefined && componentType.standardIcon !== undefined) {
            report(`/componentTypes/${position}`, "must not have both symbol and standardIcon");
        }
    }

    if (file.project.lineOfToleranceGreen > file.project.lineOfToleranceRed) {
        report(
            "/project/lineOfToleranceGreen",
            `must not be above lineOfToleranceRed (${file.project.lineOfToleranceGreen} > ${file.project.lineOfToleranceRed})`
        );
    }

    return done();
}
