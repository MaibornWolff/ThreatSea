/**
 * Module that defines the access and manipulation
 * of threats.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db, runInTransaction, TransactionType } from "#db/index.js";
import { projects, threats, Threat, CreateThreat, UpdateThreat, CatalogThreat, GenericThreat } from "#db/schema.js";
import { getGenericThreat } from "#services/generic-threats.service.js";
import { getCatalogThreatById } from "#services/catalog-threats.service.js";
import { NotFoundError } from "#errors/not-found.error.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { allocateThreatNumbers } from "#services/project-references.service.js";

/**
 * Gets all threats of a generic threat.
 *
 * @param {number} genericThreatId - The id of the generic threat.
 * @returns {Promise<Threat[]>} A promise that resolves to an array of threats.
 */
export async function getThreatsByGenericThreatId(
    genericThreatId: number,
    transaction: TransactionType | undefined = undefined
): Promise<Threat[]> {
    return await (transaction ?? db).query.threats.findMany({
        where: eq(threats.genericThreatId, genericThreatId),
    });
}

/**
 * Gets all threats of a project.
 *
 * @param {number} projectId - The id of the project.
 * @returns {Promise<Threat[]>} A promise that resolves to an array of threats.
 */
export async function getThreatsByProjectId(
    projectId: number,
    transaction: TransactionType | undefined = undefined
): Promise<Threat[]> {
    return await (transaction ?? db).query.threats.findMany({
        where: eq(threats.projectId, projectId),
    });
}

/**
 * Gets a specific threat by its id.
 *
 * @param {number} threatId - The id of the threat.
 * @returns {Promise<Threat | null>} A promise that resolves to the threat or null if not found.
 */
export async function getThreat(threatId: number): Promise<Threat | null> {
    const threat = await db.query.threats.findFirst({ where: eq(threats.id, threatId) });

    return threat ?? null;
}

/**
 * Creates a threat.
 *
 * @param {CreateThreat} createThreatData - The data of the threat.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<Threat>} A promise that resolves to the created threat.
 * @throws {Error} If the threat could not be created.
 */
export async function createThreat(
    createThreatData: CreateThreat,
    transaction: TransactionType | undefined = undefined
): Promise<Threat> {
    const [threat] = await createThreats([createThreatData], transaction);

    if (!threat) {
        throw new Error("Failed to create threat");
    }

    return threat;
}

/**
 * Creates multiple threats in a single insert.
 *
 * @param {CreateThreat[]} createThreatsData - The data of the threats.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<Threat[]>} A promise that resolves to the created threats.
 */
export async function createThreats(
    createThreatsData: CreateThreat[],
    transaction: TransactionType | undefined = undefined
): Promise<Threat[]> {
    if (createThreatsData.length === 0) {
        return [];
    }

    return await runInTransaction(transaction, async (nestedTransaction) => {
        // A project delete locks the project before its generic threats, so threat creation takes the same order.
        const projectIds = [...new Set(createThreatsData.map((threatData) => threatData.projectId))];
        await nestedTransaction
            .select({ id: projects.id })
            .from(projects)
            .where(inArray(projects.id, projectIds))
            .orderBy(projects.id)
            .for("key share");

        const indexesByGenericThreatId = new Map<number, number[]>();
        createThreatsData.forEach((threatData, index) => {
            const indexes = indexesByGenericThreatId.get(threatData.genericThreatId) ?? [];
            indexes.push(index);
            indexesByGenericThreatId.set(threatData.genericThreatId, indexes);
        });

        const numbersByIndex = new Map<number, number>();
        // Lock the generic threat rows in a stable order so concurrent multi-row allocations cannot deadlock.
        const sortedGroups = [...indexesByGenericThreatId].sort(([first], [second]) => first - second);
        for (const [genericThreatId, indexes] of sortedGroups) {
            const numbers = await allocateThreatNumbers(genericThreatId, indexes.length, nestedTransaction);
            indexes.forEach((threatIndex, position) => numbersByIndex.set(threatIndex, numbers[position]!));
        }

        return await nestedTransaction
            .insert(threats)
            .values(
                createThreatsData.map((threatData, index) => ({ ...threatData, number: numbersByIndex.get(index)! }))
            )
            .returning();
    });
}

