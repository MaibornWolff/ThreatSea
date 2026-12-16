import { pointerOf } from "../src/issues.js";
import { walkDocument } from "../src/walk.js";

function visits(root: unknown, decide?: (pointer: string) => "skip" | "stop" | void): string[] {
    const visited: string[] = [];
    walkDocument(root, (value, path, depth) => {
        const pointer = pointerOf(path);
        visited.push(`${pointer}@${depth}=${JSON.stringify(value)}`);
        return decide?.(pointer);
    });
    return visited;
}

describe("walkDocument", () => {
    it("visits every value depth-first in key and index order, with depth and pointer", () => {
        expect(visits({ a: [1, "x"], b: { c: null } })).toEqual([
            '@1={"a":[1,"x"],"b":{"c":null}}',
            '/a@2=[1,"x"]',
            "/a/0@3=1",
            '/a/1@3="x"',
            '/b@2={"c":null}',
            "/b/c@3=null",
        ]);
    });

    it("visits a primitive root alone", () => {
        expect(visits(5)).toEqual(["@1=5"]);
    });

    it("escapes pointer segments", () => {
        expect(visits({ "a/b": { "c~d": true } })).toEqual([
            '@1={"a/b":{"c~d":true}}',
            '/a~1b@2={"c~d":true}',
            "/a~1b/c~0d@3=true",
        ]);
    });

    it("does not enter the children of a value marked skip", () => {
        expect(visits({ a: [1, 2], b: 3 }, (pointer) => (pointer === "/a" ? "skip" : undefined))).toEqual([
            '@1={"a":[1,2],"b":3}',
            "/a@2=[1,2]",
            "/b@2=3",
        ]);
    });

    it("ends the walk at a value marked stop", () => {
        expect(visits({ a: [1, 2], b: 3 }, (pointer) => (pointer === "/a/0" ? "stop" : undefined))).toEqual([
            '@1={"a":[1,2],"b":3}',
            "/a@2=[1,2]",
            "/a/0@3=1",
        ]);
    });

    it("keeps the pointer of a container valid after the walk moves on", () => {
        const kept: { path: Parameters<typeof pointerOf>[0]; value: unknown }[] = [];
        walkDocument({ list: [{ name: "first" }, "second", 3] }, (value, path) => {
            if (typeof value !== "number") {
                kept.push({ path, value });
            }
        });
        expect(kept.map(({ path }) => pointerOf(path))).toEqual(["", "/list", "/list/0", "/list/0/name", "/list/1"]);
    });

    it("walks a 10,000-deep nested array without overflowing the stack", () => {
        let nested: unknown = [];
        for (let level = 1; level < 10_000; level++) {
            nested = [nested];
        }
        let deepest = 0;
        walkDocument(nested, (_value, _path, depth) => {
            deepest = Math.max(deepest, depth);
        });
        expect(deepest).toBe(10_000);
    });
});
