/**
 * Module that defines tests for the omitKeys helper.
 */
import { omitKeys } from "#utils/omit-keys.js";

describe("omitKeys", () => {
    it("returns a copy without the listed keys", () => {
        const source = { id: 1, number: 7, name: "x" };
        expect(omitKeys(source, ["number"])).toEqual({ id: 1, name: "x" });
        expect(source).toEqual({ id: 1, number: 7, name: "x" });
    });

    it("ignores keys the value does not have", () => {
        expect(omitKeys({ id: 1 }, ["number"])).toEqual({ id: 1 });
    });
});
