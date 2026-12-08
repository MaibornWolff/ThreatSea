import { ProjectIdParam } from "#types/project.types.js";
import { POINTS_OF_ATTACK } from "./points-of-attack.types.js";
import { ATTACKERS } from "./attackers.types.js";
import { THREAT_STATUSES } from "./threat-statuses.types.js";
import {
    IsBoolean,
    IsDefined,
    IsEnum,
    IsInt,
    IsNotEmpty,
    IsOptional,
    IsString,
    Length,
    Max,
    Min,
} from "class-validator";
import {
    FIELD_MUST_BE_BOOLEAN_MESSAGE,
    FIELD_MUST_BE_INT_MESSAGE,
    FIELD_MUST_BE_ONE_OF_MESSAGE,
    FIELD_MUST_BE_STRING_MESSAGE,
    FIELD_MUST_EXIST_MESSAGE,
    INT_MUST_BE_BETWEEN_MESSAGE,
    MAX_DESCRIPTION_LENGTH,
    MAX_NAME_LENGTH,
    PARAM_MUST_BE_INT_MESSAGE,
    PARAM_MUST_EXIST_MESSAGE,
    PROBABILITY_VALUE_MAX,
    PROBABILITY_VALUE_MIN,
    STRING_MUST_NOT_BE_EMPTY_MESSAGE,
    STRING_TOO_LONG_MESSAGE,
} from "#middlewares/input-validations/validator-messages.js";
import { Type } from "class-transformer";
import { Trim } from "#middlewares/input-validations/trim.decorator.js";
import { ComponentType } from "./system.types.js";
import { AssetResponse } from "./asset.types.js";

export class ThreatIdParam extends ProjectIdParam {
    @IsDefined({ message: PARAM_MUST_EXIST_MESSAGE("threatId") })
    @Type(() => Number)
    @IsInt({ message: PARAM_MUST_BE_INT_MESSAGE("threatId") })
    threatId!: number;
}

export class UpdateThreatRequest {
    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("name") })
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("name") })
    @Trim()
    @IsNotEmpty({ message: STRING_MUST_NOT_BE_EMPTY_MESSAGE("name") })
    @Length(1, MAX_NAME_LENGTH, { message: STRING_TOO_LONG_MESSAGE("name", MAX_NAME_LENGTH) })
    name!: string;

    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("description") })
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("description") })
    @Trim()
    @Length(0, MAX_DESCRIPTION_LENGTH, { message: STRING_TOO_LONG_MESSAGE("description", MAX_DESCRIPTION_LENGTH) })
    description!: string;

    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("probability") })
    @IsInt({ message: FIELD_MUST_BE_INT_MESSAGE("probability") })
    @Min(PROBABILITY_VALUE_MIN, {
        message: INT_MUST_BE_BETWEEN_MESSAGE("probability", PROBABILITY_VALUE_MIN, PROBABILITY_VALUE_MAX),
    })
    @Max(PROBABILITY_VALUE_MAX, {
        message: INT_MUST_BE_BETWEEN_MESSAGE("probability", PROBABILITY_VALUE_MIN, PROBABILITY_VALUE_MAX),
    })
    probability!: number;

    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("confidentiality") })
    @IsBoolean({ message: FIELD_MUST_BE_BOOLEAN_MESSAGE("confidentiality") })
    confidentiality!: boolean;

    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("integrity") })
    @IsBoolean({ message: FIELD_MUST_BE_BOOLEAN_MESSAGE("integrity") })
    integrity!: boolean;

    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("availability") })
    @IsBoolean({ message: FIELD_MUST_BE_BOOLEAN_MESSAGE("availability") })
    availability!: boolean;

    @IsDefined({ message: FIELD_MUST_EXIST_MESSAGE("status") })
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("status") })
    @IsEnum(THREAT_STATUSES, {
        message: FIELD_MUST_BE_ONE_OF_MESSAGE("status", Object.values(THREAT_STATUSES)),
    })
    status!: THREAT_STATUSES;
}

/**
 * Body of the create endpoint: every field is an optional refinement override.
 * A missing name defaults to the immutable generic threat's name, a missing description
 * stays empty (generic threat descriptions are deliberately not inherited), and missing
 * assessment values default to the catalogue threat's values.
 */
export class CreateThreatRequest {
    @IsOptional()
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("name") })
    @Trim()
    @IsNotEmpty({ message: STRING_MUST_NOT_BE_EMPTY_MESSAGE("name") })
    @Length(1, MAX_NAME_LENGTH, { message: STRING_TOO_LONG_MESSAGE("name", MAX_NAME_LENGTH) })
    name?: string;

    @IsOptional()
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("description") })
    @Trim()
    @Length(0, MAX_DESCRIPTION_LENGTH, { message: STRING_TOO_LONG_MESSAGE("description", MAX_DESCRIPTION_LENGTH) })
    description?: string;

    @IsOptional()
    @IsInt({ message: FIELD_MUST_BE_INT_MESSAGE("probability") })
    @Min(PROBABILITY_VALUE_MIN, {
        message: INT_MUST_BE_BETWEEN_MESSAGE("probability", PROBABILITY_VALUE_MIN, PROBABILITY_VALUE_MAX),
    })
    @Max(PROBABILITY_VALUE_MAX, {
        message: INT_MUST_BE_BETWEEN_MESSAGE("probability", PROBABILITY_VALUE_MIN, PROBABILITY_VALUE_MAX),
    })
    probability?: number;

    @IsOptional()
    @IsBoolean({ message: FIELD_MUST_BE_BOOLEAN_MESSAGE("confidentiality") })
    confidentiality?: boolean;

    @IsOptional()
    @IsBoolean({ message: FIELD_MUST_BE_BOOLEAN_MESSAGE("integrity") })
    integrity?: boolean;

    @IsOptional()
    @IsBoolean({ message: FIELD_MUST_BE_BOOLEAN_MESSAGE("availability") })
    availability?: boolean;

    @IsOptional()
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("status") })
    @IsEnum(THREAT_STATUSES, {
        message: FIELD_MUST_BE_ONE_OF_MESSAGE("status", Object.values(THREAT_STATUSES)),
    })
    status?: THREAT_STATUSES;
}

export interface ThreatResponse extends UpdateThreatRequest {
    id: number;
    number: number;
    projectId: number;
    genericThreatId: number;
    pointOfAttackId: string;
    pointOfAttack: POINTS_OF_ATTACK;
    attacker: ATTACKERS;
    createdAt: string;
    updatedAt: string;
}

export interface ExtendedThreatResponse extends ThreatResponse {
    genericThreatName: string;
    genericThreatNumber: number;
    genericThreatDescription: string;
    componentName: string | null;
    componentType: number | ComponentType | null;
    interfaceName: string | null;
    assets: AssetResponse[];
}
