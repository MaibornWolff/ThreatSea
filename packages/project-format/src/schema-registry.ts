import type { TSchema } from "typebox";
import { CatalogFileV1Schema } from "./catalog/v1.schema.js";
import { ProjectFileV1Schema } from "./project/v1.schema.js";

export interface RegisteredSchema {
    kind: "catalog" | "project";
    version: number;
    schema: TSchema;
}

export const REGISTERED_SCHEMAS: RegisteredSchema[] = [
    { kind: "catalog", version: 1, schema: CatalogFileV1Schema },
    { kind: "project", version: 1, schema: ProjectFileV1Schema },
];
