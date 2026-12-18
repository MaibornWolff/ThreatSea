/**
 * @module projects.actions - Defines the actions
 *     for the projects.
 */
import { createAsyncThunk, createAction } from "@reduxjs/toolkit";
import { ImportsApi } from "#api/import.api.ts";
import { ProjectsAPI } from "#api/projects.api.ts";
import { ExportsApi } from "#api/export.api.ts";
import type {
    CreateProjectRequest,
    LineOfToleranceDraft,
    Project,
    UpdateProjectLineOfToleranceRequest,
    UpdateProjectRequest,
} from "#api/types/project.types.ts";
import type { USER_ROLES } from "#api/types/user-roles.types.ts";
import { AlertActions } from "#application/actions/alert.actions.ts";
import type { RootState } from "#application/store.types.ts";
import { translationUtil } from "#utils/translations.ts";

export type ImportFailureReason = "invalidFile" | "newerVersion" | "unsupportedVersion" | "catalogRequired";

/** Reason of an import rejection that the page answers itself instead of showing an alert. */
export const CATALOG_REQUIRED_REASON = "catalogRequired" satisfies ImportFailureReason;

type AlertedImportFailureReason = Exclude<ImportFailureReason, typeof CATALOG_REQUIRED_REASON>;

const importFailureKeys: Record<AlertedImportFailureReason, string> = {
    invalidFile: "importErrorInvalidFile",
    newerVersion: "importErrorNewerVersion",
    unsupportedVersion: "importErrorUnsupportedVersion",
};

const IMPORT_TOO_LARGE_STATUS = 413;
const IMPORT_CATALOG_NOT_FOUND_STATUS = 404;
const FIRST_SERVER_ERROR_STATUS = 500;
const UNAUTHENTICATED_STATUS = 401;

const isAlertedImportFailureReason = (value: unknown): value is AlertedImportFailureReason =>
    typeof value === "string" && value in importFailureKeys;

export type ImportErrorPayload = Required<Pick<TranslatedErrorPayload, "message" | "details">> &
    Pick<TranslatedErrorPayload, "detailsNote" | "keepOpen"> & { reason?: typeof CATALOG_REQUIRED_REASON };

/**
 * A rejection that carries its translated message; `details` lists further lines to show below it, and `detailsNote`
 * explains them. `keepOpen` asks the alert to stay until it is closed, because the message names an Error ID.
 */
export interface TranslatedErrorPayload {
    message: string;
    details?: string[];
    detailsNote?: string;
    keepOpen?: boolean;
}

/** The Error ID of a failed request, when the server logged it. */
const errorIdOf = (error: Error): string | undefined => {
    const { logId } = error as Error & Record<string, unknown>;
    return typeof logId === "string" && logId !== "" ? logId : undefined;
};

/** Marks a translated rejection as one the alert keeps open when its message names an Error ID. */
const keepOpenWithErrorId = (error: unknown): Pick<TranslatedErrorPayload, "keepOpen"> =>
    error instanceof Error && errorIdOf(error) !== undefined ? { keepOpen: true } : {};

/** Translated export error message, or null when the error is not a project export failure. */
export const translateExportError = (error: unknown): string | null => {
    if (!(error instanceof Error)) {
        return null;
    }
    const { code } = error as Error & Record<string, unknown>;
    if (code !== "EPROJECTEXPORT") {
        return null;
    }
    const errorId = errorIdOf(error) ?? "-";
    return translationUtil.t("exportErrorInconsistentData", { ns: "projectsPage", errorId });
};

interface ImportIssue {
    pointer: string;
    message: string;
}

const isImportIssue = (value: unknown): value is ImportIssue =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as ImportIssue).pointer === "string" &&
    typeof (value as ImportIssue).message === "string";

const importErrorDetails = (
    error: Error & Record<string, unknown>
): Pick<TranslatedErrorPayload, "detailsNote"> & { details: string[] } => {
    const issues = Array.isArray(error["issues"]) ? error["issues"].filter(isImportIssue) : [];
    const details = issues.map((issue) => `${issue.pointer || "/"}: ${issue.message}`);
    if (details.length > 0 && error["hasMoreIssues"] === true) {
        details.push(translationUtil.t("importErrorMoreIssues", { ns: "projectsPage", count: issues.length }));
    }
    return {
        details,
        ...(details.length > 0 &&
            error["upgradedFrom"] !== undefined && {
                detailsNote: translationUtil.t("importErrorUpgradedNote", { ns: "projectsPage" }),
            }),
    };
};

