import { SystemData } from "#types/system.types.js";
import { sql } from "drizzle-orm";
import {
    type AnyPgColumn,
    boolean,
    check,
    index,
    integer,
    json,
    jsonb,
    pgEnum,
    pgTable,
    text,
    timestamp,
    unique,
    uniqueIndex,
    varchar,
} from "drizzle-orm/pg-core";
import { LANGUAGES } from "#types/languages.type.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { STANDARD_ICONS } from "#types/standard-icons.types.js";

type DefaultFields = "id" | "createdAt" | "updatedAt";

export const LanguagesEnum = pgEnum("language", LANGUAGES);

export const UserRolesEnum = pgEnum("user_role", USER_ROLES);

export const AttackersEnum = pgEnum("attacker", ATTACKERS);

export const ConfidentialityLevelsEnum = pgEnum("confidentiality_level", CONFIDENTIALITY_LEVELS);

export const PointsOfAttackEnum = pgEnum("point_of_attack", POINTS_OF_ATTACK);

export const StandardIconsEnum = pgEnum("standard_icon", STANDARD_ICONS);

export const ThreatStatusesEnum = pgEnum("threat_status", THREAT_STATUSES);

export type CreateAsset = Omit<typeof assets.$inferInsert, DefaultFields>;
export type UpdateAsset = Omit<CreateAsset, "projectId">;
export type Asset = typeof assets.$inferSelect;
export const assets = pgTable(
    "assets",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        description: text().notNull(),
        confidentiality: integer().notNull(),
        integrity: integer().notNull(),
        availability: integer().notNull(),
        confidentialityJustification: text().notNull(),
        integrityJustification: text().notNull(),
        availabilityJustification: text().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        check("assets_name_not_empty", sql`${table.name} <> ''`),
        check("assets_confidentiality_min_max", sql`${table.confidentiality} between 1 and 5`),
        check("assets_integrity_min_max", sql`${table.integrity} between 1 and 5`),
        check("assets_availability_min_max", sql`${table.availability} between 1 and 5`),
        index("assets_project_id").on(table.projectId),
        index("assets_name").on(table.name),
    ]
);

export type CreateCatalog = Omit<typeof catalogs.$inferInsert, DefaultFields>;
export type UpdateCatalog = Omit<CreateCatalog, "language">;
export type Catalog = typeof catalogs.$inferSelect;
export const catalogs = pgTable(
    "catalogs",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        language: LanguagesEnum().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
    },
    (table) => [check("catalogs_name_not_empty", sql`${table.name} <> ''`), index("catalogs_name").on(table.name)]
);

export type CreateCatalogMeasure = Omit<typeof catalogMeasures.$inferInsert, DefaultFields>;
export type UpdateCatalogMeasure = Omit<CreateCatalogMeasure, "catalogId">;
export type CatalogMeasure = typeof catalogMeasures.$inferSelect;
export const catalogMeasures = pgTable(
    "catalog_measures",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        description: text().notNull(),
        pointOfAttack: PointsOfAttackEnum().notNull(),
        attacker: AttackersEnum().notNull(),
        probability: integer(),
        confidentiality: boolean().notNull(),
        integrity: boolean().notNull(),
        availability: boolean().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        catalogId: integer()
            .notNull()
            .references(() => catalogs.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        check("catalog_measures_probability_min_max", sql`${table.probability} between 1 and 5`),
        index("catalog_measures_catalog_id").on(table.catalogId),
        index("catalog_measures_name").on(table.name),
        index("catalog_measures_point_of_attack").on(table.pointOfAttack),
        index("catalog_measures_attacker").on(table.attacker),
    ]
);

