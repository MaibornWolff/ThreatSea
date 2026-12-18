import Type, { type Static } from "typebox";
import { Compile } from "typebox/compile";
import { CATALOG_SCHEMA_ID, CatalogFileV1Schema, GeneratorSchema } from "../catalog/v1.schema.js";
import {
    DATE_PATTERN,
    ANCHOR_ORIENTATIONS,
    ATTACKERS,
    CIA_VALUE_MAX,
    CIA_VALUE_MIN,
    CONFIDENTIALITY_LEVELS,
    CUSTOM_COMPONENT_TYPE_POINTS_OF_ATTACK,
    DAMAGE_VALUE_MAX,
    DAMAGE_VALUE_MIN,
    IMAGE_DATA_URL_PATTERN,
    LINE_OF_TOLERANCE_GREEN_VALUES,
    LINE_OF_TOLERANCE_RED_VALUES,
    MAX_DESCRIPTION_LENGTH,
    MAX_NAME_LENGTH,
    MAX_POINT_OF_ATTACK_ID_LENGTH,
    MAX_SYMBOL_LENGTH,
    NO_NUL_PATTERN,
    PROBABILITY_VALUE_MAX,
    PROBABILITY_VALUE_MIN,
    STANDARD_COMPONENT_TYPES,
    STANDARD_ICONS,
    THREAT_STATUSES,
} from "../constraints.js";
import "../formats.js";
import { SCHEMA_BASE_URL } from "../schema-host.js";
import { KEY_PATTERNS, MAX_KEY_LENGTH } from "../keys.js";
import { literalUnion } from "../literal-union.js";

export const PROJECT_SCHEMA_ID = `${SCHEMA_BASE_URL}/project/1.json`;

// JSON Schema patterns have no flags, so a /i RegExp is expanded letter by letter; supports only plain sources (no \u/\x/\p escapes, no named groups, class ranges are not case-expanded).
export function toPattern(expression: RegExp): string {
    if (!expression.flags.includes("i")) {
        return expression.source;
    }
    let pattern = "";
    let insideClass = false;
    const source = expression.source;
    for (let index = 0; index < source.length; index++) {
        const character = source[index] as string;
        if (character === "\\") {
            pattern += character + (source[index + 1] ?? "");
            index++;
        } else if (character === "[") {
            insideClass = true;
            pattern += character;
        } else if (character === "]") {
            insideClass = false;
            pattern += character;
        } else if (!insideClass && /[a-z]/i.test(character)) {
            pattern += `[${character.toLowerCase()}${character.toUpperCase()}]`;
        } else {
            pattern += character;
        }
    }
    return pattern;
}

const NameSchema = Type.String({ maxLength: MAX_NAME_LENGTH, pattern: NO_NUL_PATTERN });
// Only for names the database requires to be non-empty; the schema must never be stricter than the database.
const RequiredNameSchema = Type.String({ minLength: 1, maxLength: MAX_NAME_LENGTH, pattern: NO_NUL_PATTERN });
const DescriptionSchema = Type.String({ maxLength: MAX_DESCRIPTION_LENGTH, pattern: NO_NUL_PATTERN });
// Text that lives only in the stored system JSON has no length limit there; the request body limit bounds it.
const SystemTextSchema = Type.String({ pattern: NO_NUL_PATTERN });
const SystemIdSchema = Type.String({ minLength: 1, maxLength: MAX_NAME_LENGTH, pattern: NO_NUL_PATTERN });
const PointOfAttackIdSchema = Type.String({
    minLength: 1,
    maxLength: MAX_POINT_OF_ATTACK_ID_LENGTH,
    pattern: NO_NUL_PATTERN,
});
const ComponentKeySchema = Type.String({ pattern: KEY_PATTERNS.component, maxLength: MAX_KEY_LENGTH });
const AssetKeySchema = Type.String({ pattern: KEY_PATTERNS.asset, maxLength: MAX_KEY_LENGTH });
const GenericThreatKeySchema = Type.String({ pattern: KEY_PATTERNS.genericThreat, maxLength: MAX_KEY_LENGTH });
const ThreatKeySchema = Type.String({ pattern: KEY_PATTERNS.threat, maxLength: MAX_KEY_LENGTH });
const MeasureKeySchema = Type.String({ pattern: KEY_PATTERNS.measure, maxLength: MAX_KEY_LENGTH });
const CiaValueSchema = Type.Integer({ minimum: CIA_VALUE_MIN, maximum: CIA_VALUE_MAX });
const ProbabilitySchema = Type.Integer({ minimum: PROBABILITY_VALUE_MIN, maximum: PROBABILITY_VALUE_MAX });
const DamageSchema = Type.Integer({ minimum: DAMAGE_VALUE_MIN, maximum: DAMAGE_VALUE_MAX });
const AttackerSchema = literalUnion(ATTACKERS);
const StandardIconSchema = literalUnion(STANDARD_ICONS);
// Communication interfaces are entities of their own, never a point of attack or a component type's entry.
const PointOfAttackTypeSchema = literalUnion(CUSTOM_COMPONENT_TYPE_POINTS_OF_ATTACK);

