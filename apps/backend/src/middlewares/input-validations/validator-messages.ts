import { ValidationError } from "class-validator";

export {
    MAX_NAME_LENGTH,
    MAX_DESCRIPTION_LENGTH,
    MAX_SYMBOL_LENGTH,
    IMAGE_DATA_URL_PATTERN,
    SYSTEM_COMPONENT_SYMBOL_PATTERN,
    CIA_VALUE_MIN,
    CIA_VALUE_MAX,
    PROBABILITY_VALUE_MIN,
    PROBABILITY_VALUE_MAX,
    DAMAGE_VALUE_MIN,
    DAMAGE_VALUE_MAX,
    LINE_OF_TOLERANCE_GREEN_VALUES,
    LINE_OF_TOLERANCE_RED_VALUES,
} from "@repo/project-format";

// System preview: the canvas snapshot the editor generates. PNG or JPEG data URLs only (no SVG, no
// remote URLs), because the value ends up in a CSS url() on the project card and in the PDF report,
// whose renderer supports only these two formats. Only the format name may vary in case: the renderer
// requires the "data:image/" and ";base64," parts in lowercase.
export const SYSTEM_IMAGE_PATTERN = /^data:image\/(?:[Pp][Nn][Gg]|[Jj][Pp][Ee][Gg]);base64,[A-Za-z0-9+/=]+$/;

// Row ids are PostgreSQL integers; a larger id can match no row and would fail in the database.
export const MAX_DATABASE_ID = 2_147_483_647;

export const PARAM_MUST_EXIST_MESSAGE = (param: string, condition?: string) => {
    return `Parameter ${param} must exist${condition ? `${condition}` : ""}`;
};

export const PARAM_MUST_BE_INT_MESSAGE = (param: string, condition?: string) => {
    return `Parameter ${param} must be an integer${condition ? `${condition}` : ""}`;
};

export const FIELD_MUST_EXIST_MESSAGE = (field: string, condition?: string) => {
    return `Field ${field} must exist${condition ? `${condition}` : ""}`;
};

export const FIELD_MUST_BE_BOOLEAN_MESSAGE = (field: string, condition?: string) => {
    return `Field ${field} must be a boolean${condition ? `${condition}` : ""}`;
};

export const FIELD_MUST_BE_BOOLEAN_VALUE_MESSAGE = (field: string, value: boolean, condition?: string) => {
    return `Field ${field} must be ${value ? "true" : "false"}${condition ? ` ${condition}` : ""}`;
};

export const FIELD_MUST_BE_NULL_MESSAGE = (field: string, condition?: string) => {
    return `Field ${field} must be null${condition ? ` ${condition}` : ""}`;
};

export const FIELD_MUST_BE_STRING_MESSAGE = (field: string, condition?: string) => {
    return `Field ${field} must be a string${condition ? ` ${condition}` : ""}`;
};

export const FIELD_MUST_BE_ARRAY_MESSAGE = (field: string, condition?: string) => {
    return `Field ${field} must be an array${condition ? ` ${condition}` : ""}`;
};

export const FIELD_MUST_BE_INT_MESSAGE = (field: string, condition?: string) => {
    return `Field ${field} must be an integer${condition ? ` ${condition}` : ""}`;
};

export const FIELD_MUST_BE_ISO_8601_DATE = (field: string, condition?: string) => {
    return `Field ${field} must be an ISO-8601 formatted date${condition ? ` ${condition}` : ""}`;
};

export const FIELD_MUST_BE_VALID_IMAGE_DATA = (field: string, condition?: string) => {
    return `Field ${field} must be a valid base64-encoded PNG, JPEG, WebP or SVG${condition ? ` ${condition}` : ""}`;
};

export const FIELD_MUST_BE_VALID_PREVIEW_IMAGE = (field: string) => {
    return `Field ${field} must be a base64-encoded PNG or JPEG data URL`;
};

export const FIELD_MUST_BE_ONE_OF_MESSAGE = (field: string, values: unknown[]) => {
    return `Field ${field} must be one of these values: ${values.join(", ")}`;
};

export const ARRAY_ITEMS_MUST_BE_UNIQUE_MESSAGE = (field: string) => {
    return `Field ${field} must not contain duplicates`;
};

export const STRING_MUST_NOT_BE_EMPTY_MESSAGE = (field: string) => {
    return `Field ${field} must not be empty`;
};

export const STRING_TOO_LONG_MESSAGE = (field: string, maxLength: number) => {
    return `Field ${field} may be at most ${maxLength} characters long`;
};

export const INT_MUST_BE_BETWEEN_MESSAGE = (field: string, min: number, max: number) => {
    return `Field ${field} must be between ${min} and ${max}`;
};

export const ARRAY_NEEDS_MIN_ITEMS_MESSAGE = (field: string, minItems: number) => {
    return `Field ${field} array needs at least ${minItems} items`;
};

export const INVALID_LINES_OF_TOLERANCE_RATIO_MESSAGE = () => {
    return "lineOfToleranceGreen must be less or equal than lineOfToleranceRed";
};

export function formatValidationErrors(errors: ValidationError[], parentPath = ""): string[] {
    return errors.flatMap((error) => {
        const path = parentPath ? `${parentPath}.${error.property}` : error.property;
        // Top-level messages already name their field; nested ones need the path to locate them.
        const ownMessages = error.constraints
            ? Object.values(error.constraints).map((message) => (parentPath ? `${path}: ${message}` : message))
            : [];
        return [...ownMessages, ...formatValidationErrors(error.children ?? [], path)];
    });
}
