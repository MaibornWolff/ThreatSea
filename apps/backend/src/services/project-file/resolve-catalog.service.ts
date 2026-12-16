/**
 * Module that finds or creates the catalog of an imported project.
 */
import stringify from "json-stable-stringify";
import { cutWithEllipsis, type CatalogFileV1 } from "@repo/project-format";
import { count, inArray } from "drizzle-orm";
import { TransactionType } from "#db/index.js";
import {
    CatalogMeasure,
    catalogMeasures,
    CatalogThreat,
    catalogThreats,
    CreateCatalogMeasure,
    CreateCatalogThreat,
} from "#db/schema.js";
import { getCatalogMeasuresByCatalogId } from "#services/catalog-measures.service.js";
import { getCatalogThreatsByCatalogId } from "#services/catalog-threats.service.js";
import { createCustomCatalog, getCatalogsByUserId } from "#services/catalogs.service.js";
import { LANGUAGES } from "#types/languages.type.js";
import { MAX_NAME_LENGTH } from "#middlewares/input-validations/validator-messages.js";

/** The most characters of the project name a catalog name created on import carries. */
const MAX_PROJECT_NAME_PART_LENGTH = 40;

type CatalogEntry = CatalogFileV1["threats"][number] | CatalogFileV1["measures"][number];
type CatalogEntryContent = Omit<CatalogEntry, "key">;

export interface ResolvedCatalog {
    catalogId: number;
    catalogThreatIdByKey: Map<string, number>;
    catalogMeasureIdByKey: Map<string, number>;
}

function contentOf(entry: CatalogEntryContent): string {
    return stringify({
        name: entry.name,
        description: entry.description,
        pointOfAttack: entry.pointOfAttack,
        attacker: entry.attacker,
        probability: entry.probability,
        confidentiality: entry.confidentiality,
        integrity: entry.integrity,
        availability: entry.availability,
    })!;
}

function sortedContents(entries: CatalogEntryContent[]): string[] {
    return entries.map(contentOf).sort();
}

function haveSameContents(first: CatalogEntryContent[], second: CatalogEntryContent[]): boolean {
    const firstContents = sortedContents(first);
    const secondContents = sortedContents(second);
    return (
        firstContents.length === secondContents.length &&
        firstContents.every((content, index) => content === secondContents[index])
    );
}

// Rows with equal content are interchangeable, so each file entry takes the next unused row of its content.
function idsByKey(entries: CatalogEntry[], rows: (CatalogThreat | CatalogMeasure)[]): Map<string, number> {
    const idsByContent = new Map<string, { ids: number[]; nextUnused: number }>();
    for (const row of [...rows].sort((first, second) => first.id - second.id)) {
        const content = contentOf(row);
        const contentIds = idsByContent.get(content) ?? { ids: [], nextUnused: 0 };
        idsByContent.set(content, contentIds);
        contentIds.ids.push(row.id);
    }
    return new Map(
        entries.map((entry) => {
            const contentIds = idsByContent.get(contentOf(entry))!;
            return [entry.key, contentIds.ids[contentIds.nextUnused++]!];
        })
    );
}

interface CatalogMatch {
    /** The first catalog of the user with the same language and contents, whatever its name, if any. */
    matchingCatalogId: number | null;
    /** Whether the user has a catalog of the same name and language, with or without the same contents. */
    hasCatalogOfSameName: boolean;
}

/** The number of rows each of the given catalogs has in a catalog entry table, by catalog id. */
async function countEntriesByCatalogId(
    table: typeof catalogThreats | typeof catalogMeasures,
    catalogIds: number[],
    transaction: TransactionType
): Promise<Map<number, number>> {
    const counts = await transaction
        .select({ catalogId: table.catalogId, entryCount: count() })
        .from(table)
        .where(inArray(table.catalogId, catalogIds))
        .groupBy(table.catalogId);
    return new Map(counts.map(({ catalogId, entryCount }) => [catalogId, entryCount]));
}