const ProjectDetailsSchema = Type.Object(
    {
        name: RequiredNameSchema,
        description: DescriptionSchema,
        confidentialityLevel: literalUnion(CONFIDENTIALITY_LEVELS),
        lineOfToleranceGreen: literalUnion(LINE_OF_TOLERANCE_GREEN_VALUES),
        lineOfToleranceRed: literalUnion(LINE_OF_TOLERANCE_RED_VALUES),
    },
    { additionalProperties: false }
);

const ComponentTypeSchema = Type.Object(
    {
        key: Type.String({ pattern: KEY_PATTERNS.componentType, maxLength: MAX_KEY_LENGTH }),
        name: NameSchema,
        pointsOfAttack: Type.Array(PointOfAttackTypeSchema, { minItems: 1, uniqueItems: true }),
        symbol: Type.Optional(
            Type.String({ pattern: toPattern(IMAGE_DATA_URL_PATTERN), maxLength: MAX_SYMBOL_LENGTH })
        ),
        standardIcon: Type.Optional(StandardIconSchema),
    },
    { additionalProperties: false }
);

const ComponentSchema = Type.Object(
    {
        key: ComponentKeySchema,
        id: SystemIdSchema,
        name: SystemTextSchema,
        description: Type.Optional(SystemTextSchema),
        type: Type.Union([
            literalUnion(STANDARD_COMPONENT_TYPES),
            Type.String({ pattern: KEY_PATTERNS.componentType, maxLength: MAX_KEY_LENGTH }),
        ]),
        // Any number: the editor's 5-pixel grid is a convenience, not a rule.
        x: Type.Number(),
        y: Type.Number(),
        symbol: Type.Optional(
            Type.String({ pattern: toPattern(IMAGE_DATA_URL_PATTERN), maxLength: MAX_SYMBOL_LENGTH })
        ),
    },
    { additionalProperties: false }
);

const CommunicationInterfaceSchema = Type.Object(
    {
        id: PointOfAttackIdSchema,
        component: ComponentKeySchema,
        name: SystemTextSchema,
        // The editor stores the short name of a Material icon, e.g. "DeviceHub".
        icon: Type.Union([SystemTextSchema, Type.Null()]),
        assets: Type.Array(AssetKeySchema),
    },
    { additionalProperties: false }
);

const PointOfAttackEntitySchema = Type.Object(
    {
        id: PointOfAttackIdSchema,
        component: ComponentKeySchema,
        type: PointOfAttackTypeSchema,
        assets: Type.Array(AssetKeySchema),
    },
    { additionalProperties: false }
);

/**
 * A communication infrastructure point of attack on a connection. Systems made before 1.0 have them, and Prod projects
 * still keep threats on them; the editor no longer creates them. They are carried over unchanged until a later Format
 * Version can move them to components.
 */
const PointOfAttackOnConnectionSchema = Type.Object(
    {
        id: PointOfAttackIdSchema,
        connection: SystemIdSchema,
        assets: Type.Array(AssetKeySchema),
    },
    { additionalProperties: false }
);

