import Type, { type Static } from "typebox";
import {
    UTC_DATE_TIME_PATTERN,
    ATTACKERS,
    LANGUAGES,
    MAX_DESCRIPTION_LENGTH,
    MAX_NAME_LENGTH,
    NO_NUL_PATTERN,
    POINT_OF_ATTACK_TYPES,
    PROBABILITY_VALUE_MAX,
    PROBABILITY_VALUE_MIN,
} from "../constraints.js";
import { SCHEMA_BASE_URL } from "../schema-host.js";
import { KEY_PATTERNS, MAX_KEY_LENGTH } from "../keys.js";
import { literalUnion } from "../literal-union.js";

export const CATALOG_SCHEMA_ID = `${SCHEMA_BASE_URL}/catalog/1.json`;

const NameSchema = Type.String({ maxLength: MAX_NAME_LENGTH, pattern: NO_NUL_PATTERN });
// Only for names the database requires to be non-empty; the schema must never be stricter than the database.
const RequiredNameSchema = Type.String({ minLength: 1, maxLength: MAX_NAME_LENGTH, pattern: NO_NUL_PATTERN });
const DescriptionSchema = Type.String({ maxLength: MAX_DESCRIPTION_LENGTH, pattern: NO_NUL_PATTERN });
const CatalogPointOfAttackTypeSchema = literalUnion(POINT_OF_ATTACK_TYPES);
const AttackerSchema = literalUnion(ATTACKERS);
const ProbabilitySchema = Type.Integer({ minimum: PROBABILITY_VALUE_MIN, maximum: PROBABILITY_VALUE_MAX });

export const GeneratorSchema = Type.Object(
    {
        name: NameSchema,
        // Optional: builds without a release version leave it out.
        version: Type.Optional(NameSchema),
        // Always UTC, so a file reads the same in every time zone.
        exportedAt: Type.String({ format: "date-time", pattern: UTC_DATE_TIME_PATTERN }),
    },
    { additionalProperties: false }
);

const CatalogThreatSchema = Type.Object(
    {
        key: Type.String({ pattern: KEY_PATTERNS.catalogThreat, maxLength: MAX_KEY_LENGTH }),
        name: RequiredNameSchema,
        description: DescriptionSchema,
        pointOfAttack: CatalogPointOfAttackTypeSchema,
        attacker: AttackerSchema,
        probability: ProbabilitySchema,
        confidentiality: Type.Boolean(),
        integrity: Type.Boolean(),
        availability: Type.Boolean(),
    },
    { additionalProperties: false }
);

const CatalogMeasureSchema = Type.Object(
    {
        key: Type.String({ pattern: KEY_PATTERNS.catalogMeasure, maxLength: MAX_KEY_LENGTH }),
        name: RequiredNameSchema,
        description: DescriptionSchema,
        pointOfAttack: CatalogPointOfAttackTypeSchema,
        attacker: AttackerSchema,
        probability: Type.Union([ProbabilitySchema, Type.Null()]),
        confidentiality: Type.Boolean(),
        integrity: Type.Boolean(),
        availability: Type.Boolean(),
    },
    { additionalProperties: false }
);

export const CatalogFileV1Schema = Type.Object(
    {
        $schema: Type.Optional(Type.Literal(CATALOG_SCHEMA_ID)),
        generator: Type.Optional(GeneratorSchema),
        name: RequiredNameSchema,
        language: literalUnion(LANGUAGES),
        threats: Type.Array(CatalogThreatSchema),
        measures: Type.Array(CatalogMeasureSchema),
    },
    { $id: CATALOG_SCHEMA_ID, additionalProperties: false }
);

export type CatalogFileV1 = Static<typeof CatalogFileV1Schema>;
