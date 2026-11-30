/**
 * Module that defines the access and manipulation
 * of generic threats.
 */
import { and, eq, getTableColumns } from "drizzle-orm";
import { db, TransactionType } from "#db/index.js";
import { genericThreats, GenericThreat, CreateGenericThreat } from "#db/schema.js";
import { allocateReferenceNumbers } from "#services/project-references.service.js";
import { GenericThreatWithExtendedThreatsResponse } from "#types/generic-threat.types.js";
import { getPointsOfAttack } from "#services/points-of-attack.service.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { omitKeys } from "#utils/omit-keys.js";

/**
 * Gets a specific generic threat by its id.
 *
 * @param {number} genericThreatId - The id of the generic threat.
 * @returns {Promise<GenericThreat | null>} A promise that resolves to the generic threat or null if not found.
 */
export async function getGenericThreat(
    genericThreatId: number,
    transaction: TransactionType | undefined = undefined
): Promise<GenericThreat | null> {
    const genericThreat = await (transaction ?? db).query.genericThreats.findFirst({
        where: eq(genericThreats.id, genericThreatId),
    });

    return genericThreat ?? null;
}

/**
 * Gets all generic threats of a project.
 *
 * @param {number} projectId - The id of the current project.
 * @returns {Promise<GenericThreat[]>} A promise that resolves to an array of generic threats.
 */
export async function getGenericThreatsByProjectId(
    projectId: number,
    transaction: TransactionType | undefined = undefined
): Promise<GenericThreat[]> {
    return await (transaction ?? db)
        .select({ ...getTableColumns(genericThreats) })
        .from(genericThreats)
        .where(eq(genericThreats.projectId, projectId));
}

export async function getGenericThreatsWithExtendedThreats(
    projectId: number
): Promise<GenericThreatWithExtendedThreatsResponse[]> {
    const genericThreatsWithExtendedThreats = await db.query.genericThreats.findMany({
        where: eq(genericThreats.projectId, projectId),
        with: {
            threats: true,
        },
    });

    const pointsOfAttack = await getPointsOfAttack(projectId);
    const pointsOfAttackById = new Map(pointsOfAttack.map((pointOfAttack) => [pointOfAttack.id, pointOfAttack]));

    return genericThreatsWithExtendedThreats
        .map(({ threats, ...genericThreat }) => {
            const genericPointOfAttack = pointsOfAttackById.get(genericThreat.pointOfAttackId);
            const genericInterfaceName =
                genericPointOfAttack?.type === POINTS_OF_ATTACK.COMMUNICATION_INTERFACES
                    ? (genericPointOfAttack.name ?? null)
                    : null;

            return {
                ...genericThreat,
                componentName: genericPointOfAttack?.componentName ?? null,
                componentType: genericPointOfAttack?.componentType ?? null,
                interfaceName: genericInterfaceName,
                threats: threats
                    .map((threat) => {
                        const pointOfAttack = pointsOfAttackById.get(threat.pointOfAttackId);
                        const interfaceName =
                            pointOfAttack?.type === POINTS_OF_ATTACK.COMMUNICATION_INTERFACES
                                ? (pointOfAttack.name ?? null)
                                : null;

                        return {
                            ...threat,
                            genericThreatName: genericThreat.name,
                            genericThreatNumber: genericThreat.number,
                            genericThreatDescription: genericThreat.description,
                            componentName: pointOfAttack?.componentName ?? null,
                            componentType: pointOfAttack?.componentType ?? null,
                            interfaceName,
                            assets: pointOfAttack?.assets ?? [],
                        };
                    })
                    // A threat's damage is derived from its point of attack's assets; without
                    // assets the risk is always 0, so drop those threats instead of listing them.
                    .filter((threat) => threat.assets.length > 0),
            };
        })
        .filter((genericThreat) => genericThreat.threats.length > 0);
}

/**
 * Creates a generic threat.
 *
 * @param {CreateGenericThreat} createGenericThreatData - The data of the generic threat.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<GenericThreat>} A promise that resolves to the created generic threat.
 * @throws {Error} If the generic threat could not be created.
 */
export async function createGenericThreat(
    createGenericThreatData: CreateGenericThreat,
    transaction: TransactionType | undefined = undefined
): Promise<GenericThreat> {
    return await (transaction ?? db).transaction(async (nestedTransaction) => {
        const [number] = await allocateReferenceNumbers(
            createGenericThreatData.projectId,
            "genericThreat",
            1,
            nestedTransaction
        );
        const [genericThreat] = await nestedTransaction
            .insert(genericThreats)
            // The import passes file content here, so a client-sent threat counter must not reach the insert.
            .values({ ...omitKeys(createGenericThreatData, ["nextThreatNumber"]), number: number! })
            .returning();

        if (!genericThreat) {
            throw new Error("Failed to create generic threat");
        }

        return genericThreat;
    });
}

/**
 * Creates multiple generic threats in a single insert.
 *
 * @param {CreateGenericThreat[]} createGenericThreatsData - The data of the generic threats.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<GenericThreat[]>} A promise that resolves to the created generic threats.
 * @throws {Error} If the generic threats do not belong to the same project.
 */
export async function createGenericThreats(
    createGenericThreatsData: CreateGenericThreat[],
    transaction: TransactionType | undefined = undefined
): Promise<GenericThreat[]> {
    const projectId = createGenericThreatsData[0]?.projectId;
    if (projectId === undefined) {
        return [];
    }
    if (createGenericThreatsData.some((genericThreatData) => genericThreatData.projectId !== projectId)) {
        throw new Error("All generic threats must belong to the same project");
    }

    return await (transaction ?? db).transaction(async (nestedTransaction) => {
        const numbers = await allocateReferenceNumbers(
            projectId,
            "genericThreat",
            createGenericThreatsData.length,
            nestedTransaction
        );
        return await nestedTransaction
            .insert(genericThreats)
            .values(
                createGenericThreatsData.map((genericThreatData, index) => ({
                    ...omitKeys(genericThreatData, ["nextThreatNumber"]),
                    number: numbers[index]!,
                }))
            )
            .returning();
    });
}

export async function deleteGenericThreatsByPointOfAttackId(
    pointOfAttackId: string,
    projectId: number,
    transaction: TransactionType | undefined = undefined
): Promise<void> {
    await (transaction ?? db)
        .delete(genericThreats)
        .where(and(eq(genericThreats.pointOfAttackId, pointOfAttackId), eq(genericThreats.projectId, projectId)));
}