export type CreateCatalogThreat = Omit<typeof catalogThreats.$inferInsert, DefaultFields>;
export type UpdateCatalogThreat = Omit<CreateCatalogThreat, "catalogId">;
export type CatalogThreat = typeof catalogThreats.$inferSelect;
export const catalogThreats = pgTable(
    "catalog_threats",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        description: text().notNull(),
        pointOfAttack: PointsOfAttackEnum().notNull(),
        attacker: AttackersEnum().notNull(),
        probability: integer().notNull(),
        confidentiality: boolean().notNull(),
        integrity: boolean().notNull(),
        availability: boolean().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        catalogId: integer()
            .notNull()
            .references(() => catalogs.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        check("catalog_threats_probability_min_max", sql`${table.probability} between 1 and 5`),
        index("catalog_threats_catalog_id").on(table.catalogId),
        index("catalog_threats_name").on(table.name),
        index("catalog_threats_point_of_attack").on(table.pointOfAttack),
        index("catalog_threats_attacker").on(table.attacker),
    ]
);

export type ComponentType = typeof componentTypes.$inferSelect;
export type CreateComponentType = Omit<typeof componentTypes.$inferInsert, DefaultFields>;
export type UpdateComponentType = Omit<CreateComponentType, "projectId">;

export const componentTypes = pgTable(
    "component_types",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        pointsOfAttack: PointsOfAttackEnum().array().notNull(),
        symbol: text(),
        standardIcon: StandardIconsEnum(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        index("component_types_project_id").on(table.projectId),
        check(
            "component_types_icon_not_both_set",
            sql`not (${table.symbol} is not null and ${table.standardIcon} is not null)`
        ),
    ]
);

export type CreateMeasureImpact = Omit<typeof measureImpacts.$inferInsert, DefaultFields>;
export type UpdateMeasureImpact = Omit<CreateMeasureImpact, "threatId" | "measureId">;
export type MeasureImpact = typeof measureImpacts.$inferSelect;

export const measureImpacts = pgTable(
    "measure_impacts",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        description: text().notNull(),
        setsOutOfScope: boolean().notNull(),
        impactsProbability: boolean().notNull(),
        impactsDamage: boolean().notNull(),
        probability: integer(),
        damage: integer(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        threatId: integer()
            .notNull()
            .references(() => threats.id, { onDelete: "cascade", onUpdate: "cascade" }),
        measureId: integer()
            .notNull()
            .references(() => measures.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        unique("measure_impacts_measure_id_threat_id_unique").on(table.measureId, table.threatId),
        check("measure_impacts_probability_min_max", sql`${table.probability} between 1 and 5`),
        check(
            "measure_impacts_probability",
            sql`${table.impactsProbability} = false OR ${table.probability} IS NOT NULL`
        ),
        check("measure_impacts_damage_min_max", sql`${table.damage} between 1 and 5`),
        check("measure_impacts_damage", sql`${table.impactsDamage} = false OR ${table.damage} IS NOT NULL`),
        index("measure_impacts_measure_id_threat_id").on(table.measureId, table.threatId),
        index("measure_impacts_threat_id").on(table.threatId),
        index("measure_impacts_measure_id").on(table.measureId),
    ]
);

// Ordered groups of measures that replace per-measure scheduling dates. Every project has exactly
// one default set (isDefault) that cannot be deleted. `position` is deliberately not unique so a
// bulk reorder never collides mid-update; reads order by (position, id).
export type MeasureSet = typeof measureSets.$inferSelect;
export type CreateMeasureSet = Omit<typeof measureSets.$inferInsert, DefaultFields>;
export type UpdateMeasureSet = Pick<CreateMeasureSet, "name" | "description">;
export const measureSets = pgTable(
    "measure_sets",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 20 }).notNull(),
        description: varchar({ length: 255 }).notNull().default(""),
        position: integer().notNull(),
        isDefault: boolean().notNull().default(false),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        check("measure_sets_name_not_empty", sql`${table.name} <> ''`),
        unique("measure_sets_project_id_name_unique").on(table.projectId, table.name),
        uniqueIndex("measure_sets_project_id_default_unique")
            .on(table.projectId)
            .where(sql`${table.isDefault}`),
        index("measure_sets_project_id_position").on(table.projectId, table.position),
    ]
);

export type Measure = typeof measures.$inferSelect;
export type CreateMeasure = Omit<typeof measures.$inferInsert, DefaultFields>;
export type UpdateMeasure = Omit<CreateMeasure, "projectId" | "catalogMeasureId" | "measureSetId"> &
    Partial<Pick<CreateMeasure, "measureSetId">>;
