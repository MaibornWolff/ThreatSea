/**
 * Module that acts as a service for the projects.
 */
import { and, eq, getTableColumns } from "drizzle-orm";
import { db, TransactionType } from "#db/index.js";
import {
    Asset,
    Threat,
    MeasureImpact,
    CreateProject,
    Measure,
    Project,
    projects,
    UpdateProject,
    usersProjects,
} from "#db/schema.js";
import { getGenericThreatsWithExtendedThreats } from "#services/generic-threats.service.js";
import { getPointsOfAttack } from "#services/points-of-attack.service.js";
import { findSystem } from "#services/system.service.js";
import { getAssets } from "#services/assets.service.js";
import { getMeasures } from "#services/measures.service.js";
import { createDefaultMeasureSet, getMeasureSets } from "#services/measure-sets.service.js";
import { getMeasureImpactsByProject } from "#services/measureImpacts.service.js";
import { ComponentType } from "#types/system.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { USER_ROLES } from "#types/user-roles.types.js";

/**
 * Calculates the damage produced for the assets by a threat.
 *
 * @param {ReportThreat} threat - Data of the current threat.
 * @returns The max value of the security aspects of the assets.
 *     or 0 if none are specified.
 */
function calcDamage(threat: ReportThreat) {
    const { confidentiality, integrity, availability, assets } = threat;

    return assets.reduce((value, asset) => {
        if (confidentiality && value < asset.confidentiality) {
            value = asset.confidentiality;
        }
        if (integrity && value < asset.integrity) {
            value = asset.integrity;
        }
        if (availability && value < asset.availability) {
            value = asset.availability;
        }
        return value;
    }, 0); // default 0 if no protection goal is affected
}

/**
 * Transforms the threats with the given measures
 * and risk + damage produced.
 *
 * @param {object[]} threats - Data of the threats.
 * @param measuresWithIds
 * @param {object[]} assetsWithId - Assets with reportIds
 * @param {object[]} measureImpacts - measureImpacts of the Project
 * @returns Array of object of the transformed threat data.
 */
function transformThreats(
    threats: ReportThreat[],
    measuresWithIds: ExtendedMeasure[],
    assetsWithId: ExtendedAsset[],
    measureImpacts: MeasureImpact[]
) {
    return threats
        .map((threat) => {
            const { probability, attacker, pointOfAttack, assets } = threat;
            const matchedAssets = assets.map((threatAsset) => {
                const matchingAsset = assetsWithId.find((asset) => asset.id === threatAsset.id);
                return {
                    name: matchingAsset?.name,
                    id: matchingAsset?.id,
                    reportId: matchingAsset?.reportId,
                };
            });
            const threatMeasureImpacts = measureImpacts.filter((measureImpact) => measureImpact.threatId === threat.id);
            const measures = threatMeasureImpacts.map((measureImpact) => {
                const measure = measuresWithIds.find((measure) => measure.id === measureImpact.measureId);
                return {
                    ...measureImpact,
                    reportId: measure?.reportId,
                    name: measure?.name,
                    measureSetId: measure?.measureSetId,
                    measureSetName: measure?.measureSetName,
                    measureSetPosition: measure?.measureSetPosition,
                };
            });
            const damage = calcDamage(threat);
            const risk = probability * damage;
            return {
                ...threat,
                damage,
                risk,
                attacker,
                pointOfAttack,
                assets: matchedAssets,
                // Report ids are assigned in name order, so the name is the tiebreaker within a set.
                measures: measures.sort(
                    (first, second) =>
                        (first.measureSetPosition ?? 0) - (second.measureSetPosition ?? 0) ||
                        (first.name ?? "").localeCompare(second.name ?? "")
                ),
            };
        })
        .map((threat) => {
            // A threat the user put out of scope carries no residual risk, no matter which
            // measures are applied to it. The gross values are not affected.
            if (threat.status === THREAT_STATUSES.OUTOFSCOPE) {
                return { ...threat, netProbability: 0, netDamage: 0, netRisk: 0 };
            }

            const [netProbability, netDamage] = threat.measures.reduce(
                (arr, measure) => {
                    const [netProbability, netDamage] = arr;
                    let { probability, damage } = measure;

                    if (!measure.impactsDamage) {
                        damage = netDamage;
                    }
                    if (!measure.impactsProbability) {
                        probability = netProbability;
                    }

                    probability = measure.setsOutOfScope ? 0 : (probability ?? 0);
                    damage = measure.setsOutOfScope ? 0 : (damage ?? 0);
                    return [
                        netProbability > probability ? probability : netProbability,
                        netDamage > damage ? damage : netDamage,
                    ];
                },
                [threat.probability, threat.damage]
            );
            const netRisk = netProbability * netDamage;
            return {
                ...threat,
                netProbability,
                netDamage,
                netRisk,
            };
        });
}

