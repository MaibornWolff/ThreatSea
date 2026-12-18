/**
 * Module that defines the routes for the
 * import of projects
 */
import express from "express";
import { importProject } from "#controllers/importProjects.controller.js";
import { ValidateQueryHandler } from "#middlewares/input-validations/input-validation.middleware.js";
import { ImportProjectQuery } from "#types/import.types.js";

export const importRouter = express.Router();

/** route for importing a project from a Project File, optionally into a catalog the user chose for a Legacy Export. */
importRouter.post<void, unknown, unknown, ImportProjectQuery>(
    "/",
    ValidateQueryHandler(ImportProjectQuery),
    importProject
);
