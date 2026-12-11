import type { APIRequestContext } from "@playwright/test";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { fetchApi } from "../utils/api.utils.ts";

/** The measure sets of a project in display order. A new project starts with its default set. */
export async function getMeasureSets(
    request: APIRequestContext,
    token: string,
    projectId: number
): Promise<MeasureSet[]> {
    return fetchApi(request, token, "GET", `/projects/${projectId}/system/measureSets`);
}

/** Appends a measure set to the end of the project's order. The description is optional. */
export async function createMeasureSet(
    request: APIRequestContext,
    token: string,
    projectId: number,
    name: string,
    description?: string
): Promise<MeasureSet> {
    return fetchApi(request, token, "POST", `/projects/${projectId}/system/measureSets`, { name, description });
}

/** Appends the measure sets one after the other, so they end up in the given order. */
export async function createMeasureSets(
    request: APIRequestContext,
    token: string,
    projectId: number,
    names: string[]
): Promise<MeasureSet[]> {
    const results: MeasureSet[] = [];
    for (const name of names) {
        results.push(await createMeasureSet(request, token, projectId, name));
    }
    return results;
}
