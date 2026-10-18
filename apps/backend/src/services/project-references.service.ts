/**
 * Module that hands out project-local reference numbers (A-7, T-12, ...).
 * Numbers start at 1 per project and type and are never reused.
 */
import { eq, sql } from "drizzle-orm";
import { TransactionType } from "#db/index.js";
import { projects } from "#db/schema.js";
import { NotFoundError } from "#errors/not-found.error.js";

export type ReferenceCounter = "asset" | "threat" | "measure" | "component";

const COUNTER_COLUMNS = {
    asset: "nextAssetNumber",
    threat: "nextThreatNumber",
    measure: "nextMeasureNumber",
    component: "nextComponentNumber",
} as const;

/**
 * Reserves consecutive reference numbers for a project.
 *
 * The update takes a row lock on the project, which serializes concurrent allocations
 * until the surrounding transaction commits.
 *
 * @param {number} projectId - The id of the project.
 * @param {ReferenceCounter} counter - The kind of object the numbers are for.
 * @param {number} count - How many numbers to reserve.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<number[]>} The reserved numbers in ascending order.
 * @throws {NotFoundError} If the project does not exist.
 */
export async function allocateReferenceNumbers(
    projectId: number,
    counter: ReferenceCounter,
    count: number,
    transaction: TransactionType
): Promise<number[]> {
    if (count === 0) {
        return [];
    }

    const column = projects[COUNTER_COLUMNS[counter]];
    const [project] = await transaction
        .update(projects)
        .set({ [COUNTER_COLUMNS[counter]]: sql`${column} + ${count}` })
        .where(eq(projects.id, projectId))
        .returning({ nextNumber: column });

    if (!project) {
        throw new NotFoundError("Project not found");
    }

    const firstNumber = project.nextNumber - count;
    return Array.from({ length: count }, (_, offset) => firstNumber + offset);
}