/** The user-editable subset of a threat; identity fields are excluded on purpose. */
export type ThreatRefinement = Partial<
    Pick<
        CreateThreat,
        "name" | "description" | "probability" | "confidentiality" | "integrity" | "availability" | "status"
    >
>;

export async function createThreatForGenericThreat(
    genericThreatId: number,
    refinement: ThreatRefinement = {},
    transaction: TransactionType | undefined = undefined
): Promise<Threat> {
    const genericThreat = await getGenericThreat(genericThreatId, transaction);

    if (!genericThreat) {
        throw new NotFoundError("Generic threat not found");
    }

    const catalogThreat = await getCatalogThreatById(genericThreat.catalogThreatId, transaction);

    if (!catalogThreat) {
        throw new NotFoundError("Catalog threat not found");
    }

    return await createThreat(buildThreatForGenericThreat(genericThreat, catalogThreat, refinement), transaction);
}

/**
 * Builds the data of a threat from its generic threat and catalog threat.
 *
 * @param {GenericThreat} genericThreat - The generic threat the threat belongs to.
 * @param {CatalogThreat} catalogThreat - The catalog threat the generic threat was created from.
 * @param {ThreatRefinement} refinement - User-provided values that override the defaults.
 * @returns {CreateThreat} The data of the threat.
 */
export function buildThreatForGenericThreat(
    genericThreat: GenericThreat,
    catalogThreat: CatalogThreat,
    refinement: ThreatRefinement = {}
): CreateThreat {
    return {
        attacker: genericThreat.attacker,
        name: refinement.name ?? genericThreat.name,
        description: refinement.description ?? "",
        confidentiality: refinement.confidentiality ?? catalogThreat.confidentiality,
        integrity: refinement.integrity ?? catalogThreat.integrity,
        availability: refinement.availability ?? catalogThreat.availability,
        projectId: genericThreat.projectId,
        pointOfAttack: genericThreat.pointOfAttack,
        probability: refinement.probability ?? catalogThreat.probability,
        pointOfAttackId: genericThreat.pointOfAttackId,
        status: refinement.status ?? THREAT_STATUSES.NEW,
        genericThreatId: genericThreat.id,
    };
}

/**
 * Updates the threat with the specified id.
 *
 * @param {number} threatId - The id of the threat.
 * @param {UpdateThreat} updateThreatData - The data of the threat.
 * @returns {Promise<Threat>} A promise that resolves to the updated threat.
 * @throws {Error} If the threat could not be updated.
 */
export async function updateThreat(threatId: number, updateThreatData: UpdateThreat): Promise<Threat> {
    const [threat] = await db
        .update(threats)
        .set({
            name: updateThreatData.name,
            description: updateThreatData.description,
            probability: updateThreatData.probability,
            confidentiality: updateThreatData.confidentiality,
            integrity: updateThreatData.integrity,
            availability: updateThreatData.availability,
            status: updateThreatData.status,
        } satisfies Record<keyof UpdateThreat, unknown>)
        .where(eq(threats.id, threatId))
        .returning();

    if (!threat) {
        throw new Error("Failed to update threat");
    }

    return threat;
}

/**
 * Deletes the threat with the specified id.
 *
 * @param {number} threatId - The id of the threat.
 * @returns {Promise<void>} A promise that resolves when the threat is deleted.
 */
export async function deleteThreat(threatId: number): Promise<void> {
    await db.delete(threats).where(eq(threats.id, threatId));
}

export async function deleteThreatsByPointOfAttackIds(
    pointOfAttackIds: string[],
    projectId: number,
    transaction: TransactionType | undefined = undefined
): Promise<void> {
    if (pointOfAttackIds.length === 0) {
        return;
    }
    await (transaction ?? db)
        .delete(threats)
        .where(and(inArray(threats.pointOfAttackId, pointOfAttackIds), eq(threats.projectId, projectId)));
}
