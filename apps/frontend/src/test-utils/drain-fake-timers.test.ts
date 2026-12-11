/**
 * @module drain-fake-timers - Guards the "drain fake timers before restoring real ones" rule.
 *
 * jsdom drives requestAnimationFrame and its focus fixup from one internal
 * interval, created with whatever `setInterval` is global at that moment and
 * only re-created once it has fired and cleared itself. If a test triggers it
 * while fake timers are installed, `vi.useRealTimers()` discards that interval
 * unfired and jsdom never schedules a new one. The suite runs with
 * `isolate: false`, so every later test file shares that window: its
 * animation frames never fire, and the failures depend on file order.
 *
 * Calling `vi.runOnlyPendingTimers()` right before `vi.useRealTimers()` lets
 * the interval fire and clear itself. Nothing may run between the drain and
 * the restore: a DOM change while an element has focus (e.g. `cleanup()`
 * unmounting it) re-arms the interval on the fake clock. `vi.clearAllTimers()`
 * does not help — it drops the interval just the same. See the Testing
 * section of AGENTS.md.
 */

// Raw sources of every test file, resolved by Vite at transform time — no
// filesystem access or node types needed.
const testSources = import.meta.glob("/src/**/*.{test,spec}.{ts,tsx}", {
    query: "?raw",
    import: "default",
    eager: true,
}) as Record<string, string>;

// Built from parts so this file's own source does not match the pattern.
const RESTORE_REAL_TIMERS = new RegExp(String.raw`vi\.use` + "RealTimers\\(");
const DRAIN_PENDING_TIMERS = new RegExp(String.raw`vi\.run(OnlyPending|All)Timers(Async)?\(`);

const SELF = "/src/test-utils/drain-fake-timers.test.ts";

// Assembled at runtime for the same reason the pattern is.
const restoreCall = "vi.use" + "RealTimers();";

const findUndrainedRestores = (source: string): number[] => {
    const lines = source.split("\n");
    return lines.flatMap((line, index) => {
        if (!RESTORE_REAL_TIMERS.test(line)) {
            return [];
        }
        const previousStatement = lines
            .slice(0, index)
            .reverse()
            .find((candidate) => candidate.trim() !== "");
        return previousStatement !== undefined && DRAIN_PENDING_TIMERS.test(previousStatement) ? [] : [index + 1];
    });
};

describe("test-suite conventions", () => {
    it("accepts a restore of real timers only when pending timers are drained right before it", () => {
        expect(findUndrainedRestores(["vi.runOnlyPendingTimers();", restoreCall].join("\n"))).toEqual([]);
        expect(findUndrainedRestores(["act(() => vi.runAllTimers());", "", restoreCall].join("\n"))).toEqual([]);
        expect(findUndrainedRestores(["await vi.runOnlyPendingTimersAsync();", restoreCall].join("\n"))).toEqual([]);

        expect(findUndrainedRestores(restoreCall)).toEqual([1]);
        expect(findUndrainedRestores(["afterEach(() => {", restoreCall].join("\n"))).toEqual([2]);
        expect(findUndrainedRestores(["vi.clearAllTimers();", restoreCall].join("\n"))).toEqual([2]);
        expect(findUndrainedRestores(["vi.runOnlyPendingTimers();", "cleanup();", restoreCall].join("\n"))).toEqual([
            3,
        ]);
    });

    it("every test file drains pending fake timers before restoring real ones", () => {
        const offenders = Object.entries(testSources)
            .filter(([filePath]) => filePath !== SELF)
            .flatMap(([filePath, source]) => findUndrainedRestores(source).map((line) => `${filePath}:${line}`));

        expect(
            offenders,
            `These test files restore real timers without draining pending fake timers first. Under isolate: false ` +
                `that can stall requestAnimationFrame for every later test file. Call vi.runOnlyPendingTimers() ` +
                `right before vi.useRealTimers() — see the Testing section of AGENTS.md.`
        ).toEqual([]);
    });
});
