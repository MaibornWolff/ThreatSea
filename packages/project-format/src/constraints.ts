/**
 * Generates a number array containing all allowed values
 * for the tolerance slider of the risk matrix
 */
const LINE_OF_TOLERANCE_VALUES = (() => {
    const valuesSet = new Set<number>();
    for (let factor = 1; factor < 6; factor++) {
        for (let otherFactor = factor; otherFactor < 6; otherFactor++) {
            valuesSet.add(factor * otherFactor);
        }
    }
    return [...valuesSet];
})();

// PostgreSQL text, varchar and jsonb values cannot hold U+0000.
export const NO_NUL_PATTERN = "^[^\\u0000]*$";
export const MAX_NAME_LENGTH = 255;
const DATE_SHAPE = "[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])";
/** The shape of a calendar date, year 0000 excluded. The "date" format also rules out days a month does not have. */
export const DATE_PATTERN = `^(?!0000-)${DATE_SHAPE}$`;
/** The shape of a UTC date-time with optional fractional seconds. The "date-time" format also rules out impossible days. */
export const UTC_DATE_TIME_PATTERN = `^${DATE_SHAPE}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]+)?Z$`;
export const MAX_DESCRIPTION_LENGTH = 65535;
// Uploads are capped at 100 kB, but icons stored before 1.3 are larger; the longest in Prod has 186,038 characters.
export const MAX_SYMBOL_LENGTH = 200_000;
// Uploaded icon (component type): a base64 PNG, JPEG, WebP or SVG data URL only.
export const IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;

// Placed component: a rooted local asset path (bundled standard icons) or one of the data URLs
// above. Anchored + case-insensitive so an embedded image can only ever carry a registered image
// MIME type — blocks non-image data URLs (incl. whitespace-padded schemes) and remote/
// `javascript:` URLs. SVG may contain scripts, so symbols must only ever be rendered via <img>.
export const SYSTEM_COMPONENT_SYMBOL_PATTERN =
    /^(?:\/[\w.-][\w./-]*\.(?:png|jpe?g|webp|svg)|data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+)$/i;
export const CIA_VALUE_MIN = 1;
export const CIA_VALUE_MAX = 5;
export const PROBABILITY_VALUE_MIN = 1;
export const PROBABILITY_VALUE_MAX = 5;
export const DAMAGE_VALUE_MIN = 1;
export const DAMAGE_VALUE_MAX = 5;
export const LINE_OF_TOLERANCE_GREEN_VALUES = [...LINE_OF_TOLERANCE_VALUES, 0];
export const LINE_OF_TOLERANCE_RED_VALUES = [...LINE_OF_TOLERANCE_VALUES, 26];

// Point-of-attack and communication interface ids are also stored in generic_threats/threats.pointOfAttackId, a varchar(21).
export const MAX_POINT_OF_ATTACK_ID_LENGTH = 21;

export const POINT_OF_ATTACK_TYPES = [
    "COMMUNICATION_INFRASTRUCTURE",
    "COMMUNICATION_INTERFACES",
    "DATA_STORAGE_INFRASTRUCTURE",
    "PROCESSING_INFRASTRUCTURE",
    "USER_BEHAVIOUR",
    "USER_INTERFACE",
] as const;
/** The point-of-attack types a component type may list: communication interfaces are entities of their own. */
export const CUSTOM_COMPONENT_TYPE_POINTS_OF_ATTACK = POINT_OF_ATTACK_TYPES.filter(
    (type): type is Exclude<(typeof POINT_OF_ATTACK_TYPES)[number], "COMMUNICATION_INTERFACES"> =>
        type !== "COMMUNICATION_INTERFACES"
);
export const ATTACKERS = ["ADMINISTRATORS", "APPLICATION_USERS", "SYSTEM_USERS", "UNAUTHORISED_PARTIES"] as const;
export const CONFIDENTIALITY_LEVELS = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "HIGHLY_CONFIDENTIAL"] as const;
export const LANGUAGES = ["EN", "DE"] as const;
export const STANDARD_ICONS = ["USERS", "CLIENT", "SERVER", "DATABASE"] as const;
export const THREAT_STATUSES = ["new", "in progress", "finalized", "out of scope"] as const;
export const STANDARD_COMPONENT_TYPES = [
    "USERS",
    "CLIENT",
    "SERVER",
    "DATABASE",
    "COMMUNICATION_INFRASTRUCTURE",
] as const;
export const ANCHOR_ORIENTATIONS = ["left", "top", "right", "bottom", "center"] as const;
