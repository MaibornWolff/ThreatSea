/**
 * Module that defines the access and manipulation of measure sets.
 *
 * A measure set is a named, ordered group of measures. Every project owns exactly one default set
 * that cannot be deleted; deleting any other set moves its measures into the default set.
 * Mutations of the sets lock the project row, so concurrent renames, reorders and deletions cannot produce
 * duplicate positions or names. Assigning a measure to a set does not take that lock.
 */
import { and, asc, eq, max, ne } from "drizzle-orm";
import { db, TransactionType } from "#db/index.js";
import { catalogs, MeasureSet, measureSets, measures, projects } from "#db/schema.js";
import { BadRequestError } from "#errors/bad-request.error.js";
import { ConflictError } from "#errors/conflict.error.js";
import { NotFoundError } from "#errors/not-found.error.js";
import { DEFAULT_MEASURE_SET_NAMES } from "#types/measure-set.types.js";

/**
 * Gets all measure sets of a project in display order.
 *
 * @param {number} projectId - The id of the project.
 * @param {TransactionType} transaction - Optional drizzle transaction.
 * @returns {Promise<MeasureSet[]>} A promise that resolves to the ordered measure sets.
 */
export async function getMeasureSets(
    projectId: number,
    transaction: TransactionType | undefined = undefined
): Promise<MeasureSet[]> {
    return await (transaction ?? db)
        .select()
        .from(measureSets)
        .where(eq(measureSets.projectId, projectId))
        .orderBy(asc(measureSets.position), asc(measureSets.id));
}

/**
 * Gets a measure set by its id.
 *
 * @param {number} measureSetId - The id of the measure set.
 * @param {TransactionType} transaction - Optional drizzle transaction.
 * @returns {Promise<MeasureSet | null>} A promise that resolves to the measure set or null if not found.
 */
export async function getMeasureSet(
    measureSetId: number,
    transaction: TransactionType | undefined = undefined
): Promise<MeasureSet | null> {
    const [measureSet] = await (transaction ?? db).select().from(measureSets).where(eq(measureSets.id, measureSetId));

    return measureSet ?? null;
}

/**
 * Verifies that a measure set exists and belongs to the given project.
 *
 * @param {number} projectId - The id of the project.
 * @param {number} measureSetId - The id of the measure set.
 * @param {TransactionType} transaction - Optional drizzle transaction.
 * @returns {Promise<MeasureSet>} A promise that resolves to the measure set.
 * @throws {NotFoundError} If the measure set does not exist.
 * @throws {BadRequestError} If the measure set belongs to another project.
 */
export async function getMeasureSetOfProject(
    projectId: number,
    measureSetId: number,
    transaction: TransactionType | undefined = undefined
): Promise<MeasureSet> {
    const measureSet = await getMeasureSet(measureSetId, transaction);

    if (measureSet === null) {
        throw new NotFoundError("Measure set not found");
    }
    if (measureSet.projectId !== projectId) {
        throw new BadRequestError("Measure set does not belong to this project");
    }

    return measureSet;
}

/**
 * Gets the default measure set of a project.
 *
 * @param {number} projectId - The id of the project.
 * @param {TransactionType} transaction - Optional drizzle transaction.
 * @returns {Promise<MeasureSet>} A promise that resolves to the default measure set.
 * @throws {Error} If the project has no default measure set.
 */
export async function getDefaultMeasureSet(
    projectId: number,
    transaction: TransactionType | undefined = undefined
): Promise<MeasureSet> {
    const [defaultMeasureSet] = await (transaction ?? db)
        .select()
        .from(measureSets)
        .where(and(eq(measureSets.projectId, projectId), eq(measureSets.isDefault, true)));

    if (!defaultMeasureSet) {
        throw new Error(`Project ${projectId} has no default measure set`);
    }

    return defaultMeasureSet;
}

/**
 * Creates the default measure set of a new project, named after the language of the project's catalog.
 *
 * @param {number} projectId - The id of the project.
 * @param {number} catalogId - The id of the catalog of the project.
 * @param {TransactionType} transaction - Drizzle transaction the project was created in.
 * @returns {Promise<MeasureSet>} A promise that resolves to the created measure set.
 */
