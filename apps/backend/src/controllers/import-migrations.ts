import { LANGUAGES } from "#types/languages.type.js";
import { DEFAULT_MEASURE_SET_NAMES } from "#types/measure-set.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";

/**
 * Data model version of the old flat-threat export format (pre inherited-model rework).
 */
export const FLAT_THREAT_DATAMODEL_VERSION = 3;

/**
 * Data model version of the export format in which measures still carried a `scheduledAt` date
 * instead of belonging to a measure set.
 */
export const SCHEDULED_MEASURE_DATAMODEL_VERSION = 4;

/**
 * Data model version the 4 -> 5 upgrade produces; fixed here (rather than read from the current
 * version) so a future version bump does not silently change what this step emits.
 */
const MEASURE_SET_DATAMODEL_VERSION = 5;

/**
 * A threat as it appeared in a v3 (flat) export: one row per threat, carrying its own catalogue
 * reference and a `doneEditing` flag instead of the genericThreat/threat split and `status` enum.
 */
interface FlatThreat {
    id: number;
    pointOfAttackId: string;
    name: string;
    description: string;
    pointOfAttack: string;
    attacker: string;
    probability: number;
    confidentiality: boolean;
    integrity: boolean;
    availability: boolean;
    doneEditing: boolean;
    catalogThreatId: number;
    projectId: number;
}

interface ExportedCatalogThreat {
    id: number;
    name: string;
    description: string | null;
    pointOfAttack: string;
    attacker: string;
}

interface ImportedMeasureImpact {
    threatId: number;
    setsOutOfScope: boolean;
}

interface ScheduledMeasure {
    scheduledAt: string;
    [key: string]: unknown;
}

interface ImportBody {
    datamodelVersion?: number;
    project?: unknown;
    catalog?: unknown;
    threats?: unknown[];
    genericThreats?: unknown[];
    catalogThreats?: unknown[];
    measureImpacts?: unknown[];
    measures?: unknown[];
    measureSets?: unknown[];
    [key: string]: unknown;
}

/**
 * Upgrades an import body in place to the current data model version by running every upgrade
 * step from the body's version onwards (3 -> 4 -> 5).
 *
 * Bodies already at the current version (or any unknown version) are left untouched; the caller still
 * validates `datamodelVersion` afterwards.
 */
export function upgradeImportBodyToCurrent(body: ImportBody): void {
    if (body.datamodelVersion === FLAT_THREAT_DATAMODEL_VERSION) {
        upgradeFlatThreats(body);
    }
    if (body.datamodelVersion === SCHEDULED_MEASURE_DATAMODEL_VERSION) {
        upgradeScheduledMeasuresToMeasureSets(body);
    }
}

/**
 * Upgrade step 4 -> 5: replaces the `scheduledAt` date of each measure with a measure set.
 *
 * Mirrors the `0012_measure-sets` database migration (keep both sites in sync): a default set named
 * after the catalog language comes first, followed by one set per distinct scheduled day
 * (`YYYY-MM-DD`) in chronological order. Each measure moves into the set of its day.
 */
function upgradeScheduledMeasuresToMeasureSets(body: ImportBody): void {
    const measures = (body.measures ?? []) as ScheduledMeasure[];
    const projectId = (body.project as { id?: number } | undefined)?.id;
    const language = (body.catalog as { language?: LANGUAGES } | undefined)?.language;

    const measureSets: Record<string, unknown>[] = [
        {
            id: 1,
            name: DEFAULT_MEASURE_SET_NAMES[language === LANGUAGES.DE ? LANGUAGES.DE : LANGUAGES.EN],
            position: 0,
            isDefault: true,
            projectId,
        },
    ];

    const days = [...new Set(measures.map((measure) => measure.scheduledAt.slice(0, 10)))].sort();
    const measureSetIdByDay = new Map<string, number>();
    days.forEach((day, index) => {
        const measureSetId = index + 2;
        measureSetIdByDay.set(day, measureSetId);
        measureSets.push({ id: measureSetId, name: day, position: index + 1, isDefault: false, projectId });
    });

    body.measureSets = measureSets;
    body.measures = measures.map(({ scheduledAt, ...measure }) => ({
        ...measure,
        measureSetId: measureSetIdByDay.get(scheduledAt.slice(0, 10)),
    }));
    body.datamodelVersion = MEASURE_SET_DATAMODEL_VERSION;
}

