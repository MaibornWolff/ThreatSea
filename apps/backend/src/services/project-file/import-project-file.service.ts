/**
 * Module that turns a validated Project File into a new project.
 *
 * Rows are inserted with the References of the file instead of going through the allocating create functions,
 * and the counters are moved past them at the end.
 */
import { numberOfKey, toKey, toThreatKey, type ProjectFileV1 } from "@repo/project-format";
import { SYSTEM_SAVE_LIMIT_BYTES } from "#config/config.js";
import { db } from "#db/index.js";
import { assets, componentTypes, genericThreats, measureImpacts, measures, threats } from "#db/schema.js";
import { SystemTooLargeError } from "#errors/system-too-large.error.js";
import { continueReferenceCountersAfterImport } from "#services/project-references.service.js";
import { insertInChunks } from "#utils/insert-in-chunks.js";
import { createProject } from "#services/projects.service.js";
import { createEmptySystem, updateSystem } from "#services/system.service.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { STANDARD_ICONS } from "#types/standard-icons.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { buildSystemData } from "#services/project-file/build-system-data.service.js";
import { resolveCatalog } from "#services/project-file/resolve-catalog.service.js";

function rowIdsByKey(prefix: "A" | "M", rows: { id: number; number: number }[]): Map<string, number> {
    return new Map(rows.map((row) => [toKey(prefix, row.number), row.id]));
}

/** The point-of-attack type of every point of attack, communication interface and point of attack on a connection, as generic threats and threats store it. */
function pointOfAttackTypeById(file: ProjectFileV1): Map<string, POINTS_OF_ATTACK> {
    return new Map<string, POINTS_OF_ATTACK>([
        ...file.pointsOfAttack.map((pointOfAttack): [string, POINTS_OF_ATTACK] => [
            pointOfAttack.id,
            pointOfAttack.type as POINTS_OF_ATTACK,
        ]),
        ...file.communicationInterfaces.map((communicationInterface): [string, POINTS_OF_ATTACK] => [
            communicationInterface.id,
            POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
        ]),
        ...(file.pointsOfAttackOnConnections ?? []).map((pointOfAttack): [string, POINTS_OF_ATTACK] => [
            pointOfAttack.id,
            POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
        ]),
    ]);
}

/**
 * Creates a project from a Project File, owned by the importing user, in one transaction.
 *
 * @param {ProjectFileV1} file - A Project File that passed schema and integrity validation.
 * @param {number} userId - The id of the importing user.
 * @param {Date} now - The import time.
 * @param {number} [chosenCatalogId] - The catalog the user chose with `?catalogId=`, already checked to be accessible.
 * @returns {Promise<number>} The id of the new project.
 * @throws {SystemTooLargeError} When the rebuilt system exceeds the editor's save limit; nothing is stored then.
 */
