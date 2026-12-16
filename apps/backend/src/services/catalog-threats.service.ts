/**
 * Module that defines the access and manipulation
 * of catalog threats.
 */
import { db, TransactionType } from "#db/index.js";
import {
    catalogs,
    CatalogThreat,
    catalogThreats,
    CreateCatalogThreat,
    projects,
    UpdateCatalogThreat,
} from "#db/schema.js";
import { insertInChunks } from "#utils/insert-in-chunks.js";
import { ConflictError } from "#errors/conflict.error.js";

// Postgres raises restrict_violation (not foreign_key_violation) for ON DELETE RESTRICT.
const RESTRICT_VIOLATION = "23001";
const GENERIC_THREATS_CATALOG_THREAT_FOREIGN_KEY = "generic_threats_catalogThreatId_catalog_threats_id_fk";
import { eq, getTableColumns, inArray } from "drizzle-orm";
// oxlint-disable-next-line import/no-relative-parent-imports -- templates live outside src/; no alias defined
import DefaultThreatMatrix from "../../templates/matrix/threats.matrix.json" with { type: "json" };
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";

interface Threat {
    text: Record<string, { name: string; description: string }>;
    probability: number;
}
type Attacker = Record<string, Threat>;
type PointsOfAttack = Record<string, Attacker>;

/**
 * Gets the default catalog threats from the default threat matrix.
 *
 * @param {number} catalogId - id of the catalog.
 * @param {string} language - The specified language.
 * @returns {CreateCatalogThreat[]} Array of catalog threats.
 */
function getDefaultCatalogThreats(catalogId: number, language = "DE"): CreateCatalogThreat[] {
    const catalogThreats: CreateCatalogThreat[] = [];
    const defaultThreats = DefaultThreatMatrix as PointsOfAttack;
    const pointsOfAttack = Object.keys(defaultThreats);

    for (const pointOfAttack of pointsOfAttack) {
        const attackers = Object.keys(defaultThreats[pointOfAttack]!);

        for (const attacker of attackers) {
            const { probability, text } = defaultThreats[pointOfAttack]![attacker]!;
            const { name, description } = text[language]!;
            catalogThreats.push({
                catalogId,
                name,
                description,
                pointOfAttack: Object.values(POINTS_OF_ATTACK).find((p) => p === pointOfAttack)!,
                attacker: Object.values(ATTACKERS).find((p) => p === attacker)!,
                probability,
                confidentiality: true,
                integrity: true,
                availability: true,
            });
        }
    }

    return catalogThreats;
}

/**
 * Gets the threats of the catalogue the project uses.
 *
 * @param {number} projectId - id of the current project.
 * @returns Array of catalog threats from the database.
 */
export async function getCatalogThreatsByProjectId(
    projectId: number,
    transaction: TransactionType | undefined = undefined
): Promise<CatalogThreat[]> {
    return await (transaction ?? db)
        .select({ ...getTableColumns(catalogThreats) })
        .from(catalogThreats)
        .innerJoin(catalogs, eq(catalogThreats.catalogId, catalogs.id))
        .innerJoin(projects, eq(projects.catalogId, catalogs.id))
        .where(eq(projects.id, projectId));
}

/**
 * Gets all catalog threats of the specific catalog.
 *
 * @param {number} catalogId - The id of the catalog.
 * @returns {Promise<CatalogThreat[]>} Array of threats.
 */
export async function getCatalogThreatsByCatalogId(
    catalogId: number,
    transaction: TransactionType | undefined = undefined
): Promise<CatalogThreat[]> {
    return await (transaction ?? db).query.catalogThreats.findMany({ where: eq(catalogThreats.catalogId, catalogId) });
}

/**
 * Gets a specific catalog threat by its id.
 *
 * @param {number} catalogThreatId - The id of the catalog threat.
 * @returns {Promise<CatalogThreat | null>} A promise that resolves to the catalog threat or null if not found.
 */
export async function getCatalogThreatById(
    catalogThreatId: number,
    transaction: TransactionType | undefined = undefined
): Promise<CatalogThreat | null> {
    const catalogThreat = await (transaction ?? db).query.catalogThreats.findFirst({
        where: eq(catalogThreats.id, catalogThreatId),
    });

    return catalogThreat ?? null;
}

