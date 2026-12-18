import type { CatalogFileV1 } from "../catalog/v1.schema.js";
import { toKey, toThreatKey } from "../keys.js";
import { quoteValue } from "../issues.js";
import { byThreatThenMeasure } from "../shared-rules.js";
import {
    PROJECT_SCHEMA_ID,
    type ProjectFileV1,
    type ProjectFileV1Asset,
    type ProjectFileV1GenericThreat,
    type ProjectFileV1Measure,
    type ProjectFileV1MeasureImpact,
    type ProjectFileV1Threat,
} from "../project/v1.schema.js";
import {
    type LegacyEntry,
    type LegacyRecord,
    LegacyUpgradeError,
    optionalBoolean,
    optionalRecords,
    passThrough,
    requireOldId,
    requireRecord,
    requireRecords,
    requireSystemId,
    sortedByOldId,
} from "./legacy-input.js";
import { upgradeLegacyV3System } from "./v3-system.js";

export { LegacyUpgradeError } from "./legacy-input.js";

const DEFAULT_PROJECT_SETTINGS = { confidentialityLevel: "INTERNAL", lineOfToleranceGreen: 6, lineOfToleranceRed: 15 };

function settingOrDefault(project: LegacyRecord, field: keyof typeof DEFAULT_PROJECT_SETTINGS): unknown {
    const value = project[field];
    return value === undefined || value === null ? DEFAULT_PROJECT_SETTINGS[field] : value;
}

function upgradeProject(project: LegacyRecord): ProjectFileV1["project"] {
    return {
        name: passThrough(project["name"]),
        description: passThrough(project["description"] ?? ""),
        confidentialityLevel: passThrough(settingOrDefault(project, "confidentialityLevel")),
        lineOfToleranceGreen: passThrough(settingOrDefault(project, "lineOfToleranceGreen")),
        lineOfToleranceRed: passThrough(settingOrDefault(project, "lineOfToleranceRed")),
    };
}

function catalogEntryFields(record: LegacyRecord) {
    return {
        name: passThrough<string>(record["name"]),
        description: passThrough<string>(record["description"] ?? ""),
        pointOfAttack: passThrough<CatalogFileV1["threats"][number]["pointOfAttack"]>(record["pointOfAttack"]),
        attacker: passThrough<CatalogFileV1["threats"][number]["attacker"]>(record["attacker"]),
        confidentiality: passThrough<boolean>(record["confidentiality"]),
        integrity: passThrough<boolean>(record["integrity"]),
        availability: passThrough<boolean>(record["availability"]),
    };
}

/** The catalog a user chose for a Legacy Export whose `catalog` is null; supplies the catalog's name and language. */
export interface LegacyCatalogChoice {
    name: string;
    language: string;
}

export interface LegacyUpgradeOptions {
    /** Used only when the Legacy Export's `catalog` is null. */
    legacyCatalog?: LegacyCatalogChoice;
}

/** The message of the issue that asks for a catalog when a Legacy Export has none. */
export const CATALOG_REQUIRED_MESSAGE = "the file has no catalog; choose the catalog the project used";

function upgradeCatalog(
    catalog: LegacyRecord | LegacyCatalogChoice,
    threats: LegacyEntry[],
    measures: LegacyEntry[]
): CatalogFileV1 {
    return {
        name: passThrough(catalog["name"]),
        language: passThrough(catalog["language"]),
        threats: threats.map(({ oldId, record }) => ({
            key: `CAT-T-${oldId}`,
            ...catalogEntryFields(record),
            probability: passThrough(record["probability"]),
        })),
        measures: measures.map(({ oldId, record }) => ({
            key: `CAT-M-${oldId}`,
            ...catalogEntryFields(record),
            probability: passThrough(record["probability"] ?? null),
        })),
    };
}

