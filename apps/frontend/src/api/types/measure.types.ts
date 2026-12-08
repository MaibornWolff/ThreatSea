export interface CreateMeasureRequest {
    name: string;
    description: string;
    /** The measure set the measure belongs to. The backend uses the default set when omitted. */
    measureSetId?: number;
    projectId: number;
    catalogMeasureId?: number;
}

export type UpdateMeasureRequest = Partial<Omit<CreateMeasureRequest, "catalogMeasureId">> & {
    id: number;
    projectId: number;
};

export interface Measure {
    id: number;
    name: string;
    description: string;
    measureSetId: number;
    projectId: number;
    catalogMeasureId: number | null;
    createdAt: Date;
    updatedAt: Date;
}
