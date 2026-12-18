import { readFileSync } from "node:fs";
import path from "node:path";
import { SYSTEM_COMPONENT_SYMBOL_PATTERN } from "../src/constraints.js";
import {
    normalizeLegacyStandardSymbol,
    STANDARD_ICON_DATA_URLS,
    standardComponentTypeForSymbol,
} from "../src/standard-icons.js";

const IMAGE_FILE_NAMES = {
    USERS: "user.png",
    CLIENT: "desktop.png",
    SERVER: "server.png",
    DATABASE: "database.png",
    COMMUNICATION_INFRASTRUCTURE: "communication-infrastructure.png",
} as const;

describe("STANDARD_ICON_DATA_URLS", () => {
    it("holds PNG data URLs accepted as system component symbols", () => {
        expect(STANDARD_ICON_DATA_URLS.SERVER.startsWith("data:image/png;base64,")).toBe(true);
        expect(STANDARD_ICON_DATA_URLS.SERVER).toMatch(SYSTEM_COMPONENT_SYMBOL_PATTERN);
    });

    it.each(Object.entries(IMAGE_FILE_NAMES))("%s equals the base64 of images/%s", (type, fileName) => {
        const bytes = readFileSync(path.resolve(import.meta.dirname, "../images", fileName));
        expect(STANDARD_ICON_DATA_URLS[type as keyof typeof IMAGE_FILE_NAMES]).toBe(
            `data:image/png;base64,${bytes.toString("base64")}`
        );
    });
});

describe("standardComponentTypeForSymbol", () => {
    it.each([
        ["/user.png", "USERS"],
        ["/user.5004f23f.png", "USERS"],
        ["https://host/assets/user-hjWurOPg.png?v=2", "USERS"],
        ["/desktop.png", "CLIENT"],
    ])("maps %s to %s", (symbol, expected) => {
        expect(standardComponentTypeForSymbol(symbol)).toBe(expected);
    });

    it("recognises no standard type in a symbol of 80,000 question marks and a newline, in under a second", () => {
        const symbol = `${"?".repeat(80_000)}\n`;
        const start = performance.now();
        const type = standardComponentTypeForSymbol(symbol);
        const elapsed = performance.now() - start;
        expect(type).toBeNull();
        expect(elapsed).toBeLessThan(1000);
    });

    it("cuts a standard icon path at its query or fragment", () => {
        expect(standardComponentTypeForSymbol("/icons/server.png?v=1#x")).toBe("SERVER");
    });

    it("maps a standard data URL to its type", () => {
        expect(standardComponentTypeForSymbol(STANDARD_ICON_DATA_URLS.DATABASE)).toBe("DATABASE");
    });

    it.each([["data:image/png;base64,AAAA"], ["/other.png"], [""], [null], [undefined]])(
        "returns null for %s",
        (symbol) => {
            expect(standardComponentTypeForSymbol(symbol)).toBeNull();
        }
    );
});

describe("normalizeLegacyStandardSymbol", () => {
    it("replaces a legacy path with the data URL", () => {
        expect(normalizeLegacyStandardSymbol("/server.png")).toBe(STANDARD_ICON_DATA_URLS.SERVER);
    });

    it("returns a custom data URL unchanged", () => {
        expect(normalizeLegacyStandardSymbol("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    });
});
