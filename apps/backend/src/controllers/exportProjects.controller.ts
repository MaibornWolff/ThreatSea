import { NextFunction, Request, Response } from "express";
import { buildProjectFile } from "#services/project-file/export-project-file.service.js";
import { ProjectIdParam } from "#types/project.types.js";

const FILE_EXTENSION = ".threatsea.json";

/**
 * Builds a Content-Disposition value with an ASCII fallback and an RFC 5987 encoded name.
 *
 * @param {string} projectName - The project name.
 * @returns {string} The header value.
 */
function buildContentDisposition(projectName: string): string {
    const asciiName = projectName.replace(/[^\x20-\x7e]|["\\]/g, "_");
    const encodedName = encodeURIComponent(projectName).replace(
        /['()*]/g,
        (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    );
    return `attachment; filename="${asciiName}${FILE_EXTENSION}"; filename*=UTF-8''${encodedName}${FILE_EXTENSION}`;
}

/**
 * Exports the specified project as a Project File download.
 *
 * @param {Request} request - The http request.
 * @param {Response} response - The http response.
 * @param {NextFunction} next - The next middleware function.
 */
export async function exportProject(
    request: Request<ProjectIdParam>,
    response: Response,
    next: NextFunction
): Promise<void> {
    try {
        const projectFile = await buildProjectFile(request.params.projectId, request.user!.id!, new Date());

        response.setHeader("Content-Disposition", buildContentDisposition(projectFile.project.name));
        response.json(projectFile);
    } catch (error) {
        next(error);
    }
}
