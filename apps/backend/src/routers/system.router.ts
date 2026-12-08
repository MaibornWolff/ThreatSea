/**
 * Module that defines the routes for the system view and
 * the subviews of the threats and measures.
 */
import express from "express";
import { getSystem, updateSystem } from "#controllers/system.controller.js";
import { measuresRouter } from "#routers/measures.router.js";
import { measureSetsRouter } from "#routers/measure-sets.router.js";
import { measureImpactRouter } from "#routers/measure-impact.router.js";
import { CheckProjectRoleHandler } from "#guards/authorisation.guard.js";
import { ProjectIdParam } from "#types/project.types.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { SystemResponse, UpdateSystemRequest, UpdateSystemRequestDto } from "#types/system.types.js";
import {
    ValidateBodyHandler,
    ValidateParamHandler,
} from "#middlewares/input-validations/input-validation.middleware.js";
import { threatsRouter } from "#routers/threats.router.js";

export const systemRouter = express.Router({ mergeParams: true });

systemRouter.get<ProjectIdParam, SystemResponse, void>(
    "/",
    ValidateParamHandler(ProjectIdParam),
    CheckProjectRoleHandler(USER_ROLES.VIEWER),
    getSystem
);

systemRouter.put<ProjectIdParam, SystemResponse, UpdateSystemRequest>(
    "/",
    ValidateParamHandler(ProjectIdParam),
    CheckProjectRoleHandler(USER_ROLES.EDITOR),
    // The diagram JSON is free-form; updateSystem picks data and image itself.
    ValidateBodyHandler(UpdateSystemRequestDto, { whitelist: false }),
    updateSystem
);

/** Put threats, measures and MeasureImpacts into this router */
systemRouter.use("/measures", measuresRouter);
systemRouter.use("/measureSets", measureSetsRouter);
systemRouter.use("/measureImpacts", measureImpactRouter);
systemRouter.use("/threats", threatsRouter);