type TransformedMeasure = ExtendedMeasure & {
    threats: { id: number | undefined; reportId: string | undefined; name: string | undefined }[];
};

function transformMeasures(
    measures: ExtendedMeasure[],
    threats: (Threat & { reportId: string })[],
    measureImpacts: MeasureImpact[]
): TransformedMeasure[] {
    return measures.map((measure) => {
        const measureMeasureImpacts = measureImpacts.filter((measureImpact) => measureImpact.measureId === measure.id);
        const measureThreats = measureMeasureImpacts.map((measureImpact) => {
            const matchingThreat = threats.find((threat) => threat.id === measureImpact.threatId);
            return {
                id: matchingThreat?.id,
                reportId: matchingThreat?.reportId,
                name: matchingThreat?.name,
            };
        });
        return {
            ...measure,
            threats: measureThreats,
        };
    });
}

type ExtendedAsset = Asset & { reportId: string };
type ExtendedMeasure = Measure & { reportId: string; measureSetName: string; measureSetPosition: number };
type ReportThreat = Threat & {
    assets: Asset[];
    componentName: string | null;
    componentType: number | ComponentType | null;
    componentReportId: string | null;
    interfaceName: string | null;
};

/**
 * Fetches the necessary data for creating a report of
 * the selected project with its threats and resulting damage.
 *
 * @param {number} projectId - id of the current project.
 * @returns Object with the generated report data.
 */