export const measures = pgTable(
    "measures",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        description: text().notNull(),
        catalogMeasureId: integer().references(() => catalogMeasures.id, { onDelete: "set null", onUpdate: "cascade" }),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
        // "no action" rather than restrict: deleting a project cascades to both measures and
        // measure sets, and a restrict would fail depending on cascade order.
        measureSetId: integer()
            .notNull()
            .references(() => measureSets.id, { onDelete: "no action", onUpdate: "cascade" }),
    },
    (table) => [
        check("measures_name_not_empty", sql`${table.name} <> ''`),
        index("measures_catalog_measure_id").on(table.catalogMeasureId),
        index("measures_project_id").on(table.projectId),
        index("measures_measure_set_id").on(table.measureSetId),
    ]
);

export type Project = typeof projects.$inferSelect;
export type CreateProject = Omit<typeof projects.$inferInsert, DefaultFields>;
export type UpdateProject = Omit<CreateProject, "catalogId"> & Partial<Pick<CreateProject, "catalogId">>;

export const projects = pgTable(
    "projects",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        description: text().notNull(),
        confidentialityLevel: ConfidentialityLevelsEnum().notNull().default(CONFIDENTIALITY_LEVELS.INTERNAL),
        lineOfToleranceGreen: integer().notNull().default(6),
        lineOfToleranceRed: integer().notNull().default(15),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        catalogId: integer()
            .notNull()
            .references(() => catalogs.id, { onUpdate: "cascade" }),
    },
    (table) => [
        check("projects_name_not_empty", sql`${table.name} <> ''`),
        index("projects_catalog_id").on(table.catalogId),
        index("projects_name").on(table.name),
    ]
);

export const sessions = pgTable(
    "session",
    {
        sid: varchar().notNull().primaryKey(),
        sess: json().notNull(),
        expire: timestamp({ mode: "date", precision: 6 }).notNull(),
    },
    (table) => [index("IDX_session_expire").on(table.expire)]
);

export type System = typeof systems.$inferSelect;
export type CreateSystem = Omit<System, DefaultFields>;
export type UpdateSystem = Omit<CreateSystem, "projectId">;

export const systems = pgTable(
    "systems",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        data: jsonb().$type<SystemData>(),
        image: text(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [unique("project_id").on(table.projectId)]
);

export type GenericThreat = typeof genericThreats.$inferSelect;
export type CreateGenericThreat = Omit<typeof genericThreats.$inferInsert, DefaultFields>;

export const genericThreats = pgTable(
    "generic_threats",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        pointOfAttackId: varchar({ length: 21 }).notNull(),
        name: varchar({ length: 255 }).notNull(),
        description: text().notNull(),
        pointOfAttack: PointsOfAttackEnum().notNull(),
        attacker: AttackersEnum().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        // Restrict: deleting a catalog threat must never silently remove analysis work from projects.
        catalogThreatId: integer()
            .notNull()
            .references(() => catalogThreats.id, { onDelete: "restrict", onUpdate: "cascade" }),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        check("generic_threats_name_not_empty", sql`${table.name} <> ''`),
        unique("generic_threats_project_catalog_threat_point_of_attack_unique").on(
            table.projectId,
            table.catalogThreatId,
            table.pointOfAttackId
        ),
        index("generic_threats_catalog_threat_id").on(table.catalogThreatId),
        index("generic_threats_project_id").on(table.projectId),
    ]
);

export type Threat = typeof threats.$inferSelect;
export type CreateThreat = Omit<typeof threats.$inferInsert, DefaultFields>;
export type UpdateThreat = Omit<
    CreateThreat,
    "pointOfAttackId" | "pointOfAttack" | "attacker" | "genericThreatId" | "projectId"
>;

