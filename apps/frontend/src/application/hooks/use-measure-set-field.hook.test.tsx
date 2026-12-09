import { renderHook } from "@testing-library/react";
import { createMeasureSet } from "#test-utils/builders.ts";
import { mockUseMeasureSets } from "#test-utils/mock-hooks.ts";
import { useMeasureSetField } from "./use-measure-set-field.hook";

const defaultSet = createMeasureSet({ id: 7, name: "Default", position: 0, isDefault: true });
const otherSet = createMeasureSet({ id: 8, name: "Other", position: 1 });

const renderField = (selectedMeasureSetId: number | "") => {
    const getValues = vi.fn(() => ({ measureSetId: selectedMeasureSetId }));
    const setValue = vi.fn<(name: "measureSetId", value: number) => void>();
    const { result } = renderHook(() => useMeasureSetField({ projectId: 1, getValues, setValue }));
    return { result, setValue };
};

describe("useMeasureSetField", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("loads the measure sets of the project", () => {
        const loadMeasureSets = vi.fn();
        mockUseMeasureSets({ loadMeasureSets });

        renderField("");

        expect(loadMeasureSets).toHaveBeenCalled();
    });

    it("returns the measure sets to choose from", () => {
        mockUseMeasureSets({ items: [defaultSet, otherSet], defaultMeasureSet: defaultSet });

        const { result } = renderField(otherSet.id);

        expect(result.current.measureSets).toEqual([defaultSet, otherSet]);
    });

    it("preselects the default set while no measure set is chosen", () => {
        mockUseMeasureSets({ items: [defaultSet, otherSet], defaultMeasureSet: defaultSet });

        const { setValue } = renderField("");

        expect(setValue).toHaveBeenCalledWith("measureSetId", defaultSet.id);
    });

    it("keeps the measure set the user already chose", () => {
        mockUseMeasureSets({ items: [defaultSet, otherSet], defaultMeasureSet: defaultSet });

        const { setValue } = renderField(otherSet.id);

        expect(setValue).not.toHaveBeenCalled();
    });

    it("preselects nothing before the default set is known", () => {
        mockUseMeasureSets({ items: [], defaultMeasureSet: undefined });

        const { setValue } = renderField("");

        expect(setValue).not.toHaveBeenCalled();
    });
});