/**
 * Translated import error message, or null when the error is not an import failure. A 404 means the chosen catalog is
 * gone only when the import named one (`sentCatalog`).
 */
export const translateImportError = (error: unknown, sentCatalog = false): string | null => {
    if (!(error instanceof Error)) {
        return null;
    }
    const { code, reason, status } = error as Error & Record<string, unknown>;
    const errorId = errorIdOf(error);
    if (code === "EIMPORTVALIDATION") {
        let key = isAlertedImportFailureReason(reason) ? importFailureKeys[reason] : importFailureKeys.invalidFile;
        if (errorId === undefined && key === importFailureKeys.invalidFile) {
            key = "importErrorInvalidFileNoId";
        }
        return translationUtil.t(key, { ns: "projectsPage", errorId });
    }
    if (status === IMPORT_TOO_LARGE_STATUS) {
        return translationUtil.t("importErrorTooLarge", { ns: "projectsPage" });
    }
    if (sentCatalog && status === IMPORT_CATALOG_NOT_FOUND_STATUS) {
        return translationUtil.t("importErrorCatalogNotFound", { ns: "projectsPage" });
    }
    if (status === UNAUTHENTICATED_STATUS) {
        // The session has ended: the error middleware sends the user to the login page.
        return null;
    }
    if (typeof status === "number" && status >= FIRST_SERVER_ERROR_STATUS) {
        const key = errorId === undefined ? "importErrorServerNoId" : "importErrorServer";
        return translationUtil.t(key, { ns: "projectsPage", errorId });
    }
    const key = errorId === undefined ? "importErrorFailedNoId" : "importErrorFailed";
    return translationUtil.t(key, { ns: "projectsPage", errorId });
};

/**
 * Wrapper class that exposes functions for
 * the project actions.
 */
export class ProjectsActions {
    /**
     * Action that gets the projects using the backend api.
     * @function getProjects
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to fetch the projects.
     * @returns Action function for getting the projects.
     */
    static getProjects = createAsyncThunk(
        "[projects] get projects",
        async () => {
            return await ProjectsAPI.getProjects();
        },
        {
            condition: (_, { getState }) => {
                const state = getState() as { projects: { isLoadingAll: boolean } };
                return !state.projects.isLoadingAll;
            },
        }
    );

    /**
     * Action that fetches the data of a single project with the backend api.
     * @function getProjectFromBackend
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to fetch a project.
     * @returns Action function for getting a single project.
     */
    static getProjectFromBackend = createAsyncThunk(
        "[project] get single project from backend",
        async (projectId: number) => {
            return await ProjectsAPI.getProject(projectId);
        }
    );

    /**
     * Action that creates a project using the backend api.
     * @function createProject
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to create a project.
     * @returns Action function for creating a project.
     */
    static createProject = createAsyncThunk("[projects] create project", async (data: CreateProjectRequest) => {
        return await ProjectsAPI.createProject(data);
    });

    /**
     * Action that deletes a project using the backend api.
     * @function deleteProject
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to create a project.
     * @returns Action function for deleting a project.
     */
    static deleteProject = createAsyncThunk("[projects] delete project", async (data: Project) => {
        await ProjectsAPI.deleteProject(data);
        return data;
    });

    /**
     * Action that updates a project using the backend api.
     * @function updateProject
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to update a project.
     * @returns Action function for updating a project.
     */
    static updateProject = createAsyncThunk("[projects] update project", async (data: UpdateProjectRequest) => {
        return await ProjectsAPI.updateProject(data);
    });

    /**
     * Action that updates the lines of tolerance of a project using the backend api.
     * @function updateProjectLineOfTolerance
     * @param {string} type - Action type.
     * @param {function} payloadCreator - Async callback function
     *      to update the lines of tolerance.
     * @returns Action function for updating the lines of tolerance.
     */
    static updateProjectLineOfTolerance = createAsyncThunk(
        "[projects] update project line of tolerance",
        async (data: UpdateProjectLineOfToleranceRequest) => {
            return await ProjectsAPI.updateProjectLineOfTolerance(data);
        }
    );

