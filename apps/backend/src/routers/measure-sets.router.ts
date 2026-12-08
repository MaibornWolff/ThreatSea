/**
 * Module that defines the routes for the measure sets
 * for each project.
 */
import express from "express";
import {
    createMeasureSet,
    deleteMeasureSet,
    getMeasureSets,
    reorderMeasureSets,
    updateMeasureSet,
} from "#controllers/measure-sets.controller.js";
import { CheckProjectRoleHandler } from "#guards/authorisation.guard.js";
import { ProjectIdParam } from "#types/project.types.js";
import {
    CreateMeasureSetRequest,
    MeasureSetIdParam,
    MeasureSetResponse,
    ReorderMeasureSetsRequest,
    UpdateMeasureSetRequest,
} from "#types/measure-set.types.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import {
    ValidateBodyHandler,
    ValidateParamHandler,
} from "#middlewares/input-validations/input-validation.middleware.js";

export const measureSetsRouter = express.Router({ mergeParams: true });
const idParam = "measureSetId";

measureSetsRouter.get<ProjectIdParam, MeasureSetResponse[], void>(
    "/",
    ValidateParamHandler(ProjectIdParam),
    CheckProjectRoleHandler(USER_ROLES.VIEWER),
    getMeasureSets
);

measureSetsRouter.post<ProjectIdParam, MeasureSetResponse, CreateMeasureSetRequest>(
    "/",
    ValidateParamHandler(ProjectIdParam),
    ValidateBodyHandler(CreateMeasureSetRequest),
    CheckProjectRoleHandler(USER_ROLES.EDITOR),
    createMeasureSet
);

// Registered before `/:measureSetId` so "order" is never parsed as an id.
measureSetsRouter.put<ProjectIdParam, MeasureSetResponse[], ReorderMeasureSetsRequest>(
    "/order",
    ValidateParamHandler(ProjectIdParam),
    ValidateBodyHandler(ReorderMeasureSetsRequest),
    CheckProjectRoleHandler(USER_ROLES.EDITOR),
    reorderMeasureSets
);

measureSetsRouter.put<MeasureSetIdParam, MeasureSetResponse, UpdateMeasureSetRequest>(
    `/:${idParam}`,
    ValidateParamHandler(MeasureSetIdParam),
    ValidateBodyHandler(UpdateMeasureSetRequest),
    CheckProjectRoleHandler(USER_ROLES.EDITOR),
    updateMeasureSet
);

measureSetsRouter.delete<MeasureSetIdParam, void, void>(
    `/:${idParam}`,
    ValidateParamHandler(MeasureSetIdParam),
    CheckProjectRoleHandler(USER_ROLES.EDITOR),
    deleteMeasureSet
);
