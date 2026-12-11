import { ProjectIdParam } from "#types/project.types.js";
import { ArrayUnique, IsArray, IsDefined, IsInt, IsNotEmpty, IsString, MaxLength, ValidateIf } from "class-validator";
import { Type } from "class-transformer";
import {
    FIELD_MUST_BE_ARRAY_MESSAGE,
    FIELD_MUST_BE_INT_MESSAGE,
    FIELD_MUST_BE_STRING_MESSAGE,
    FIELD_MUST_EXIST_MESSAGE,
    MAX_MEASURE_SET_DESCRIPTION_LENGTH,
    MAX_MEASURE_SET_NAME_LENGTH,
    PARAM_MUST_BE_INT_MESSAGE,
    PARAM_MUST_EXIST_MESSAGE,
    STRING_MUST_NOT_BE_EMPTY_MESSAGE,
    STRING_TOO_LONG_MESSAGE,
} from "#middlewares/input-validations/validator-messages.js";
import { Trim } from "#middlewares/input-validations/trim.decorator.js";
import { LANGUAGES } from "#types/languages.type.js";

/**
 * Name of the default measure set of a project, by the language of its catalog.
 * Keep in sync with the CASE in drizzle/0012_measure-sets.sql.
 */
export const DEFAULT_MEASURE_SET_NAMES: Record<LANGUAGES, string> = {
    [LANGUAGES.EN]: "Default",
    [LANGUAGES.DE]: "Standard",
};

export class MeasureSetIdParam extends ProjectIdParam {
    @IsDefined({ message: PARAM_MUST_EXIST_MESSAGE("measureSetId") })
    @Type(() => Number)
    @IsInt({ message: PARAM_MUST_BE_INT_MESSAGE("measureSetId") })
    measureSetId!: number;
}

export class UpdateMeasureSetRequest {
    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("name") })
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("name") })
    @Trim()
    @IsNotEmpty({ message: STRING_MUST_NOT_BE_EMPTY_MESSAGE("name") })
    @MaxLength(MAX_MEASURE_SET_NAME_LENGTH, {
        message: STRING_TOO_LONG_MESSAGE("name", MAX_MEASURE_SET_NAME_LENGTH),
    })
    name!: string;

    // Validated whenever present, so an explicit null is rejected instead of reaching the NOT NULL column.
    @ValidateIf((request: UpdateMeasureSetRequest) => request.description !== undefined)
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("description") })
    @Trim()
    @MaxLength(MAX_MEASURE_SET_DESCRIPTION_LENGTH, {
        message: STRING_TOO_LONG_MESSAGE("description", MAX_MEASURE_SET_DESCRIPTION_LENGTH),
    })
    description?: string;
}

export class CreateMeasureSetRequest extends UpdateMeasureSetRequest {}

export class ReorderMeasureSetsRequest {
    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("measureSetIds") })
    @IsArray({ message: FIELD_MUST_BE_ARRAY_MESSAGE("measureSetIds") })
    @IsInt({ each: true, message: FIELD_MUST_BE_INT_MESSAGE("measureSetIds", "in every item") })
    @ArrayUnique({ message: "Field measureSetIds must not contain duplicates" })
    measureSetIds!: number[];
}

export interface MeasureSetResponse {
    id: number;
    name: string;
    description: string;
    position: number;
    isDefault: boolean;
    projectId: number;
    createdAt: string;
    updatedAt: string;
}