export async function createDefaultMeasureSet(
    projectId: number,
    catalogId: number,
    transaction: TransactionType
): Promise<MeasureSet> {
    const [catalog] = await transaction
        .select({ language: catalogs.language })
        .from(catalogs)
        .where(eq(catalogs.id, catalogId));

    if (!catalog) {
        throw new Error("Failed to find the catalog of the project");
    }

    const [measureSet] = await transaction
        .insert(measureSets)
        .values({ name: DEFAULT_MEASURE_SET_NAMES[catalog.language], position: 0, isDefault: true, projectId })
        .returning();

    if (!measureSet) {
        throw new Error("Failed to create default measure set");
    }

    return measureSet;
}

/**
 * Recreates the measure sets of an exported project inside a freshly created project, keeping their order.
 *
 * The project already owns a default set (created together with it): the exported default set is
 * folded into it by renaming and repositioning it, every other exported set is inserted. Runs in the
 * import transaction, where the new project is not visible to anyone else yet, so no project lock is taken.
 *
 * @param {number} projectId - The id of the freshly created project.
 * @param importedMeasureSets - The exported measure sets. A missing description is imported as an empty one.
 * @param {TransactionType} transaction - The import transaction.
 * @returns {Promise<Map<number, number>>} A promise that resolves to a map of exported set id to new set id.
 */
export async function importMeasureSets(
    projectId: number,
    importedMeasureSets: (Pick<MeasureSet, "id" | "name" | "position" | "isDefault"> &
        Partial<Pick<MeasureSet, "description">>)[],
    transaction: TransactionType
): Promise<Map<number, number>> {
    const orderedMeasureSets = [...importedMeasureSets].sort(
        (first, second) => first.position - second.position || first.id - second.id
    );
    const importedDefault = orderedMeasureSets.find((measureSet) => measureSet.isDefault);
    // Without an exported default set the project's own default set keeps position 0.
    const positionOffset = importedDefault ? 0 : 1;
    const measureSetIdsDict = new Map<number, number>();

    if (importedDefault) {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId, transaction);
        await transaction
            .update(measureSets)
            .set({
                name: importedDefault.name,
                description: importedDefault.description ?? "",
                position: orderedMeasureSets.indexOf(importedDefault),
            })
            .where(eq(measureSets.id, defaultMeasureSet.id));
        measureSetIdsDict.set(importedDefault.id, defaultMeasureSet.id);
    }

    for (const [index, importedMeasureSet] of orderedMeasureSets.entries()) {
        if (importedMeasureSet === importedDefault) {
            continue;
        }

        const [measureSet] = await transaction
            .insert(measureSets)
            .values({
                name: importedMeasureSet.name,
                description: importedMeasureSet.description ?? "",
                position: index + positionOffset,
                isDefault: false,
                projectId,
            })
            .returning();

        if (!measureSet) {
            throw new Error("Failed to import measure set");
        }

        measureSetIdsDict.set(importedMeasureSet.id, measureSet.id);
    }

    return measureSetIdsDict;
}

async function lockProject(transaction: TransactionType, projectId: number): Promise<void> {
    await transaction.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for("update");
}

async function assertNameIsUnique(
    transaction: TransactionType,
    projectId: number,
    name: string,
    ignoredMeasureSetId?: number
): Promise<void> {
    const conditions = [eq(measureSets.projectId, projectId), eq(measureSets.name, name)];
    if (ignoredMeasureSetId !== undefined) {
        conditions.push(ne(measureSets.id, ignoredMeasureSetId));
    }

    const [measureSetWithDuplicateName] = await transaction
        .select({ id: measureSets.id })
        .from(measureSets)
        .where(and(...conditions));

    if (measureSetWithDuplicateName) {
        throw new ConflictError("Measure set name is not unique");
    }
}

async function renumberMeasureSets(transaction: TransactionType, projectId: number): Promise<void> {
    const orderedMeasureSets = await getMeasureSets(projectId, transaction);

    for (const [index, measureSet] of orderedMeasureSets.entries()) {
        if (measureSet.position !== index) {
            await transaction.update(measureSets).set({ position: index }).where(eq(measureSets.id, measureSet.id));
        }
    }
}

/**
 * Creates a measure set at the end of the project's order.
 *
 * @param {number} projectId - The id of the project.
 * @param {string} name - The name of the measure set.
 * @param {string} description - The optional description of the measure set. Defaults to an empty string.
 * @returns {Promise<MeasureSet>} A promise that resolves to the created measure set.
 * @throws {ConflictError} If a measure set with this name already exists in the project.
 */
