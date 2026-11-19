import { ValidationError } from "class-validator";

/**
 * Generates a number array containing all allowed values
 * for the tolerance slider of the risk matrix
 */
const LINE_OF_TOLERANCE_VALUES = (() => {
    const valuesSet = new Set<number>();
    for (let i = 1; i < 6; i++) {
        for (let j = i; j < 6; j++) {
            valuesSet.add(i * j);
        }
    }
    return [...valuesSet];
})();

export const MAX_NAME_LENGTH = 255;
export const MAX_DESCRIPTION_LENGTH = 65535;
// Allows ~100 kB binary after base64 inflation (~33%) plus the `data:image/...;base64,` prefix.
export const MAX_SYMBOL_LENGTH = 150_000;
// Uploaded icon (component type): a base64 PNG, JPEG, WebP or SVG data URL only.
export const IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;

// Placed component: a rooted local asset path (bundled standard icons) or one of the data URLs
// above. Anchored + case-insensitive so an embedded image can only ever carry a registered image
// MIME type — blocks non-image data URLs (incl. whitespace-padded schemes) and remote/
// `javascript:` URLs. SVG may contain scripts, so symbols must only ever be rendered via <img>.
export const SYSTEM_COMPONENT_SYMBOL_PATTERN =
    /^(?:\/[\w.-][\w./-]*\.(?:png|jpe?g|webp|svg)|data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+)$/i;
// System preview: the canvas snapshot the editor generates. PNG or JPEG data URLs only (no SVG, no
// remote URLs), because the value ends up in a CSS url() on the project card and in the PDF report,
// whose renderer supports only these two formats. Only the format name may vary in case: the renderer
// requires the "data:image/" and ";base64," parts in lowercase.
export const SYSTEM_IMAGE_PATTERN = /^data:image\/(?:[Pp][Nn][Gg]|[Jj][Pp][Ee][Gg]);base64,[A-Za-z0-9+/=]+$/;
export const CIA_VALUE_MIN = 1;
export const CIA_VALUE_MAX = 5;
export const PROBABILITY_VALUE_MIN = 1;
export const PROBABILITY_VALUE_MAX = 5;
export const DAMAGE_VALUE_MIN = 1;
export const DAMAGE_VALUE_MAX = 5;
export const LINE_OF_TOLERANCE_GREEN_VALUES = [...LINE_OF_TOLERANCE_VALUES, 0];
export const LINE_OF_TOLERANCE_RED_VALUES = [...LINE_OF_TOLERANCE_VALUES, 26];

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

export const STRING_MUST_NOT_BE_EMPTY_MESSAGE = (field: string) => {
    return `Field ${field} must not be empty`;
};

export const ARRAY_TOO_LONG_MESSAGE = (field: string, maxLength: number) => {
    return `Field ${field} may contain at most ${maxLength} entries`;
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
