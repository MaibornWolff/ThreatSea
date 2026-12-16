import { randomUUID, type UUID } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { parseProjectFile, type ParseOptions } from "@repo/project-format";
import { ImportValidationError } from "#errors/import-validation.error.js";
import { SystemTooLargeError } from "#errors/system-too-large.error.js";
import { NotFoundError } from "#errors/not-found.error.js";
import { Logger } from "#logging/index.js";
import { getCatalog } from "#services/catalogs.service.js";
import { importProjectFile } from "#services/project-file/import-project-file.service.js";
import { ImportProjectQuery } from "#types/import.types.js";

/** Logs an entry below error level; the logger hands out no id for it, so the entry carries the one the response names. */
function logInfoWithId(message: string): UUID {
    const logId = randomUUID();
    Logger.info(`${logId}\n${message}`);
    return logId;
}

/**
 * Imports a Project File (or a legacy export the format can upgrade) as a new project owned by the user.
 * A `catalogId` names the catalog the user chose for a legacy export without one; it must be accessible to the user
 * even when the file does not need it.
 *
 * @param {Request} request - The http request; its body is the parsed file.
 * @param {Response} response - The http response.
 * @param {NextFunction} next - The next middleware function.
 */
export async function importProject(
    request: Request<void, unknown, unknown, ImportProjectQuery>,
    response: Response,
    next: NextFunction
): Promise<void> {
    const userId = request.user!.id!;
    const options: ParseOptions = {};
    if (request.query.catalogId !== undefined) {
        const catalog = await getCatalog(request.query.catalogId, userId);
        if (catalog === null) {
            next(new NotFoundError("Catalog not found"));
            return;
        }
        options.legacyCatalog = { name: catalog.name, language: catalog.language };
    }

    const result = parseProjectFile(request.body, options);
    if (!result.ok) {
        const message = `Project file import failed validation:\n${JSON.stringify(
            {
                stage: result.stage,
                reason: result.reason,
                upgradedFrom: result.upgradedFrom,
                hasMoreIssues: result.hasMoreIssues,
                issues: result.issues,
            },
            null,
            2
        )}`;
        // Asking for a catalog is the normal answer to a Legacy Export without one, not an error.
        const logId = result.reason === "catalogRequired" ? logInfoWithId(message) : Logger.errorWithId(message);
        next(new ImportValidationError(result.reason, logId, result.issues, result.hasMoreIssues, result.upgradedFrom));
        return;
    }

    try {
        await importProjectFile(result.file, userId, new Date(), request.query.catalogId);
    } catch (error) {
        if (error instanceof SystemTooLargeError) {
            const logId = Logger.errorWithId(`Project file import failed: ${error.message} (${error.pointer})`);
            next(
                new ImportValidationError(
                    "invalidFile",
                    logId,
                    [{ pointer: error.pointer, message: error.message }],
                    false,
                    result.upgradedFrom ?? undefined
                )
            );
            return;
        }
        throw error;
    }
    response.status(204).end();
}
