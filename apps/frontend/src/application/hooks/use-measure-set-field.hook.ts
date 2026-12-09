import { useEffect } from "react";
import { useMeasureSets } from "./use-measure-sets.hook.ts";

/**
 * The part of a form that holds the measure set of a measure. It is described structurally
 * so that the hook does not depend on the form library; the `getValues()` and `setValue()`
 * of react-hook-form fit it.
 */
interface MeasureSetFormField {
    getValues: () => { measureSetId: number | "" };
    setValue: (name: "measureSetId", value: number) => void;
}

/**
 * Loads the measure sets of the project for the measure set field of a measure form
 * and preselects the default set for a measure that has none yet.
 *
 * @returns The measure sets to choose from, in display order.
 */
export const useMeasureSetField = ({ projectId, getValues, setValue }: { projectId: number } & MeasureSetFormField) => {
    const { items: measureSets, defaultMeasureSet, loadMeasureSets } = useMeasureSets({ projectId });

    useEffect(() => {
        loadMeasureSets();
    }, [loadMeasureSets]);

    // A new measure starts in the default set. The sets load asynchronously, so preselect
    // once the default set is known, and never override a choice the user already made.
    useEffect(() => {
        if (defaultMeasureSet !== undefined && getValues().measureSetId === "") {
            setValue("measureSetId", defaultMeasureSet.id);
        }
    }, [defaultMeasureSet, getValues, setValue]);

    return { measureSets };
};