const AnchorSchema = literalUnion(ANCHOR_ORIENTATIONS);

const ConnectionEndpointSchema = Type.Object(
    {
        component: ComponentKeySchema,
        anchor: AnchorSchema,
        communicationInterface: Type.Optional(PointOfAttackIdSchema),
    },
    { additionalProperties: false }
);

const ConnectionSchema = Type.Object(
    {
        id: SystemIdSchema,
        // Created as "<localized Connection>: <from> -> <to>" in the creating user's language; users may rename it.
        name: SystemTextSchema,
        from: ConnectionEndpointSchema,
        to: ConnectionEndpointSchema,
        waypoints: Type.Array(Type.Number()),
        pinned: Type.Boolean(),
    },
    { additionalProperties: false }
);

const annotationBaseProperties = {
    id: SystemIdSchema,
    x: Type.Number(),
    y: Type.Number(),
    rotation: Type.Optional(Type.Number()),
    stroke: SystemTextSchema,
    strokeWidth: Type.Number(),
    fill: Type.Optional(SystemTextSchema),
};

const PointsSchema = Type.Array(Type.Number());

/** The values of an annotation's `type`, one per branch of the annotation union. */
export const ANNOTATION_TYPES = ["rect", "circle", "line", "arrow", "freehand", "text"] as const;

const annotationBranches = {
    rect: Type.Object(
        {
            ...annotationBaseProperties,
            type: Type.Literal("rect"),
            width: Type.Number(),
            height: Type.Number(),
        },
        { additionalProperties: false }
    ),
    circle: Type.Object(
        { ...annotationBaseProperties, type: Type.Literal("circle"), radius: Type.Number() },
        { additionalProperties: false }
    ),
    line: Type.Object(
        { ...annotationBaseProperties, type: Type.Literal("line"), points: PointsSchema },
        { additionalProperties: false }
    ),
    arrow: Type.Object(
        { ...annotationBaseProperties, type: Type.Literal("arrow"), points: PointsSchema },
        { additionalProperties: false }
    ),
    freehand: Type.Object(
        { ...annotationBaseProperties, type: Type.Literal("freehand"), points: PointsSchema },
        { additionalProperties: false }
    ),
    text: Type.Object(
        {
            ...annotationBaseProperties,
            type: Type.Literal("text"),
            width: Type.Number(),
            height: Type.Number(),
            text: SystemTextSchema,
            fontSize: Type.Optional(Type.Number()),
            bold: Type.Optional(Type.Boolean()),
            italic: Type.Optional(Type.Boolean()),
            underline: Type.Optional(Type.Boolean()),
        },
        { additionalProperties: false }
    ),
} satisfies Record<(typeof ANNOTATION_TYPES)[number], unknown>;

const AnnotationSchema = Type.Union([
    annotationBranches.rect,
    annotationBranches.circle,
    annotationBranches.line,
    annotationBranches.arrow,
    annotationBranches.freehand,
    annotationBranches.text,
]);

/** Every property an annotation of the given type may have: the shared ones plus those of its union branch. */
export function annotationPropertyNames(type: (typeof ANNOTATION_TYPES)[number]): string[] {
    return Object.keys(annotationBranches[type].properties);
}

const AssetSchema = Type.Object(
    {
        key: AssetKeySchema,
        name: RequiredNameSchema,
        description: DescriptionSchema,
        confidentiality: CiaValueSchema,
        integrity: CiaValueSchema,
        availability: CiaValueSchema,
        confidentialityJustification: DescriptionSchema,
        integrityJustification: DescriptionSchema,
        availabilityJustification: DescriptionSchema,
    },
    { additionalProperties: false }
);

const GenericThreatSchema = Type.Object(
    {
        key: GenericThreatKeySchema,
        catalogThreat: Type.String({ pattern: KEY_PATTERNS.catalogThreat, maxLength: MAX_KEY_LENGTH }),
        pointOfAttack: PointOfAttackIdSchema,
        name: RequiredNameSchema,
        description: DescriptionSchema,
        attacker: AttackerSchema,
    },
    { additionalProperties: false }
);