function upgradeAssets(assets: LegacyEntry[]): ProjectFileV1Asset[] {
    return assets.map(({ record }, index) => ({
        key: toKey("A", index + 1),
        name: passThrough(record["name"]),
        description: passThrough(record["description"] ?? ""),
        confidentiality: passThrough(record["confidentiality"]),
        integrity: passThrough(record["integrity"]),
        availability: passThrough(record["availability"]),
        confidentialityJustification: passThrough(record["confidentialityJustification"] ?? ""),
        integrityJustification: passThrough(record["integrityJustification"] ?? ""),
        availabilityJustification: passThrough(record["availabilityJustification"] ?? ""),
    }));
}

function catalogMeasureOf({ oldId, index, record }: LegacyEntry, catalogMeasureIds: Set<number>): string | null {
    const catalogMeasureId = record["catalogMeasureId"];
    if (catalogMeasureId === undefined || catalogMeasureId === null) {
        return null;
    }
    const pointer = `/measures/${index}/catalogMeasureId`;
    if (typeof catalogMeasureId !== "number") {
        throw new LegacyUpgradeError(`measure ${oldId} catalogMeasureId must be a number`, pointer);
    }
    if (!catalogMeasureIds.has(catalogMeasureId)) {
        throw new LegacyUpgradeError(`catalog measure ${catalogMeasureId} is not part of the export`, pointer);
    }
    return `CAT-M-${catalogMeasureId}`;
}

function upgradeMeasures(measures: LegacyEntry[], catalogMeasureIds: Set<number>): ProjectFileV1Measure[] {
    return measures.map((entry, index) => {
        const { record } = entry;
        const scheduledAt = record["scheduledAt"];
        return {
            key: toKey("M", index + 1),
            catalogMeasure: catalogMeasureOf(entry, catalogMeasureIds),
            name: passThrough(record["name"]),
            description: passThrough(record["description"] ?? ""),
            scheduledAt: typeof scheduledAt === "string" ? scheduledAt.slice(0, 10) : passThrough(scheduledAt),
        };
    });
}

interface ThreatGroup {
    catalogThreatId: number;
    pointOfAttackId: string;
    threats: LegacyEntry[];
}

/**
 * Splits flat threats into generic threats grouped by (catalog threat, point of attack). Mirrors the
 * 0010_inherited-threats-model migration, including its status backfill: finalized only when done editing and
 * either a protection goal is impacted or a measure sets the threat out of scope; everything else restarts as new.
 */
function upgradeThreats(
    flatThreats: LegacyEntry[],
    catalogThreatById: Map<number, LegacyRecord>,
    measureImpacts: LegacyRecord[]
) {
    const outOfScopeThreatIds = new Set(
        measureImpacts.filter((impact) => impact["setsOutOfScope"] === true).map((impact) => impact["threatId"])
    );
    const groups = new Map<string, ThreatGroup>();
    for (const entry of flatThreats) {
        const context = `threat ${entry.oldId}`;
        const pointer = `/threats/${entry.index}`;
        const catalogThreatId = requireOldId(
            entry.record["catalogThreatId"],
            `${context} catalogThreatId`,
            `${pointer}/catalogThreatId`
        );
        const pointOfAttackId = requireSystemId(
            entry.record["pointOfAttackId"],
            `${context} pointOfAttackId`,
            `${pointer}/pointOfAttackId`
        );
        const groupKey = JSON.stringify([catalogThreatId, pointOfAttackId]);
        const group = groups.get(groupKey) ?? { catalogThreatId, pointOfAttackId, threats: [] };
        group.threats.push(entry);
        groups.set(groupKey, group);
    }

    const genericThreats: ProjectFileV1GenericThreat[] = [];
    const threats: ProjectFileV1Threat[] = [];
    const threatKeyByOldId = new Map<number, string>();
    [...groups.values()].forEach((group, groupIndex) => {
        const genericThreatNumber = groupIndex + 1;
        const genericThreatKey = toKey("T", genericThreatNumber);
        // withRebuiltCatalogThreats added every catalog threat the export lacks.
        const catalogThreat = catalogThreatById.get(group.catalogThreatId)!;
        genericThreats.push({
            key: genericThreatKey,
            catalogThreat: `CAT-T-${group.catalogThreatId}`,
            pointOfAttack: group.pointOfAttackId,
            name: passThrough(catalogThreat["name"]),
            description: passThrough(catalogThreat["description"] ?? ""),
            attacker: passThrough(catalogThreat["attacker"]),
        });
        group.threats.forEach(({ oldId, index, record }, threatIndex) => {
            const key = toThreatKey(genericThreatNumber, threatIndex + 1);
            threatKeyByOldId.set(oldId, key);
            const doneEditing = optionalBoolean(
                record["doneEditing"],
                `threat ${oldId}`,
                "doneEditing",
                `threats[${index}]`
            );
            const impactsProtectionGoal =
                record["confidentiality"] === true || record["integrity"] === true || record["availability"] === true;
            threats.push({
                key,
                genericThreat: genericThreatKey,
                name: passThrough(record["name"]),
                description: passThrough(record["description"] ?? ""),
                probability: passThrough(record["probability"]),
                confidentiality: passThrough(record["confidentiality"]),
                integrity: passThrough(record["integrity"]),
                availability: passThrough(record["availability"]),
                status:
                    doneEditing === true && (impactsProtectionGoal || outOfScopeThreatIds.has(oldId))
                        ? "finalized"
                        : "new",
            });
        });
    });
    return { genericThreats, threats, threatKeyByOldId };
}

