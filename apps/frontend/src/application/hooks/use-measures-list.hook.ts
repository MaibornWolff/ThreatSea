import { useEffect, useMemo } from "react";
import { useMeasures } from "./use-measures.hook";

export const useMeasuresList = ({ projectId }: { projectId: number }) => {
    const { isPending, items, loadMeasures, deleteMeasure } = useMeasures({
        projectId,
    });

    useEffect(() => {
        loadMeasures();
    }, [projectId, loadMeasures]);

    // Deterministic initial order; searching and per-column sorting are handled by the data grid.
    const sortedItems = useMemo(
        () =>
            items.toSorted((first, second) =>
                first.name.localeCompare(second.name, undefined, { sensitivity: "base" })
            ),
        [items]
    );

    return {
        deleteMeasure,
        isPending,
        measures: sortedItems,
    };
};
