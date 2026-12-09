/** The part of a measure set that decides where it is displayed. */
interface MeasureSetOrder {
    id: number;
    position: number;
}

/**
 * Orders measure sets by their position. The backend allows equal positions,
 * so the id breaks ties the same way the backend does.
 */
export const compareMeasureSetsByPosition = (first: MeasureSetOrder, second: MeasureSetOrder) =>
    first.position - second.position || first.id - second.id;