function upgradeMeasureImpacts(
    measureImpacts: LegacyRecord[],
    threatKeyByOldId: Map<number, string>,
    measureKeyByOldId: Map<number, string>
): ProjectFileV1MeasureImpact[] {
    const threatPosition = new Map([...threatKeyByOldId.values()].map((key, position) => [key, position]));
    const measurePosition = new Map([...measureKeyByOldId.values()].map((key, position) => [key, position]));
    const resolve = (keyByOldId: Map<number, string>, oldId: unknown, kind: string, index: number) => {
        const subject = `measureImpacts[${index}]`;
        const pointer = `/measureImpacts/${index}/${kind}Id`;
        if (oldId === undefined || oldId === null) {
            throw new LegacyUpgradeError(`${subject} has no ${kind}`, pointer);
        }
        if (typeof oldId !== "number") {
            throw new LegacyUpgradeError(`${subject} ${kind}Id must be a number`, pointer);
        }
        const key = keyByOldId.get(oldId);
        if (key === undefined) {
            throw new LegacyUpgradeError(`${subject} references unknown ${kind} ${quoteValue(String(oldId))}`, pointer);
        }
        return key;
    };
    return measureImpacts
        .map((impact, index) => ({
            threat: resolve(threatKeyByOldId, impact["threatId"], "threat", index),
            measure: resolve(measureKeyByOldId, impact["measureId"], "measure", index),
            description: passThrough<string>(impact["description"] ?? ""),
            setsOutOfScope: passThrough<boolean>(impact["setsOutOfScope"]),
            impactsProbability: passThrough<boolean>(impact["impactsProbability"]),
            impactsDamage: passThrough<boolean>(impact["impactsDamage"]),
            probability: passThrough<number | null>(impact["probability"] ?? null),
            damage: passThrough<number | null>(impact["damage"] ?? null),
        }))
        .sort(
            byThreatThenMeasure(
                (impact) => threatPosition.get(impact.threat)!,
                (impact) => measurePosition.get(impact.measure)!
            )
        );
}

/**
 * A project's threats can use catalog threats of another catalog, and a 1.x export carries only the project's own
 * catalog. Each missing catalog threat is rebuilt from the threat with the lowest old id that uses it, so the
 * catalog fields its threats may have changed since are a best guess. Sorted by old id with the exported ones.
 */