/**
 * Upgrade step 3 -> 4.
 *
 * A v3 export stores a single flat `threats` array. This mirrors the `0010_inherited-threats-model` database migration to
 * split each flat threat into a generic threat plus a threat:
 *   - generic threats are grouped by (catalogThreatId, pointOfAttackId) within the single exported project; their
 *     name/description/pointOfAttack/attacker come from the referenced catalogue threat,
 *   - each flat threat becomes a threat keeping its own fields, its id (so measure impacts keep
 *     resolving), `status` set to "finalized" only when it was done editing and either impacts a
 *     protection goal or has a measure that sets it out of scope (otherwise "new"), and a
 *     `genericThreatId` pointing at its generic threat.
 */
function upgradeFlatThreats(body: ImportBody): void {
    const flatThreats = (body.threats ?? []) as FlatThreat[];
    const catalogThreats = (body.catalogThreats ?? []) as ExportedCatalogThreat[];
    const catalogThreatById = new Map(catalogThreats.map((catalogThreat) => [catalogThreat.id, catalogThreat]));

    const measureImpacts = (body.measureImpacts ?? []) as ImportedMeasureImpact[];
    const outOfScopeThreatIds = new Set(
        measureImpacts
            .filter((measureImpact) => measureImpact.setsOutOfScope)
            .map((measureImpact) => measureImpact.threatId)
    );

    const genericThreats: Record<string, unknown>[] = [];
    const genericIdByGroup = new Map<string, number>();
    let nextGenericThreatId = 1;

    const threats = flatThreats.map((flatThreat) => {
        const groupKey = `${flatThreat.catalogThreatId}|${flatThreat.pointOfAttackId}`;
        let genericThreatId = genericIdByGroup.get(groupKey);

        if (genericThreatId === undefined) {
            genericThreatId = nextGenericThreatId++;
            genericIdByGroup.set(groupKey, genericThreatId);

            const catalogThreat = catalogThreatById.get(flatThreat.catalogThreatId);
            genericThreats.push({
                id: genericThreatId,
                pointOfAttackId: flatThreat.pointOfAttackId,
                name: catalogThreat?.name ?? flatThreat.name,
                description: catalogThreat?.description ?? "",
                pointOfAttack: catalogThreat?.pointOfAttack ?? flatThreat.pointOfAttack,
                attacker: catalogThreat?.attacker ?? flatThreat.attacker,
                catalogThreatId: flatThreat.catalogThreatId,
                projectId: flatThreat.projectId,
            });
        }

        return {
            id: flatThreat.id,
            pointOfAttackId: flatThreat.pointOfAttackId,
            name: flatThreat.name,
            description: flatThreat.description ?? "",
            pointOfAttack: flatThreat.pointOfAttack,
            attacker: flatThreat.attacker,
            probability: flatThreat.probability,
            confidentiality: flatThreat.confidentiality,
            integrity: flatThreat.integrity,
            availability: flatThreat.availability,
            // Intentional mapping, agreed with the product owner — mirrors the status
            // backfill in drizzle/0010_inherited-threats-model.sql: finalized only with a
            // C/I/A flag or an out-of-scope impact; everything else restarts as 'new'
            // for re-triage. Keep both sites in sync.
            status:
                flatThreat.doneEditing &&
                (flatThreat.confidentiality ||
                    flatThreat.integrity ||
                    flatThreat.availability ||
                    outOfScopeThreatIds.has(flatThreat.id))
                    ? THREAT_STATUSES.FINALIZED
                    : THREAT_STATUSES.NEW,
            genericThreatId,
            projectId: flatThreat.projectId,
        };
    });

    body.genericThreats = genericThreats;
    body.threats = threats;
    body.datamodelVersion = SCHEDULED_MEASURE_DATAMODEL_VERSION;
}