async function findMatchingCatalog(
    catalog: CatalogFileV1,
    userId: number,
    transaction: TransactionType,
    chosenCatalogId: number | undefined
): Promise<CatalogMatch> {
    const languageCandidates = (await getCatalogsByUserId(userId, transaction)).filter(
        (candidate) => candidate.language === catalog.language
    );
    const hasCatalogOfSameName = languageCandidates.some((candidate) => candidate.name === catalog.name);
    // Of the identical catalogs the first of these wins: the file's catalog name, the chosen catalog, the lowest id.
    const candidates = languageCandidates.sort(
        (first, second) =>
            Number(second.name === catalog.name) - Number(first.name === catalog.name) ||
            Number(second.id === chosenCatalogId) - Number(first.id === chosenCatalogId) ||
            first.id - second.id
    );
    if (candidates.length === 0) {
        return { matchingCatalogId: null, hasCatalogOfSameName };
    }

    // Only candidates with as many threats and measures as the file load their entries.
    const candidateIds = candidates.map((candidate) => candidate.id);
    const threatCounts = await countEntriesByCatalogId(catalogThreats, candidateIds, transaction);
    const measureCounts = await countEntriesByCatalogId(catalogMeasures, candidateIds, transaction);
    for (const candidate of candidates) {
        const threatCount = threatCounts.get(candidate.id) ?? 0;
        const measureCount = measureCounts.get(candidate.id) ?? 0;
        // An empty catalog is reused only when the user chose it.
        if (threatCount === 0 && measureCount === 0 && candidate.id !== chosenCatalogId) {
            continue;
        }
        if (threatCount !== catalog.threats.length || measureCount !== catalog.measures.length) {
            continue;
        }
        if (
            haveSameContents(await getCatalogThreatsByCatalogId(candidate.id, transaction), catalog.threats) &&
            haveSameContents(await getCatalogMeasuresByCatalogId(candidate.id, transaction), catalog.measures)
        ) {
            return { matchingCatalogId: candidate.id, hasCatalogOfSameName };
        }
    }
    return { matchingCatalogId: null, hasCatalogOfSameName };
}

/**
 * The name of a catalog an import creates while the user already has a different catalog of the file's name:
 * `<catalog name> (<project name>)`. The project name is cut to MAX_PROJECT_NAME_PART_LENGTH characters and the
 * catalog name so the whole name fits MAX_NAME_LENGTH characters, each ending in "…" when cut.
 *
 * @param {string} catalogName - The catalog name of the file.
 * @param {string} projectName - The project name of the file.
 * @returns {string} The name of the new catalog.
 */
export function importedCatalogName(catalogName: string, projectName: string): string {
    const projectPart = ` (${cutWithEllipsis(projectName, MAX_PROJECT_NAME_PART_LENGTH)})`;
    return `${cutWithEllipsis(catalogName, MAX_NAME_LENGTH - projectPart.length)}${projectPart}`;
}

/**
 * Reuses a catalog of the user (any role) with the same language and the same threats and measures in any order,
 * whatever its name, or creates a custom catalog owned by the user. The new catalog keeps the file's name unless the
 * user has a catalog of that name and language with other contents; then it is named with
 * {@link importedCatalogName}. Among identical catalogs the one named like the file's catalog is reused first, then
 * the chosen one, then the lowest id; an empty catalog is reused only when it is the chosen one. Maps every catalog
 * key of the file to its row id.
 *
 * @param {CatalogFileV1} catalog - The catalog of the Project File.
 * @param {string} projectName - The project name of the Project File.
 * @param {number} userId - The id of the importing user.
 * @param {TransactionType} transaction - The import transaction.
 * @param {number} [chosenCatalogId] - The catalog the user chose with `?catalogId=`, already checked to be accessible.
 * @returns {Promise<ResolvedCatalog>} The catalog id and the row id of every catalog threat and measure key.
 */
export async function resolveCatalog(
    catalog: CatalogFileV1,
    projectName: string,
    userId: number,
    transaction: TransactionType,
    chosenCatalogId?: number
): Promise<ResolvedCatalog> {
    const { matchingCatalogId, hasCatalogOfSameName } = await findMatchingCatalog(
        catalog,
        userId,
        transaction,
        chosenCatalogId
    );
    const catalogId =
        matchingCatalogId ??
        // The format spells enumerations as literal unions, the database as TypeScript enums of the same values;
        // createCustomCatalog sets the catalog id of every row itself.
        (
            await createCustomCatalog(
                {
                    name: hasCatalogOfSameName ? importedCatalogName(catalog.name, projectName) : catalog.name,
                    language: catalog.language as LANGUAGES,
                },
                catalog.threats.map(({ key: _key, ...catalogThreat }) => catalogThreat as CreateCatalogThreat),
                catalog.measures.map(({ key: _key, ...catalogMeasure }) => catalogMeasure as CreateCatalogMeasure),
                userId,
                transaction
            )
        ).id;

    return {
        catalogId,
        catalogThreatIdByKey: idsByKey(catalog.threats, await getCatalogThreatsByCatalogId(catalogId, transaction)),
        catalogMeasureIdByKey: idsByKey(catalog.measures, await getCatalogMeasuresByCatalogId(catalogId, transaction)),
    };
}
