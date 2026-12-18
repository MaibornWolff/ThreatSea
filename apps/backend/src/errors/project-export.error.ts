import { UUID } from "crypto";
import { ErrorResponse, ErrorResponseBody, ServerError } from "#errors/server.error.js";

/**
 * The stored data of a project is inconsistent, so it cannot be mapped to a Project File. The app should not
 * produce such data; this is an edge case. The detail goes to the log only (see exportError), because it can contain
 * internals; the response carries a generic message and the log id.
 */
export class ProjectExportError extends ServerError {
    public readonly logId: UUID;

    /**
     * @param {UUID} logId - The id of the log entry that holds the detail of what is inconsistent.
     */
    constructor(logId: UUID) {
        super(422, "ProjectExport", "Project cannot be exported", "EPROJECTEXPORT");
        this.logId = logId;
    }

    override getErrorResponse(): ErrorResponse {
        const body: ProjectExportErrorResponseBody = { message: this.message, logId: this.logId };
        return this.buildErrorResponse(body);
    }
}

interface ProjectExportErrorResponseBody extends ErrorResponseBody {
    logId: UUID;
}
