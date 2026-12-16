import { UUID } from "crypto";
import type { FormatIssue, ParseFailureReason } from "@repo/project-format";
import { BadRequestError } from "#errors/bad-request.error.js";
import { ErrorResponse, ErrorResponseBody } from "#errors/server.error.js";

/** The most issues one response carries; the log keeps up to MAX_REPORTED_ISSUES. */
export const MAX_RESPONSE_ISSUES = 20;

/**
 * A Project File failed validation. The response names the reason and the log id and carries the first
 * MAX_RESPONSE_ISSUES issues (JSON Pointer and message) so the client can show them; the log holds all of them,
 * up to MAX_REPORTED_ISSUES. `hasMoreIssues` tells the client the file has issues the response leaves out.
 * `upgradedFrom` is set when the pointers refer to the document upgraded from a legacy export instead of the uploaded
 * file.
 */
export class ImportValidationError extends BadRequestError {
    private readonly reason: ParseFailureReason;
    private readonly logId: UUID;
    private readonly issues: FormatIssue[];
    private readonly hasMoreIssues: boolean;
    private readonly upgradedFrom: string | undefined;

    constructor(
        reason: ParseFailureReason,
        logId: UUID,
        issues: FormatIssue[],
        hasMoreIssues: boolean,
        upgradedFrom?: string
    ) {
        super("Import validation failed", "EIMPORTVALIDATION");
        this.reason = reason;
        this.logId = logId;
        this.issues = issues.slice(0, MAX_RESPONSE_ISSUES);
        this.hasMoreIssues = hasMoreIssues || issues.length > MAX_RESPONSE_ISSUES;
        this.upgradedFrom = upgradedFrom;
    }

    override getErrorResponse(): ErrorResponse {
        const body: ImportValidationErrorResponseBody = {
            message: this.message,
            reason: this.reason,
            logId: this.logId,
            issues: this.issues,
            hasMoreIssues: this.hasMoreIssues,
        };
        if (this.upgradedFrom !== undefined) {
            body.upgradedFrom = this.upgradedFrom;
        }
        return this.buildErrorResponse(body);
    }
}

interface ImportValidationErrorResponseBody extends ErrorResponseBody {
    reason: ParseFailureReason;
    logId: UUID;
    issues: FormatIssue[];
    hasMoreIssues: boolean;
    upgradedFrom?: string;
}
