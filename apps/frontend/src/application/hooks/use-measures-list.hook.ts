import { useEffect, useMemo } from "react";
import type { MeasureWithSet } from "#application/selectors/measures.selectors.ts";
import { useMeasures } from "./use-measures.hook";
import { useMeasureSets } from "./use-measure-sets.hook";

export const useMeasuresList = ({ projectId }: { projectId: number }) => {
    const { isPending, items, loadMeasures, deleteMeasure } = useMeasures({
        projectId,
    });
    const { loadMeasureSets } = useMeasureSets({ projectId });

    useEffect(() => {
        loadMeasures();
    }, [projectId, loadMeasures]);

    // The set name and position of every measure come from the measure sets.
    useEffect(() => {
        loadMeasureSets();
    }, [projectId, loadMeasureSets]);

    // Deterministic initial order; searching and per-column sorting are handled by the data grid.
    const sortedItems = useMemo(
        () =>
            items.toSorted((a: MeasureWithSet, b: MeasureWithSet) =>
                a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
            ),
        [items]
    );

    return {
        deleteMeasure,
        isPending,
        measures: sortedItems,
    };
};