function withRebuiltCatalogThreats(catalogThreats: LegacyEntry[], flatThreats: LegacyEntry[]): LegacyEntry[] {
    const exportedIds = new Set(catalogThreats.map(({ oldId }) => oldId));
    const rebuilt = new Map<number, LegacyEntry>();
    for (const { index, record } of flatThreats) {
        const catalogThreatId = record["catalogThreatId"];
        if (typeof catalogThreatId !== "number" || exportedIds.has(catalogThreatId) || rebuilt.has(catalogThreatId)) {
            continue;
        }
        rebuilt.set(catalogThreatId, {
            oldId: catalogThreatId,
            index,
            record: {
                name: record["name"],
                description: record["description"],
                pointOfAttack: record["pointOfAttack"],
                attacker: record["attacker"],
                probability: record["probability"],
                confidentiality: record["confidentiality"],
                integrity: record["integrity"],
                availability: record["availability"],
            },
        });
    }
    return [...catalogThreats, ...rebuilt.values()].sort((first, second) => first.oldId - second.oldId);
}

function keyByOldId(entries: LegacyEntry[], prefix: "A" | "M"): Map<number, string> {
    return new Map(entries.map(({ oldId }, index) => [oldId, toKey(prefix, index + 1)]));
}

/**
 * Upgrades a Legacy Export (datamodelVersion 3) to a Project File. Throws a LegacyUpgradeError for any shape
 * it cannot read; values it only copies are left for the pipeline's schema and integrity stages to validate.
 */
export function upgradeLegacyV3(legacy: unknown, options: LegacyUpgradeOptions = {}): ProjectFileV1 {
    const input = requireRecord(legacy, "export");
    const catalogMeasures = sortedByOldId(
        optionalRecords(input["catalogMeasures"], "catalogMeasures"),
        "catalogMeasures"
    );
    const componentTypes = sortedByOldId(optionalRecords(input["componentTypes"], "componentTypes"), "componentTypes");
    const assets = sortedByOldId(requireRecords(input["assets"], "assets"), "assets");
    const measures = sortedByOldId(requireRecords(input["measures"], "measures"), "measures");
    const flatThreats = sortedByOldId(requireRecords(input["threats"], "threats"), "threats");
    const catalogThreats = withRebuiltCatalogThreats(
        sortedByOldId(requireRecords(input["catalogThreats"], "catalogThreats"), "catalogThreats"),
        flatThreats
    );
    const measureImpacts = requireRecords(input["measureImpacts"], "measureImpacts");
    const project = requireRecord(input["project"], "project");
    // Some Legacy Exports carry `catalog: null`; the user then chooses the catalog the project used.
    const catalog = input["catalog"] === null ? null : requireRecord(input["catalog"], "catalog");
    const system = requireRecord(input["system"], "system");

    const threatenedPointOfAttackIds = new Set(
        flatThreats.flatMap(({ record }) =>
            typeof record["pointOfAttackId"] === "string" ? [record["pointOfAttackId"]] : []
        )
    );
    const upgradedSystem = upgradeLegacyV3System(
        system["data"],
        componentTypes,
        keyByOldId(assets, "A"),
        threatenedPointOfAttackIds
    );
    const { genericThreats, threats, threatKeyByOldId } = upgradeThreats(
        flatThreats,
        new Map(catalogThreats.map(({ oldId, record }) => [oldId, record])),
        measureImpacts
    );

    const upgradedMeasureImpacts = upgradeMeasureImpacts(measureImpacts, threatKeyByOldId, keyByOldId(measures, "M"));

    // The pipeline always passes a catalog choice for a file without a catalog; this guard only narrows the type.
    const catalogDetails = catalog ?? options.legacyCatalog;
    if (catalogDetails === undefined) {
        throw new LegacyUpgradeError(CATALOG_REQUIRED_MESSAGE, "/catalog");
    }
    return {
        $schema: PROJECT_SCHEMA_ID,
        project: upgradeProject(project),
        catalog: upgradeCatalog(catalogDetails, catalogThreats, catalogMeasures),
        ...upgradedSystem,
        assets: upgradeAssets(assets),
        genericThreats,
        threats,
        measures: upgradeMeasures(measures, new Set(catalogMeasures.map(({ oldId }) => oldId))),
        measureImpacts: upgradedMeasureImpacts,
    };
}