/**
 * Gets the catalog threats with the given ids, from any catalog.
 *
 * @param {number[]} catalogThreatIds - The ids of the catalog threats.
 * @returns {Promise<CatalogThreat[]>} The catalog threats found; unknown ids are skipped.
 */
export async function getCatalogThreatsByIds(
    catalogThreatIds: number[],
    transaction: TransactionType | undefined = undefined
): Promise<CatalogThreat[]> {
    if (catalogThreatIds.length === 0) {
        return [];
    }
    return await (transaction ?? db).query.catalogThreats.findMany({
        where: inArray(catalogThreats.id, catalogThreatIds),
    });
}

/**
 * Creates a new catalog threat.
 *
 * @param {CreateCatalogThreat} createCatalogThreatData - Data of the catalog threat.
 * @returns {Promise<CatalogThreat>} A promise that resolves to the created catalog threat.
 * @throws {Error} If the catalog threat could not be created.
 */
export async function createCatalogThreat(createCatalogThreatData: CreateCatalogThreat): Promise<CatalogThreat> {
    const [catalogThreat] = await db.insert(catalogThreats).values(createCatalogThreatData).returning();

    if (!catalogThreat) {
        throw new Error("Failed to create catalog threat");
    }

    return catalogThreat;
}

/**
 * Imports multiple catalog threats.
 *
 * @param {CreateCatalogThreat[]} createCatalogThreatsData - The data of the catalog threats.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<CatalogThreat[]>} A promise that resolves to the imported catalog threats.
 */
export async function importCatalogThreats(
    createCatalogThreatsData: CreateCatalogThreat[],
    transaction: TransactionType | undefined = undefined
): Promise<CatalogThreat[]> {
    const executor = transaction ?? db;
    return await insertInChunks(createCatalogThreatsData, (chunk) =>
        executor.insert(catalogThreats).values(chunk).returning()
    );
}

/**
 * Updates the catalog threat with the specified id.
 *
 * @param {number} catalogThreatId - The id of the catalog threat to update.
 * @param {CatalogThreat} updateCatalogThreatData - The data of the catalog threat.
 * @returns {Promise<CatalogThreat>} A promise that resolves to the updated catalog threat.
 * @throws {Error} If the catalog threat could not be updated.
 */
export async function updateCatalogThreat(
    catalogThreatId: number,
    updateCatalogThreatData: UpdateCatalogThreat
): Promise<CatalogThreat> {
    const [catalogThreat] = await db
        .update(catalogThreats)
        .set(updateCatalogThreatData)
        .where(eq(catalogThreats.id, catalogThreatId))
        .returning();

    if (!catalogThreat) {
        throw new Error("Failed to update catalog threat");
    }

    return catalogThreat;
}

/**
 * Deletes the catalog threat with the specified id.
 *
 * @param {number} id - The id of the catalog threat.
 * @return {Promise<void>} A promise that resolves when the catalog threat is deleted.
 * @throws {ConflictError} If a project still uses the catalog threat.
 */
export async function deleteCatalogThreat(id: number) {
    try {
        await db.delete(catalogThreats).where(eq(catalogThreats.id, id));
    } catch (error) {
        // The generic_threats foreign key restricts the delete while any project uses the catalog threat.
        const databaseError = (error as { cause?: { code?: string; constraint?: string } }).cause;
        if (
            databaseError?.code === RESTRICT_VIOLATION &&
            databaseError.constraint === GENERIC_THREATS_CATALOG_THREAT_FOREIGN_KEY
        ) {
            throw new ConflictError(
                "Catalog threat is used in at least one project, possibly one you cannot access, and cannot be deleted"
            );
        }
        throw error;
    }
}

/**
 * Creates the default catalog threats for a given catalog.
 *
 * @param {number} catalogId - The id of the catalog.
 * @param {string} language - The specified language.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<CatalogThreat[]>} A promise that resolves to the created catalog threats.
 */
export async function createDefaultCatalogThreats(
    catalogId: number,
    language: string,
    transaction: TransactionType
): Promise<CatalogThreat[]> {
    const items = getDefaultCatalogThreats(catalogId, language);
    return await importCatalogThreats(items, transaction);
}
