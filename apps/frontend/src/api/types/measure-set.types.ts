export interface MeasureSet {
    id: number;
    name: string;
    description: string;
    position: number;
    isDefault: boolean;
    projectId: number;
    createdAt: string;
    updatedAt: string;
}

export interface CreateMeasureSetRequest {
    name: string;
    description: string;
    projectId: number;
}

export interface UpdateMeasureSetRequest {
    id: number;
    name: string;
    description: string;
    projectId: number;
}

export interface ReorderMeasureSetsRequest {
    projectId: number;
    /** Ids of every measure set of the project, in the new order. */
    measureSetIds: number[];
}