export const threats = pgTable(
    "threats",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        pointOfAttackId: varchar({ length: 21 }).notNull(),
        name: varchar({ length: 255 }).notNull(),
        description: text().notNull(),
        pointOfAttack: PointsOfAttackEnum().notNull(),
        attacker: AttackersEnum().notNull(),
        probability: integer().notNull(),
        confidentiality: boolean().notNull(),
        integrity: boolean().notNull(),
        availability: boolean().notNull(),
        status: ThreatStatusesEnum().notNull().default(THREAT_STATUSES.NEW),

        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        genericThreatId: integer()
            .notNull()
            .references(() => genericThreats.id, { onDelete: "cascade", onUpdate: "cascade" }),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        check("threats_name_not_empty", sql`${table.name} <> ''`),
        check("threats_probability_min_max", sql`${table.probability} between 1 and 5`),
        index("threats_generic_threat_id").on(table.genericThreatId),
        index("threats_project_id").on(table.projectId),
    ]
);

export type Token = typeof tokens.$inferSelect;

export const tokens = pgTable(
    "tokens",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        token: text().notNull(),
        expiresAt: integer().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
    },
    (table) => [index("tokens_token").on(table.token)]
);

export type User = typeof users.$inferSelect;
export const users = pgTable(
    "users",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        firstname: varchar({ length: 255 }).notNull(),
        lastname: varchar({ length: 255 }).notNull(),
        email: varchar({ length: 255 }).notNull(),
        lastLoginAt: timestamp("last_login_at", { mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        profileSyncedAt: timestamp("profile_synced_at", { mode: "string", withTimezone: true }),
        oidcSub: varchar("oidc_sub", { length: 255 }),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
    },
    (table) => [index("users_email").on(table.email), uniqueIndex("users_oidc_sub").on(table.oidcSub)]
);

export type UserCatalog = typeof usersCatalogs.$inferSelect;
export type NewUserCatalog = typeof usersCatalogs.$inferInsert;
export const usersCatalogs = pgTable(
    "users_catalogs",
    {
        role: UserRolesEnum().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        userId: integer()
            .notNull()
            .references(() => users.id, { onDelete: "cascade", onUpdate: "cascade" }),
        catalogId: integer()
            .notNull()
            .references(() => catalogs.id, { onDelete: "cascade", onUpdate: "cascade" }),
    },
    (table) => [
        index("users_catalogs_catalog_id").on(table.catalogId),
        uniqueIndex("users_catalogs_user_id_catalog_id").on(table.userId, table.catalogId),
    ]
);

// Per-user folders for organizing projects. Folders belong to a single user (userId);
// nesting is expressed via the self-referential parentId (null = root). The maximum
// nesting depth (7) is enforced in the service layer, not the schema.
export type Folder = typeof folders.$inferSelect;
export type CreateFolder = Omit<typeof folders.$inferInsert, DefaultFields>;
export type UpdateFolder = Omit<CreateFolder, "userId">;

export const folders = pgTable(
    "folders",
    {
        id: integer().notNull().primaryKey().generatedByDefaultAsIdentity(),
        name: varchar({ length: 255 }).notNull(),
        // Self-reference: deleting a folder cascades to its subtree.
        parentId: integer().references((): AnyPgColumn => folders.id, {
            onDelete: "cascade",
            onUpdate: "cascade",
        }),
        userId: integer()
            .notNull()
            .references(() => users.id, { onDelete: "cascade", onUpdate: "cascade" }),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
    },
    (table) => [
        check("folders_name_not_empty", sql`${table.name} <> ''`),
        index("folders_user_id").on(table.userId),
        index("folders_parent_id").on(table.parentId),
    ]
);

export const usersProjects = pgTable(
    "users_projects",
    {
        role: UserRolesEnum().notNull(),
        createdAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        updatedAt: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
        userId: integer()
            .notNull()
            .references(() => users.id, { onDelete: "cascade", onUpdate: "cascade" }),
        projectId: integer()
            .notNull()
            .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
        // Per-user placement of a project into one of the user's folders (null = ungrouped).
        // Clearing on folder deletion drops the project back to ungrouped rather than removing it.
        folderId: integer().references(() => folders.id, { onDelete: "set null", onUpdate: "cascade" }),
    },
    (table) => [
        index("users_projects_project_id").on(table.projectId),
        index("users_projects_folder_id").on(table.folderId),
        uniqueIndex("users_projects_user_id_project_id").on(table.userId, table.projectId),
    ]
);
