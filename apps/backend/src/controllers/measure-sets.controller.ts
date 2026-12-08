/**
 * Module that defines the controllers of the measure sets
 * routes.
 */
import { NextFunction, Request, Response } from "express";
import * as MeasureSetsService from "#services/measure-sets.service.js";
import { ProjectIdParam } from "#types/project.types.js";
import {
    CreateMeasureSetRequest,
    MeasureSetIdParam,
    MeasureSetResponse,
    ReorderMeasureSetsRequest,
    UpdateMeasureSetRequest,
} from "#types/measure-set.types.js";

/**
 * Gets all measure sets of a project in display order.
 *
 * @param {request} request - The http request.
 * @param {Response} response - The http response.
 */
export async function getMeasureSets(
    request: Request<ProjectIdParam, MeasureSetResponse[], void>,
    response: Response<MeasureSetResponse[]>
): Promise<void> {
    const measureSets = await MeasureSetsService.getMeasureSets(request.params.projectId);

    response.json(measureSets);
}

/**
 * Creates a measure set at the end of the project's order.
 *
 * @param {request} request - The http request.
 * @param {Response} response - The http response.
 * @param {NextFunction} next - The next middleware function.
 */
export async function createMeasureSet(
    request: Request<ProjectIdParam, MeasureSetResponse, CreateMeasureSetRequest>,
    response: Response<MeasureSetResponse>,
    next: NextFunction
): Promise<void> {
    try {
        const measureSet = await MeasureSetsService.createMeasureSet(request.params.projectId, request.body.name);

        response.json(measureSet);
    } catch (error) {
        next(error);
    }
}

/**
 * Rewrites the order of the measure sets of a project.
 *
 * @param {request} request - The http request.
 * @param {Response} response - The http response.
 * @param {NextFunction} next - The next middleware function.
 */
export async function reorderMeasureSets(
    request: Request<ProjectIdParam, MeasureSetResponse[], ReorderMeasureSetsRequest>,
    response: Response<MeasureSetResponse[]>,
    next: NextFunction
): Promise<void> {
    try {
        const measureSets = await MeasureSetsService.reorderMeasureSets(
            request.params.projectId,
            request.body.measureSetIds
        );

        response.json(measureSets);
    } catch (error) {
        next(error);
    }
}

/**
 * Renames a measure set.
 *
 * @param {request} request - The http request.
 * @param {Response} response - The http response.
 * @param {NextFunction} next - The next middleware function.
 */
export async function updateMeasureSet(
    request: Request<MeasureSetIdParam, MeasureSetResponse, UpdateMeasureSetRequest>,
    response: Response<MeasureSetResponse>,
    next: NextFunction
): Promise<void> {
    const { projectId, measureSetId } = request.params;

    try {
        await MeasureSetsService.getMeasureSetOfProject(projectId, measureSetId);

        const measureSet = await MeasureSetsService.updateMeasureSet(projectId, measureSetId, request.body.name);

        response.json(measureSet);
    } catch (error) {
        next(error);
    }
}

/**
 * Deletes a measure set; its measures move to the default set.
 *
 * @param {request} request - The http request.
 * @param {Response} response - The http response.
 * @param {NextFunction} next - The next middleware function.
 */
export async function deleteMeasureSet(
    request: Request<MeasureSetIdParam, void, void>,
    response: Response<void>,
    next: NextFunction
): Promise<void> {
    const { projectId, measureSetId } = request.params;

    try {
        await MeasureSetsService.getMeasureSetOfProject(projectId, measureSetId);

        await MeasureSetsService.deleteMeasureSet(projectId, measureSetId);

        response.sendStatus(204);
    } catch (error) {
        next(error);
    }
}
