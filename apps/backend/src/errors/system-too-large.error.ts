import { SYSTEM_SAVE_LIMIT_MB } from "#config/config.js";

/**
 * The system rebuilt from a Project File is larger than the editor can save. The file is at fault (a small file can
 * be rebuilt into a large system because every component of a standard type is stored with its icon), so the import
 * controller answers it like an invalid file.
 */
export class SystemTooLargeError extends Error {
    public readonly pointer = "/components";

    constructor() {
        super(`the system is too large to be stored: the limit is ${SYSTEM_SAVE_LIMIT_MB} MB`);
        this.name = "SystemTooLargeError";
    }
}