const ThreatSchema = Type.Object(
    {
        key: ThreatKeySchema,
        genericThreat: GenericThreatKeySchema,
        name: RequiredNameSchema,
        description: DescriptionSchema,
        probability: ProbabilitySchema,
        confidentiality: Type.Boolean(),
        integrity: Type.Boolean(),
        availability: Type.Boolean(),
        status: literalUnion(THREAT_STATUSES),
    },
    { additionalProperties: false }
);

const MeasureSchema = Type.Object(
    {
        key: MeasureKeySchema,
        catalogMeasure: Type.Union([
            Type.String({ pattern: KEY_PATTERNS.catalogMeasure, maxLength: MAX_KEY_LENGTH }),
            Type.Null(),
        ]),
        name: RequiredNameSchema,
        description: DescriptionSchema,
        scheduledAt: Type.String({ format: "date", pattern: DATE_PATTERN }),
    },
    { additionalProperties: false }
);

const MeasureImpactSchema = Type.Object(
    {
        threat: ThreatKeySchema,
        measure: MeasureKeySchema,
        description: DescriptionSchema,
        setsOutOfScope: Type.Boolean(),
        impactsProbability: Type.Boolean(),
        impactsDamage: Type.Boolean(),
        probability: Type.Union([ProbabilitySchema, Type.Null()]),
        damage: Type.Union([DamageSchema, Type.Null()]),
    },
    { additionalProperties: false }
);

export const ProjectFileV1Schema = Type.Object(
    {
        $schema: Type.Literal(PROJECT_SCHEMA_ID),
        generator: Type.Optional(GeneratorSchema),
        project: ProjectDetailsSchema,
        catalog: Type.Ref(CATALOG_SCHEMA_ID),
        componentTypes: Type.Array(ComponentTypeSchema),
        components: Type.Array(ComponentSchema),
        communicationInterfaces: Type.Array(CommunicationInterfaceSchema),
        pointsOfAttack: Type.Array(PointOfAttackEntitySchema),
        // Left out when empty, so a file without them looks as if the field did not exist.
        pointsOfAttackOnConnections: Type.Optional(Type.Array(PointOfAttackOnConnectionSchema, { minItems: 1 })),
        connections: Type.Array(ConnectionSchema),
        annotations: Type.Array(AnnotationSchema),
        assets: Type.Array(AssetSchema),
        genericThreats: Type.Array(GenericThreatSchema),
        threats: Type.Array(ThreatSchema),
        measures: Type.Array(MeasureSchema),
        measureImpacts: Type.Array(MeasureImpactSchema),
    },
    { $id: PROJECT_SCHEMA_ID, additionalProperties: false }
);

export type ProjectFileV1 = Static<typeof ProjectFileV1Schema, { [CATALOG_SCHEMA_ID]: typeof CatalogFileV1Schema }>;
export type ProjectFileV1ComponentType = Static<typeof ComponentTypeSchema>;
export type ProjectFileV1Component = Static<typeof ComponentSchema>;
export type ProjectFileV1CommunicationInterface = Static<typeof CommunicationInterfaceSchema>;
export type ProjectFileV1PointOfAttack = Static<typeof PointOfAttackEntitySchema>;
export type ProjectFileV1PointOfAttackOnConnection = Static<typeof PointOfAttackOnConnectionSchema>;
export type ProjectFileV1Connection = Static<typeof ConnectionSchema>;
export type ProjectFileV1Annotation = Static<typeof AnnotationSchema>;
export type ProjectFileV1Asset = Static<typeof AssetSchema>;
export type ProjectFileV1GenericThreat = Static<typeof GenericThreatSchema>;
export type ProjectFileV1Threat = Static<typeof ThreatSchema>;
export type ProjectFileV1Measure = Static<typeof MeasureSchema>;
export type ProjectFileV1MeasureImpact = Static<typeof MeasureImpactSchema>;

export function compileProjectFileV1() {
    return Compile({ [CATALOG_SCHEMA_ID]: CatalogFileV1Schema }, ProjectFileV1Schema);
}
