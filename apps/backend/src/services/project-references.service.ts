/**
 * Module that hands out project-local reference numbers (A-7, T-12, ...).
 * Numbers start at 1 per project and type and are never reused.
 */
import { and, eq, lte, sql } from "drizzle-orm";
import { TransactionType } from "#db/index.js";
import { assets, genericThreats, measures, projects, systems, threats } from "#db/schema.js";
import { BadRequestError } from "#errors/bad-request.error.js";
import { ConflictError } from "#errors/conflict.error.js";
import { NotFoundError } from "#errors/not-found.error.js";
import { MAX_DATABASE_ID } from "#middlewares/input-validations/validator-messages.js";
import { Component } from "#types/system.types.js";
import { REFERENCE_COUNTER_FIELD_BY_TYPE, type ReferenceCounter } from "#types/reference-counters.types.js";

/**
 * Lists the numbers a counter handed out when it advanced by count to nextNumber.
 *
 * @param {number} nextNumber - The counter value after the update.
 * @param {number} count - How many numbers were reserved.
 * @returns {number[]} The reserved numbers in ascending order.
 */
function consecutiveNumbersBefore(nextNumber: number, count: number): number[] {
    const firstNumber = nextNumber - count;
    return Array.from({ length: count }, (_, offset) => firstNumber + offset);
}

const REFERENCE_KIND_BY_COUNTER: Record<ReferenceCounter, string> = {
    asset: "asset",
    genericThreat: "generic threat",
    measure: "measure",
    component: "component",
};

/**
 * Explains why a counter update changed no row: the owner is missing, or its counter has no numbers left.
 *
 * @param {PromiseLike<unknown[]>} ownerLookup - Selects the row that owns the counter.
 * @param {string} notFoundMessage - The message for a missing owner.
 * @param {string} kind - The kind of reference the counter hands out.
 * @returns {Promise<never>} Never returns.
 * @throws {NotFoundError} If the owner does not exist.
 * @throws {ConflictError} If the owner exists, so its counter is exhausted.
 */
async function throwNoNumbersLeftOrNotFound(
    ownerLookup: PromiseLike<unknown[]>,
    notFoundMessage: string,
    kind: string
): Promise<never> {
    if ((await ownerLookup).length === 0) {
        throw new NotFoundError(notFoundMessage);
    }
    throw new ConflictError(`This project has no ${kind} references left`);
}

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
 * @throws {ConflictError} If the counter has no numbers left below the database integer range.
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

    const column = projects[REFERENCE_COUNTER_FIELD_BY_TYPE[counter]];
    const [project] = await transaction
        .update(projects)
        .set({ [REFERENCE_COUNTER_FIELD_BY_TYPE[counter]]: sql`${column} + ${count}` })
        .where(and(eq(projects.id, projectId), lte(column, MAX_DATABASE_ID - count)))
        .returning({ nextNumber: column });

    if (!project) {
        return throwNoNumbersLeftOrNotFound(
            transaction.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)),
            "Project not found",
            REFERENCE_KIND_BY_COUNTER[counter]
        );
    }

    return consecutiveNumbersBefore(project.nextNumber, count);
}

/**
 * Reserves one number per row for rows that are created together.
 *
 * Rows of several projects would need one counter update each, so they are rejected here
 * instead of being numbered against the wrong project.
 *
 * @param {readonly { projectId: number }[]} rows - The rows about to be inserted.
 * @param {ReferenceCounter} counter - The kind of object the rows are.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<number[]>} One number per row, in row order; empty without touching the database for no rows.
 * @throws {Error} If the rows belong to more than one project.
 */
export async function allocateNumbersForRows(
    rows: readonly { projectId: number }[],
    counter: ReferenceCounter,
    transaction: TransactionType
): Promise<number[]> {
    const projectId = rows[0]?.projectId;
    if (projectId === undefined) {
        return [];
    }
    if (rows.some((row) => row.projectId !== projectId)) {
        throw new Error("All rows must belong to the same project");
    }

    return await allocateReferenceNumbers(projectId, counter, rows.length, transaction);
}

/**
 * Reserves consecutive threat numbers within one generic threat.
 *
 * The update takes a row lock on the generic threat, which serializes concurrent allocations
 * until the surrounding transaction commits.
 *
 * @param {number} genericThreatId - The id of the generic threat.
 * @param {number} count - How many numbers to reserve.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<number[]>} The reserved numbers in ascending order.
 * @throws {NotFoundError} If the generic threat does not exist.
 * @throws {ConflictError} If the counter has no numbers left below the database integer range.
 */
