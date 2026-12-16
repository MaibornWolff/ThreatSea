import type { STANDARD_COMPONENT_TYPES } from "./constraints.js";
import { STANDARD_ICON_DATA_URLS_GENERATED } from "./standard-icons.generated.js";

export type StandardComponentType = (typeof STANDARD_COMPONENT_TYPES)[number];

export const STANDARD_ICON_DATA_URLS: Record<StandardComponentType, string> = STANDARD_ICON_DATA_URLS_GENERATED;

const STANDARD_ICON_FILE_NAME_TO_TYPE: Record<string, StandardComponentType> = {
    user: "USERS",
    desktop: "CLIENT",
    server: "SERVER",
    database: "DATABASE",
    "communication-infrastructure": "COMMUNICATION_INFRASTRUCTURE",
};

const STANDARD_ICON_DATA_URL_TO_TYPE = new Map<string, StandardComponentType>(
    Object.entries(STANDARD_ICON_DATA_URLS).map(([type, dataUrl]) => [dataUrl, type as StandardComponentType])
);

// e.g. "/user.png", webpack "/user.5004f23f.png", Vite "https://host/assets/user-hjWurOPg.png?v=2".
const LEGACY_STANDARD_ICON_PATH_PATTERN = new RegExp(
    `/(${Object.keys(STANDARD_ICON_FILE_NAME_TO_TYPE).join("|")})(?:[.-][\\w-]+)?\\.png$`,
    "i"
);

export const standardComponentTypeForSymbol = (symbol: string | null | undefined): StandardComponentType | null => {
    if (!symbol) {
        return null;
    }
    const typeByDataUrl = STANDARD_ICON_DATA_URL_TO_TYPE.get(symbol);
    if (typeByDataUrl) {
        return typeByDataUrl;
    }
    const cutAt = [symbol.indexOf("?"), symbol.indexOf("#")].filter((index) => index !== -1);
    const pathname = cutAt.length > 0 ? symbol.slice(0, Math.min(...cutAt)) : symbol;
    const fileName = pathname.match(LEGACY_STANDARD_ICON_PATH_PATTERN)?.[1]?.toLowerCase();
    return fileName ? (STANDARD_ICON_FILE_NAME_TO_TYPE[fileName] ?? null) : null;
};

export const normalizeLegacyStandardSymbol = (symbol: string): string => {
    const type = standardComponentTypeForSymbol(symbol);
    return type ? STANDARD_ICON_DATA_URLS[type] : symbol;
};