    /**
     * Action that fetches the data of a single project from the redux store.
     * @function getProjectFromRedux
     * @param {string} type - Action type.
     * @returns Action function for getting a project from the redux store.
     */
    static getProjectFromRedux = createAction<number>("[project] get single project from redux store");

    /**
     * Action that setting a project.
     * @function setProject
     * @param {string} type - Action type.
     * @returns Action function for setting a project.
     */
    static setProject = createAction<Project>("[projects] set project");

    /**
     * Action that removes a project.
     * @function removeProject
     * @param {string} type - Action type.
     * @returns Action function for removing a project.
     */
    static removeProject = createAction<Project>("[projects] remove project");

    /**
     * Action that updates only a project's folder placement (per-user), leaving its role untouched.
     * @function setProjectFolder
     * @param {string} type - Action type.
     * @returns Action function for updating a project's folder id.
     */
    static setProjectFolder = createAction<{ id: number; folderId: number | null }>("[projects] set project folder");

    /**
     * Action that stores unsaved line of tolerance values, so they survive leaving the risk page.
     * @function setLineOfToleranceDraft
     * @param {string} type - Action type.
     * @returns Action function for setting the line of tolerance draft.
     */
    static setLineOfToleranceDraft = createAction<LineOfToleranceDraft>("[projects] set line of tolerance draft");

    /**
     * Action that discards the unsaved line of tolerance values.
     * @function clearLineOfToleranceDraft
     * @param {string} type - Action type.
     * @returns Action function for clearing the line of tolerance draft.
     */
    static clearLineOfToleranceDraft = createAction("[projects] clear line of tolerance draft");

    /**
     * Action that changes the role of the user for the current project.
     * @function changeOwnProjectRole
     * @param {string} type - Action type.
     * @returns Action function for changing the users role.
     */
    static changeOwnProjectRole = createAction<USER_ROLES>("[projects] change current role");

    /**
     * Action that imports a new project from a json file.
     * @function importProjectFromJson
     * @param {string} type - Action type.
     * @returns Action function for changing the users role.
     */
    static importProjectFromJson = createAsyncThunk<
        void,
        { file: object; catalogId?: number | undefined },
        { rejectValue: ImportErrorPayload }
    >("[projects] import project from json", async ({ file, catalogId }, { dispatch, getState, rejectWithValue }) => {
        // The details of an earlier import error would be stale once the next import starts.
        const { alert } = getState() as RootState;
        if (alert.details !== undefined) {
            dispatch(AlertActions.closeAlert());
        }
        try {
            await ImportsApi.importProjectFromJson(file, catalogId);
        } catch (error) {
            const { code, reason } = (error ?? {}) as Record<string, unknown>;
            if (code === "EIMPORTVALIDATION" && reason === CATALOG_REQUIRED_REASON) {
                return rejectWithValue({ message: "", details: [], reason: CATALOG_REQUIRED_REASON });
            }
            const message = translateImportError(error, catalogId !== undefined);
            if (message === null) {
                throw error;
            }
            return rejectWithValue({
                message,
                ...importErrorDetails(error as Error & Record<string, unknown>),
                ...keepOpenWithErrorId(error),
            });
        }
        return undefined;
    });

    /**
     * Action that exports a project to a json file.
     * @function importProjectFromJson
     * @param {string} type - Action type.
     * @returns Action function for changing the users role.
     */
    static exportProjectToJson = createAsyncThunk<
        Awaited<ReturnType<typeof ExportsApi.exportProject>>,
        number,
        { rejectValue: TranslatedErrorPayload }
    >("[projects] export project to json", async (projectId, { rejectWithValue }) => {
        try {
            return await ExportsApi.exportProject(projectId);
        } catch (error) {
            const message = translateExportError(error);
            if (message === null) {
                throw error;
            }
            return rejectWithValue({ message, ...keepOpenWithErrorId(error) });
        }
    });
}