export async function allocateThreatNumbers(
    genericThreatId: number,
    count: number,
    transaction: TransactionType
): Promise<number[]> {
    if (count === 0) {
        return [];
    }

    const [genericThreat] = await transaction
        .update(genericThreats)
        .set({ nextThreatNumber: sql`${genericThreats.nextThreatNumber} + ${count}` })
        .where(
            and(eq(genericThreats.id, genericThreatId), lte(genericThreats.nextThreatNumber, MAX_DATABASE_ID - count))
        )
        .returning({ nextNumber: genericThreats.nextThreatNumber });

    if (!genericThreat) {
        return throwNoNumbersLeftOrNotFound(
            transaction
                .select({ id: genericThreats.id })
                .from(genericThreats)
                .where(eq(genericThreats.id, genericThreatId)),
            "Generic threat not found",
            "threat"
        );
    }

    return consecutiveNumbersBefore(genericThreat.nextNumber, count);
}

/**
 * Sets the server-owned number on every component of a system save.
 *
 * A component id that was already stored with a number keeps it; every other id gets
 * the next numbers of the project's component counter, in payload order. Numbers a client sends are ignored.
 *
 * @param {Component[]} previousComponents - The components stored before the save.
 * @param {Component[]} nextComponents - The components of the save payload.
 * @param {number} projectId - The id of the project.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<Component[]>} The next components in the same order, each with its number.
 * @throws {BadRequestError} If a component has no id or an id occurs more than once.
 */
export async function assignComponentNumbers(
    previousComponents: Component[],
    nextComponents: Component[],
    projectId: number,
    transaction: TransactionType
): Promise<Component[]> {
    const nextComponentIds = new Set<string>();
    for (const component of nextComponents) {
        if (typeof component.id !== "string" || component.id === "") {
            throw new BadRequestError("Every component needs a non-empty id");
        }
        if (nextComponentIds.has(component.id)) {
            throw new BadRequestError(`Component id "${component.id}" is used more than once`);
        }
        nextComponentIds.add(component.id);
    }

    const numbersById = new Map<string, number>();
    for (const component of previousComponents) {
        if (component.number !== undefined) {
            numbersById.set(component.id, component.number);
        }
    }

    const unnumberedComponentIds = nextComponents
        .map((component) => component.id)
        .filter((componentId) => !numbersById.has(componentId));
    const newNumbers = await allocateReferenceNumbers(
        projectId,
        "component",
        unnumberedComponentIds.length,
        transaction
    );
    unnumberedComponentIds.forEach((componentId, index) => numbersById.set(componentId, newNumbers[index]!));

    return nextComponents.map((component) => ({ ...component, number: numbersById.get(component.id)! }));
}

/**
 * Moves every reference counter of a freshly imported project past the numbers its rows already carry.
 *
 * Imported rows are inserted with explicit numbers instead of going through the allocators, so the
 * counters still sit at their initial value. Each counter becomes the highest stored number plus one,
 * or 1 when there is none. Component numbers are read from the stored system JSON.
 *
 * @param {number} projectId - The id of the imported project.
 * @param {TransactionType} transaction - drizzle transaction.
 * @returns {Promise<void>}
 */
export async function continueReferenceCountersAfterImport(
    projectId: number,
    transaction: TransactionType
): Promise<void> {
    await transaction
        .update(projects)
        .set({
            nextAssetNumber: sql`(select coalesce(max(${assets.number}), 0) + 1 from ${assets} where ${assets.projectId} = ${projectId})`,
            nextGenericThreatNumber: sql`(select coalesce(max(${genericThreats.number}), 0) + 1 from ${genericThreats} where ${genericThreats.projectId} = ${projectId})`,
            nextMeasureNumber: sql`(select coalesce(max(${measures.number}), 0) + 1 from ${measures} where ${measures.projectId} = ${projectId})`,
            nextComponentNumber: sql`(select coalesce(max((component ->> 'number')::integer), 0) + 1 from ${systems}, jsonb_array_elements(coalesce(${systems.data} -> 'components', '[]'::jsonb)) as component where ${systems.projectId} = ${projectId})`,
        })
        .where(eq(projects.id, projectId));

    await transaction
        .update(genericThreats)
        .set({
            nextThreatNumber: sql`(select coalesce(max(${threats.number}), 0) + 1 from ${threats} where ${threats.genericThreatId} = ${genericThreats.id})`,
        })
        .where(eq(genericThreats.projectId, projectId));
}