export async function createMeasureSet(
    projectId: number,
    { name, description = "" }: { name: string; description?: string | undefined }
): Promise<MeasureSet> {
    return await db.transaction(async (transaction) => {
        await lockProject(transaction, projectId);
        await assertNameIsUnique(transaction, projectId, name);

        const [positionRow] = await transaction
            .select({ highestPosition: max(measureSets.position) })
            .from(measureSets)
            .where(eq(measureSets.projectId, projectId));
        const nextPosition = (positionRow?.highestPosition ?? -1) + 1;

        const [measureSet] = await transaction
            .insert(measureSets)
            .values({ name, description, position: nextPosition, isDefault: false, projectId })
            .returning();

        if (!measureSet) {
            throw new Error("Failed to create measure set");
        }

        return measureSet;
    });
}

/**
 * Updates the name and description of a measure set. The default set can be updated as well.
 *
 * @param {number} projectId - The id of the project.
 * @param {number} measureSetId - The id of the measure set.
 * @param {string} name - The new name.
 * @param {string} description - The new description. An omitted description keeps the stored one.
 * @returns {Promise<MeasureSet>} A promise that resolves to the updated measure set.
 * @throws {NotFoundError} If the measure set does not exist.
 * @throws {BadRequestError} If the measure set belongs to another project.
 * @throws {ConflictError} If another measure set of the project already has this name.
 */
export async function updateMeasureSet(
    projectId: number,
    measureSetId: number,
    { name, description }: { name: string; description?: string | undefined }
): Promise<MeasureSet> {
    return await db.transaction(async (transaction) => {
        await lockProject(transaction, projectId);
        await getMeasureSetOfProject(projectId, measureSetId, transaction);
        await assertNameIsUnique(transaction, projectId, name, measureSetId);

        const [measureSet] = await transaction
            .update(measureSets)
            .set({ name, description })
            .where(and(eq(measureSets.id, measureSetId), eq(measureSets.projectId, projectId)))
            .returning();

        if (!measureSet) {
            throw new Error("Failed to update measure set");
        }

        return measureSet;
    });
}

/**
 * Rewrites the positions of a project's measure sets to match the given order.
 *
 * @param {number} projectId - The id of the project.
 * @param {number[]} measureSetIds - Every measure set id of the project, in the new order.
 * @returns {Promise<MeasureSet[]>} A promise that resolves to the reordered measure sets.
 * @throws {BadRequestError} If the ids are not an exact permutation of the project's measure sets.
 */
export async function reorderMeasureSets(projectId: number, measureSetIds: number[]): Promise<MeasureSet[]> {
    return await db.transaction(async (transaction) => {
        await lockProject(transaction, projectId);

        const currentMeasureSets = await getMeasureSets(projectId, transaction);
        const currentIds = new Set(currentMeasureSets.map((measureSet) => measureSet.id));

        const isExactPermutation =
            measureSetIds.length === currentIds.size &&
            measureSetIds.every((measureSetId) => currentIds.has(measureSetId));
        if (!isExactPermutation) {
            throw new BadRequestError("measureSetIds must contain every measure set of the project exactly once");
        }

        for (const [index, measureSetId] of measureSetIds.entries()) {
            await transaction.update(measureSets).set({ position: index }).where(eq(measureSets.id, measureSetId));
        }

        return await getMeasureSets(projectId, transaction);
    });
}

/**
 * Deletes a measure set and moves its measures into the project's default set.
 *
 * @param {number} projectId - The id of the project.
 * @param {number} measureSetId - The id of the measure set to delete.
 * @throws {NotFoundError} If the measure set does not exist.
 * @throws {BadRequestError} If the measure set belongs to another project or is the default set.
 */
export async function deleteMeasureSet(projectId: number, measureSetId: number): Promise<void> {
    await db.transaction(async (transaction) => {
        await lockProject(transaction, projectId);

        const measureSet = await getMeasureSetOfProject(projectId, measureSetId, transaction);
        if (measureSet.isDefault) {
            throw new BadRequestError("The default measure set cannot be deleted");
        }

        const defaultMeasureSet = await getDefaultMeasureSet(projectId, transaction);

        await transaction
            .update(measures)
            .set({ measureSetId: defaultMeasureSet.id })
            .where(eq(measures.measureSetId, measureSetId));
        await transaction
            .delete(measureSets)
            .where(and(eq(measureSets.id, measureSetId), eq(measureSets.projectId, projectId)));
        await renumberMeasureSets(transaction, projectId);
    });
}