export async function getReportData(projectId: number) {
    const measureReportIdsDict = new Map<number, string>();
    const threatReportIdsDict = new Map<number, string>();
    const assetsReportIdsDict = new Map<number, string>();
    // Gets current project.
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });

    // Gets parsed system.
    const system = await findSystem(projectId);

    // Gets the images of the parsed system.
    const { image = null } = system || {};

    // Gets the components of the parsed system, sorted and tagged with report ids.
    const componentReportIdsDict = new Map<string, string>();
    const components = (system?.data?.components ?? [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((component, index) => {
            const reportId = "C." + (index + 1);
            componentReportIdsDict.set(component.id, reportId);
            return {
                ...component,
                reportId,
            };
        });

    // Maps each point of attack to its component's report id so a threat can link
    // to the component it targets.
    const pointsOfAttack = await getPointsOfAttack(projectId);
    const componentReportIdByPointOfAttackId = new Map(
        pointsOfAttack.map((pointOfAttack) => [
            pointOfAttack.id,
            pointOfAttack.componentId ? (componentReportIdsDict.get(pointOfAttack.componentId) ?? null) : null,
        ])
    );

    // Get all generic threats of the project with their threats.
    const genericThreatsWithThreats = await getGenericThreatsWithExtendedThreats(projectId);

    // For communication-interface points of attack the displayed component name
    // includes the interface name.
    const withInterfaceComponentName = <T extends ReportThreat>(threat: T): T =>
        threat.pointOfAttack === "COMMUNICATION_INTERFACES" && threat.interfaceName
            ? {
                  ...threat,
                  componentName: threat.componentName
                      ? `${threat.componentName} > ${threat.interfaceName}`
                      : threat.interfaceName,
              }
            : threat;

    // Flat list of all threats (needed for measure-impact filtering and transforms).
    const threats: ReportThreat[] = genericThreatsWithThreats
        .flatMap((genericThreat) => genericThreat.threats)
        .map((threat) => ({
            ...threat,
            componentReportId: componentReportIdByPointOfAttackId.get(threat.pointOfAttackId) ?? null,
        }))
        .map(withInterfaceComponentName);

    //Get all the assets of the project
    const assets = await getAssets(projectId);
    const assetsWithIds = assets
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((asset, index) => {
            assetsReportIdsDict.set(asset.id, "A." + (index + 1));
            return {
                ...asset,
                reportId: assetsReportIdsDict.get(asset.id)!,
            };
        });

    // Fetches the planned measures together with the measure sets they are grouped in.
    const measureSets = await getMeasureSets(projectId);
    const measureSetsById = new Map(measureSets.map((measureSet) => [measureSet.id, measureSet]));
    const measures = await getMeasures(projectId);
    const measuresWithIds: ExtendedMeasure[] = measures
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((measure, index) => {
            measureReportIdsDict.set(measure.id, "M." + (index + 1));
            const measureSet = measureSetsById.get(measure.measureSetId);
            return {
                ...measure,
                reportId: measureReportIdsDict.get(measure.id)!,
                measureSetName: measureSet?.name ?? "",
                measureSetPosition: measureSet?.position ?? 0,
            };
        });

    let measureImpacts = await getMeasureImpactsByProject(projectId);
    measureImpacts = measureImpacts.filter((measureImpact) =>
        threats.some((threat) => threat.id === measureImpact.threatId)
    );

    const transformedThreats = transformThreats(threats, measuresWithIds, assetsWithIds, measureImpacts);
    const transformedThreatsById = new Map(transformedThreats.map((threat) => [threat.id, threat]));

    // Group threats under their generic threat. Generic threats are ordered by their
    // top threat's net risk, threats by net risk within a generic threat (both descending). Report
    // ids follow this canonical order — generic threat "T.g", threat "T.g.t" — and stay stable
    // regardless of any display sorting the client applies. Cross-references point at threats.
    const orderedGroups = genericThreatsWithThreats
        .map((genericThreat) => {
            const sortedThreats = genericThreat.threats
                .map((threat) => transformedThreatsById.get(threat.id))
                .filter((threat): threat is (typeof transformedThreats)[number] => threat !== undefined)
                .sort((a, b) => b.netRisk - a.netRisk);
            const topNetRisk = sortedThreats.reduce((max, threat) => Math.max(max, threat.netRisk), 0);
            return { genericThreat, threats: sortedThreats, topNetRisk };
        })
        .filter((group) => group.threats.length > 0)
        .sort((a, b) => b.topNetRisk - a.topNetRisk);

    const threatsWithIds: ((typeof transformedThreats)[number] & { reportId: string })[] = [];
    const threatGroups = orderedGroups.map((group, genericThreatIndex) => {
        const genericThreatReportId = "T." + (genericThreatIndex + 1);
        const threatIds: number[] = [];
        group.threats.forEach((threat, threatIndex) => {
            const reportId = genericThreatReportId + "." + (threatIndex + 1);
            threatReportIdsDict.set(threat.id, reportId);
            threatsWithIds.push({ ...threat, reportId });
            threatIds.push(threat.id);
        });
        const firstThreat = group.threats[0];
        return {
            reportId: genericThreatReportId,
            genericThreatId: group.genericThreat.id,
            name: group.genericThreat.name,
            description: group.genericThreat.description,
            componentName: firstThreat?.componentName ?? null,
            componentType: firstThreat?.componentType ?? null,
            interfaceName: firstThreat?.interfaceName ?? null,
            pointOfAttack: group.genericThreat.pointOfAttack,
            attacker: group.genericThreat.attacker,
            threatIds,
        };
    });

    const measureImpactsWithIds = measureImpacts.map((measureImpact) => {
        return {
            ...measureImpact,
            measureReportId: measureReportIdsDict.get(measureImpact.measureId),
            threatReportId: threatReportIdsDict.get(measureImpact.threatId),
        };
    });

    return {
        systemImage: image,
        project: project,
        assets: assetsWithIds,
        components: components,
        threats: threatsWithIds,
        threatGroups,
        measureSets,
        measures: transformMeasures(measuresWithIds, threatsWithIds, measureImpacts),
        measureImpacts: measureImpactsWithIds,
    };
}

/**
 * Checks if a project exists in the database.
 *
 * @param projectId - The id of the project to check.
 * @returns {Promise<boolean>} A promise that resolves to true if the project exists, false otherwise.
 */
export async function checkProjectExists(projectId: number): Promise<boolean> {
    return (await db.query.projects.findFirst({ where: eq(projects.id, projectId) })) !== undefined;
}

/**
 * Creates a new project.
 *
 * @param userId - The id of the user who creates the project.
 * @param {CreateProject} createProjectData - The data of the project.
 * @param transaction - drizzle transaction
 * @returns {Promise<Project>} A promise that resolves to the created project.
 * @throws {Error} If the project could not be created.
 */
export async function createProject(
    userId: number,
    createProjectData: CreateProject,
    transaction: TransactionType | undefined = undefined
): Promise<Project> {
    return await (transaction ?? db).transaction(async (t) => {
        const [project] = await t.insert(projects).values(createProjectData).returning();

        if (!project) {
            throw new Error("Failed to create project");
        }

        await t.insert(usersProjects).values({
            userId: userId,
            projectId: project.id,
            role: USER_ROLES.OWNER,
        });

        await createDefaultMeasureSet(project.id, project.catalogId, t);

        return project;
    });
}

/**
 * Updates a project.
 *
 * @param {number} projectId - The id of the project.
 * @param {UpdateProject} updateProjectData - The data of the project.
 * @returns {Promise<Promise>} A promise that resolves to the updated project.
 * @throws {Error} If the project could not be updated.
 */
export async function updateProject(projectId: number, updateProjectData: UpdateProject): Promise<Project> {
    const [project] = await db.update(projects).set(updateProjectData).where(eq(projects.id, projectId)).returning();

    if (!project) {
        throw new Error("Failed to update project");
    }

    return project;
}

/**
 * Updates the lines of tolerance of a project.
 *
 * @param {number} projectId - The id of the project.
 * @param {Pick<UpdateProject, "lineOfToleranceGreen" | "lineOfToleranceRed">} lineOfToleranceData - The new lines of tolerance.
 * @returns {Promise<Project>} A promise that resolves to the updated project.
 * @throws {Error} If the project could not be updated.
 */
export async function updateProjectLineOfTolerance(
    projectId: number,
    lineOfToleranceData: Pick<UpdateProject, "lineOfToleranceGreen" | "lineOfToleranceRed">
): Promise<Project> {
    const [project] = await db.update(projects).set(lineOfToleranceData).where(eq(projects.id, projectId)).returning();

    if (!project) {
        throw new Error("Failed to update project");
    }

    return project;
}

/**
 * Deletes a project.
 *
 * @param {number} projectId - The id of the project.
 * @returns {Promise<void>} A promise that resolves when the project is deleted.
 */
export async function deleteProject(projectId: number): Promise<void> {
    await db.delete(projects).where(eq(projects.id, projectId));
}

// `folderId` is the per-user placement of the project (null = ungrouped); it comes from
// the caller's own `usersProjects` row, so two members can file the same project differently.
type ExtendedProject = Project & { role: USER_ROLES; image: string | null; folderId: number | null };

/**
 * Fetches the projects of threatsea with their system images.
 *
 * @returns The data of the projects as an array with its image.
 */
export async function getProjects(userId: number): Promise<ExtendedProject[]> {
    const selectedProjects: ExtendedProject[] = [];
    const items = await db
        .select({ ...getTableColumns(projects), role: usersProjects.role, folderId: usersProjects.folderId })
        .from(projects)
        .innerJoin(usersProjects, eq(projects.id, usersProjects.projectId))
        .where(eq(usersProjects.userId, userId));

    for (const project of items) {
        const system = await findSystem(project.id);

        selectedProjects.push({
            ...project,
            image: system?.image ?? null,
        });
    }

    return selectedProjects;
}

/**
 * Fetches a single project when joining via url into a project
 *
 * @param {number} projectId - id of the project
 * @param {number} userId - id of the user
 * @returns A single project.
 */
export async function getProject(projectId: number, userId: number): Promise<ExtendedProject | null> {
    const [project] = await db
        .select({ ...getTableColumns(projects), role: usersProjects.role, folderId: usersProjects.folderId })
        .from(projects)
        .innerJoin(usersProjects, eq(projects.id, usersProjects.projectId))
        .where(and(eq(projects.id, projectId), eq(usersProjects.userId, userId)));

    return project ? { ...project, image: null } : null;
}
