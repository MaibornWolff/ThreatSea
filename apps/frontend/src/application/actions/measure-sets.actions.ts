/**
 * @module measure-sets.actions - Defines the actions
 *     for the measure sets of a project.
 */
import { createAsyncThunk, createAction } from "@reduxjs/toolkit";
import { MeasureSetsAPI } from "#api/measure-sets.api.ts";
import type {
    CreateMeasureSetRequest,
    MeasureSet,
    ReorderMeasureSetsRequest,
    UpdateMeasureSetRequest,
} from "#api/types/measure-set.types.ts";

/**
 * Wrapper class to expose the actions through
 * static functions.
 */
export class MeasureSetsActions {
    /**
     * Action that gets the measure sets using the backend
     * with the api.
     * @function getMeasureSets
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to fetch the measure sets.
     * @returns Action function for getting the measure sets.
     */
    static getMeasureSets = createAsyncThunk(
        "[measure sets] get measure sets",
        async (data: { projectId: number }) => {
            return await MeasureSetsAPI.getMeasureSets(data);
        },
        {
            condition: (_, { getState }) => {
                const state = getState() as { measureSets: { isPending: boolean } };
                return !state.measureSets.isPending;
            },
        }
    );

    /**
     * Action that creates a measure set using the backend
     * with the api.
     * @function createMeasureSet
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to create a measure set.
     * @returns Action function for creating a measure set.
     */
    static createMeasureSet = createAsyncThunk(
        "[measure sets] create measure sets",
        async (data: CreateMeasureSetRequest) => {
            return await MeasureSetsAPI.createMeasureSet(data);
        }
    );

    /**
     * Action that renames a measure set using the backend
     * with the api.
     * @function updateMeasureSet
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to rename a measure set.
     * @returns Action function for renaming a measure set.
     */
    static updateMeasureSet = createAsyncThunk(
        "[measure sets] update measure sets",
        async (data: UpdateMeasureSetRequest) => {
            return await MeasureSetsAPI.updateMeasureSet(data);
        }
    );

    /**
     * Action that rewrites the order of the measure sets of a
     * project using the backend with the api.
     * @function reorderMeasureSets
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to reorder the measure sets.
     * @returns Action function for reordering the measure sets.
     */
    static reorderMeasureSets = createAsyncThunk(
        "[measure sets] reorder measure sets",
        async (data: ReorderMeasureSetsRequest) => {
            return await MeasureSetsAPI.reorderMeasureSets(data);
        }
    );

    /**
     * Action that deletes a measure set using the backend
     * with the api. The backend moves its measures into the default set.
     * @function deleteMeasureSet
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to delete a measure set.
     * @returns Action function for deleting a measure set.
     */
    static deleteMeasureSet = createAsyncThunk("[measure sets] delete measure sets", async (data: MeasureSet) => {
        await MeasureSetsAPI.deleteMeasureSet(data);
        return data;
    });

    /**
     * Action that changes a measure set with new data.
     * @function setMeasureSet
     * @param {string} type - Action type.
     * @returns Action function for changing a measure set.
     */
    static setMeasureSet = createAction<MeasureSet>("[measure sets] set measure sets");

    /**
     * Action that removes a measure set from the store.
     * @function removeMeasureSet
     * @param {string} type - Action type.
     * @returns Action function for removing a measure set.
     */
    static removeMeasureSet = createAction<MeasureSet>("[measure sets] remove measure sets");
}
