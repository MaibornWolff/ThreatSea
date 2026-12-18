import { STANDARD_COMPONENT_TYPES, type StandardIcon } from "#api/types/standard-component.types.ts";
import {
    normalizeLegacyStandardSymbol as normalizeLegacyStandardSymbolInPackage,
    STANDARD_ICON_DATA_URLS,
    standardComponentTypeForSymbol,
} from "@repo/project-format/standard-icons";

export const STANDARD_ICON_IMAGES: Record<STANDARD_COMPONENT_TYPES, string> = STANDARD_ICON_DATA_URLS;

/**
 * Resolves a `symbol` to its standard icon type, or null for a custom image. Handles all stored
 * forms (inline data URL and legacy asset paths) — a direct compare to STANDARD_ICON_IMAGES
 * matches only the data-URL form.
 */
export const standardIconTypeForSymbol = (symbol: string | null | undefined): STANDARD_COMPONENT_TYPES | null =>
    standardComponentTypeForSymbol(symbol) as STANDARD_COMPONENT_TYPES | null;

/** True when the symbol is any of the standard icons, in any stored form. */
export const isStandardIconSymbol = (symbol: string | null | undefined): boolean =>
    standardIconTypeForSymbol(symbol) !== null;

// Old builds stored asset paths; the hashed files are gone and absolute URLs fail backend validation.
export const normalizeLegacyStandardSymbol = <T extends string | null | undefined>(symbol: T): T | string =>
    symbol ? normalizeLegacyStandardSymbolInPackage(symbol) : symbol;

export const SELECTABLE_STANDARD_ICONS: StandardIcon[] = [
    STANDARD_COMPONENT_TYPES.USERS,
    STANDARD_COMPONENT_TYPES.CLIENT,
    STANDARD_COMPONENT_TYPES.SERVER,
    STANDARD_COMPONENT_TYPES.DATABASE,
];

export const STANDARD_ICON_LABEL_KEYS: Record<StandardIcon, string> = {
    [STANDARD_COMPONENT_TYPES.USERS]: "Users",
    [STANDARD_COMPONENT_TYPES.CLIENT]: "Client",
    [STANDARD_COMPONENT_TYPES.SERVER]: "Server",
    [STANDARD_COMPONENT_TYPES.DATABASE]: "Database",
};
