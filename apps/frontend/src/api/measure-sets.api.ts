/**
 * @module measure-sets.api - Defines the api calls
 *     for the measure sets inside a project under system.
 */
import type {
    CreateMeasureSetRequest,
    MeasureSet,
    ReorderMeasureSetsRequest,
    UpdateMeasureSetRequest,
} from "#api/types/measure-set.types.ts";
import { fetchAPI } from "#api/utils.ts";

/**
 * Wrapper class that defines functions to do api
 * calls for the measure sets.
 */
export class MeasureSetsAPI {
    /**
     * Gets all measure sets of the current project.
     * @param {number} projectId - id of the current project.
     * @returns Array of measure sets of this project in display order.
     */
    static async getMeasureSets({ projectId }: { projectId: number }): Promise<MeasureSet[]> {
        return await fetchAPI(`/projects/${projectId}/system/measureSets`);
    }

    /**
     * Creates a new measure set at the end of the project's order.
     * @param {CreateMeasureSetRequest} data - Data of the measure set.
     * @returns The created measure set.
     */
    static async createMeasureSet(data: CreateMeasureSetRequest): Promise<MeasureSet> {
        const { projectId, ...body } = data;

        return await fetchAPI(`/projects/${projectId}/system/measureSets`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        });
    }

    /**
     * Updates the name and description of a measure set.
     * @param {UpdateMeasureSetRequest} data - Data of the measure set.
     * @returns The updated measure set.
     */
    static async updateMeasureSet(data: UpdateMeasureSetRequest): Promise<MeasureSet> {
        const { id, projectId, ...body } = data;

        return await fetchAPI(`/projects/${projectId}/system/measureSets/${id}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        });
    }

    /**
     * Rewrites the order of the measure sets of a project.
     * @param {ReorderMeasureSetsRequest} data - The project and the new order of its measure set ids.
     * @returns All measure sets of the project in their new order.
     */
    static async reorderMeasureSets(data: ReorderMeasureSetsRequest): Promise<MeasureSet[]> {
        const { projectId, ...body } = data;

        return await fetchAPI(`/projects/${projectId}/system/measureSets/order`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        });
    }

    /**
     * Deletes a measure set. The backend moves its measures into the default set.
     * @param {MeasureSet} data - The measure set to delete.
     */
    static async deleteMeasureSet(data: MeasureSet): Promise<void> {
        await fetchAPI<void>(`/projects/${data.projectId}/system/measureSets/${data.id}`, {
            method: "DELETE",
        });
    }
}
