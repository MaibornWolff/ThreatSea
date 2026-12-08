/**
 * @module measure-sets.adapter - Defines the adapter
 *     for the measure sets.
 */
import { createEntityAdapter } from "@reduxjs/toolkit";
import type { MeasureSet } from "#api/types/measure-set.types.ts";

/**
 * Keeps the measure sets in their display order. The backend allows equal
 * positions, so the id breaks ties the same way the backend does.
 */
export const measureSetsAdapter = createEntityAdapter<MeasureSet>({
    sortComparer: (a, b) => a.position - b.position || a.id - b.id,
});
