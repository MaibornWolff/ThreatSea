import type { APIRequestContext } from "@playwright/test";
import type { System } from "#api/types/system.types.ts";
import { fetchApi } from "./api.utils.ts";

export async function getSystem(request: APIRequestContext, token: string, projectId: number): Promise<System> {
    return fetchApi(request, token, "GET", `/projects/${projectId}/system`);
}
