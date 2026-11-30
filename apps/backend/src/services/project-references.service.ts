/**
 * Module that hands out project-local reference numbers (A-7, T-12, ...).
 * Numbers start at 1 per project and type and are never reused.
 */
import { eq, sql } from "drizzle-orm";
import { TransactionType } from "#db/index.js";
import { genericThreats, projects } from "#db/schema.js";
import { BadRequestError } from "#errors/bad-request.error.js";
import { NotFoundError } from "#errors/not-found.error.js";
import { Component } from "#types/system.types.js";

export type ReferenceCounter = "asset" | "genericThreat" | "measure" | "component";

const COUNTER_COLUMNS = {
    asset: "nextAssetNumber",
    genericThreat: "nextGenericThreatNumber",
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
        .where(eq(genericThreats.id, genericThreatId))
        .returning({ nextNumber: genericThreats.nextThreatNumber });

    if (!genericThreat) {
        throw new NotFoundError("Generic threat not found");
    }

    const firstNumber = genericThreat.nextNumber - count;
    return Array.from({ length: count }, (_, offset) => firstNumber + offset);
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
    const nextIds = new Set<string>();
    for (const component of nextComponents) {
        if (typeof component.id !== "string" || component.id === "") {
            throw new BadRequestError("Every component needs a non-empty id");
        }
        if (nextIds.has(component.id)) {
            throw new BadRequestError(`Component id "${component.id}" is used more than once`);
        }
        nextIds.add(component.id);
    }

    const numbersById = new Map<string, number>();
    for (const component of previousComponents) {
        if (component.number !== undefined) {
            numbersById.set(component.id, component.number);
        }
    }

    const newIds = nextComponents
        .map((component) => component.id)
        .filter((componentId) => !numbersById.has(componentId));
    const newNumbers = await allocateReferenceNumbers(projectId, "component", newIds.length, transaction);
    newIds.forEach((componentId, index) => numbersById.set(componentId, newNumbers[index]!));

    return nextComponents.map((component) => ({ ...component, number: numbersById.get(component.id)! }));
}
