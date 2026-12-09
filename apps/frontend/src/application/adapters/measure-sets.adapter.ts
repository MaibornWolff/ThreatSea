/**
 * @module measure-sets.adapter - Defines the adapter
 *     for the measure sets.
 */
import { createEntityAdapter } from "@reduxjs/toolkit";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { compareMeasureSetsByPosition } from "#utils/measure-sets.ts";

/** Keeps the measure sets in their display order. */
export const measureSetsAdapter = createEntityAdapter<MeasureSet>({
    sortComparer: compareMeasureSetsByPosition,
});