export async function importProjectFile(
    file: ProjectFileV1,
    userId: number,
    now: Date = new Date(),
    chosenCatalogId?: number
): Promise<number> {
    return await db.transaction(async (transaction) => {
        const { catalogId, catalogThreatIdByKey, catalogMeasureIdByKey } = await resolveCatalog(
            file.catalog,
            file.project.name,
            userId,
            transaction,
            chosenCatalogId
        );

        const { id: projectId } = await createProject(
            userId,
            {
                name: file.project.name,
                description: file.project.description,
                confidentialityLevel: file.project.confidentialityLevel as CONFIDENTIALITY_LEVELS,
                lineOfToleranceGreen: file.project.lineOfToleranceGreen,
                lineOfToleranceRed: file.project.lineOfToleranceRed,
                catalogId,
            },
            transaction
        );

        // PostgreSQL returns the rows of a multi-row INSERT ... VALUES in VALUES order, so the ids map to the keys by position.
        const componentTypeIds = await insertInChunks(
            file.componentTypes.map((componentType) => ({
                name: componentType.name,
                pointsOfAttack: componentType.pointsOfAttack as POINTS_OF_ATTACK[],
                symbol: componentType.symbol ?? null,
                standardIcon: (componentType.standardIcon as STANDARD_ICONS | undefined) ?? null,
                projectId,
            })),
            (chunk) => transaction.insert(componentTypes).values(chunk).returning({ id: componentTypes.id })
        );
        const componentTypeIdByKey = new Map(
            file.componentTypes.map((componentType, index) => [componentType.key, componentTypeIds[index]!.id])
        );

        const assetRows = await insertInChunks(
            file.assets.map(({ key, ...asset }) => ({ ...asset, number: numberOfKey(key), projectId })),
            (chunk) => transaction.insert(assets).values(chunk).returning({ id: assets.id, number: assets.number })
        );
        const assetIdByKey = rowIdsByKey("A", assetRows);

        await createEmptySystem(projectId, transaction);
        const data = buildSystemData(file, projectId, componentTypeIdByKey, assetIdByKey, now);
        // The size of the body the editor would send to save this system.
        if (Buffer.byteLength(JSON.stringify({ data })) > SYSTEM_SAVE_LIMIT_BYTES) {
            throw new SystemTooLargeError();
        }
        await updateSystem(projectId, { data }, transaction);

        const measureRows = await insertInChunks(
            file.measures.map((measure) => ({
                name: measure.name,
                description: measure.description,
                scheduledAt: measure.scheduledAt,
                catalogMeasureId:
                    measure.catalogMeasure === null ? null : catalogMeasureIdByKey.get(measure.catalogMeasure)!,
                number: numberOfKey(measure.key),
                projectId,
            })),
            (chunk) =>
                transaction.insert(measures).values(chunk).returning({ id: measures.id, number: measures.number })
        );
        const measureIdByKey = rowIdsByKey("M", measureRows);

        const typeOfPointOfAttack = pointOfAttackTypeById(file);
        const genericThreatRows = await insertInChunks(
            file.genericThreats.map((genericThreat) => ({
                pointOfAttackId: genericThreat.pointOfAttack,
                pointOfAttack: typeOfPointOfAttack.get(genericThreat.pointOfAttack)!,
                name: genericThreat.name,
                description: genericThreat.description,
                attacker: genericThreat.attacker as ATTACKERS,
                number: numberOfKey(genericThreat.key),
                catalogThreatId: catalogThreatIdByKey.get(genericThreat.catalogThreat)!,
                projectId,
            })),
            (chunk) =>
                transaction.insert(genericThreats).values(chunk).returning({
                    id: genericThreats.id,
                    number: genericThreats.number,
                    pointOfAttackId: genericThreats.pointOfAttackId,
                    pointOfAttack: genericThreats.pointOfAttack,
                    attacker: genericThreats.attacker,
                })
        );
        const genericThreatByKey = new Map(genericThreatRows.map((row) => [toKey("T", row.number), row]));
        const genericThreatNumberById = new Map(genericThreatRows.map((row) => [row.id, row.number]));

        const threatRows = await insertInChunks(
            file.threats.map((threat) => {
                const genericThreat = genericThreatByKey.get(threat.genericThreat)!;
                return {
                    pointOfAttackId: genericThreat.pointOfAttackId,
                    pointOfAttack: genericThreat.pointOfAttack,
                    attacker: genericThreat.attacker,
                    name: threat.name,
                    description: threat.description,
                    probability: threat.probability,
                    confidentiality: threat.confidentiality,
                    integrity: threat.integrity,
                    availability: threat.availability,
                    status: threat.status as THREAT_STATUSES,
                    number: numberOfKey(threat.key),
                    genericThreatId: genericThreat.id,
                    projectId,
                };
            }),
            (chunk) =>
                transaction
                    .insert(threats)
                    .values(chunk)
                    .returning({ id: threats.id, genericThreatId: threats.genericThreatId, number: threats.number })
        );
        const threatIdByKey = new Map(
            threatRows.map((row) => [
                toThreatKey(genericThreatNumberById.get(row.genericThreatId)!, row.number),
                row.id,
            ])
        );

        await insertInChunks(
            file.measureImpacts.map(({ threat, measure, ...measureImpact }) => ({
                ...measureImpact,
                threatId: threatIdByKey.get(threat)!,
                measureId: measureIdByKey.get(measure)!,
            })),
            (chunk) => transaction.insert(measureImpacts).values(chunk).returning({ id: measureImpacts.id })
        );

        await continueReferenceCountersAfterImport(projectId, transaction);
        return projectId;
    });
}
