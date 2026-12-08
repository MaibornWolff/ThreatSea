/**
 * Module that acts as a service for the projects.
 */
import { and, eq, getTableColumns } from "drizzle-orm";
import { db, runInTransaction, TransactionType } from "#db/index.js";
import { REFERENCE_COUNTER_FIELDS, ReferenceCounterField } from "#types/reference-counters.types.js";
import { omitKeys } from "#utils/omit-keys.js";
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
import { getMeasureImpactsByProject } from "#services/measureImpacts.service.js";
import { ComponentType } from "#types/system.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { USER_ROLES } from "#types/user-roles.types.js";

/** A project as the client sees it: the reference counters are server-owned and stay in the database. */
type ClientProject = Omit<Project, ReferenceCounterField>;

const clientProjectColumns = omitKeys(getTableColumns(projects), REFERENCE_COUNTER_FIELDS);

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
 * @param {Measure[]} projectMeasures - Measures of the project
 * @param {Asset[]} projectAssets - Assets of the project
 * @param {object[]} measureImpacts - measureImpacts of the Project
 * @returns Array of object of the transformed threat data.
 */
function transformThreats(
    threats: ReportThreat[],
    projectMeasures: Measure[],
    projectAssets: Asset[],
    measureImpacts: MeasureImpact[]
) {
    return threats
        .map((threat) => {
            const { probability, attacker, pointOfAttack, assets } = threat;
            // An asset the project no longer has is left out, so every listed asset has a number.
            const matchedAssets = assets.flatMap((threatAsset) => {
                const matchingAsset = projectAssets.find((asset) => asset.id === threatAsset.id);
                return matchingAsset
                    ? [{ name: matchingAsset.name, id: matchingAsset.id, number: matchingAsset.number }]
                    : [];
            });
            const threatMeasureImpacts = measureImpacts.filter((measureImpact) => measureImpact.threatId === threat.id);
            const threatMeasures = threatMeasureImpacts.flatMap((measureImpact) => {
                const measure = projectMeasures.find((candidate) => candidate.id === measureImpact.measureId);
                return measure
                    ? [
                          {
                              ...measureImpact,
                              number: measure.number,
                              name: measure.name,
                              scheduledAt: measure.scheduledAt,
                          },
                      ]
                    : [];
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
                measures: threatMeasures.sort((first, second) => (first.scheduledAt < second.scheduledAt ? -1 : 1)),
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

type TransformedMeasure = Measure & {
    threats: {
        id: number;
        number: number;
        genericThreatNumber: number;
        name: string;
    }[];
};

function transformMeasures(
    measures: Measure[],
    threats: (Threat & { genericThreatNumber: number })[],
    measureImpacts: MeasureImpact[]
): TransformedMeasure[] {
    return measures.map((measure) => {
        const measureMeasureImpacts = measureImpacts.filter((measureImpact) => measureImpact.measureId === measure.id);
        const measureThreats = measureMeasureImpacts.flatMap((measureImpact) => {
            const matchingThreat = threats.find((threat) => threat.id === measureImpact.threatId);
            return matchingThreat
                ? [
                      {
                          id: matchingThreat.id,
                          number: matchingThreat.number,
                          genericThreatNumber: matchingThreat.genericThreatNumber,
                          name: matchingThreat.name,
                      },
                  ]
                : [];
        });
        return {
            ...measure,
            threats: measureThreats,
        };
    });
}

type ReportThreat = Threat & {
    assets: Asset[];
    componentName: string | null;
    componentType: number | ComponentType | null;
    componentNumber: number | null;
    genericThreatNumber: number;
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
    // Gets current project.
    const [project] = await db.select(clientProjectColumns).from(projects).where(eq(projects.id, projectId));

    // Gets parsed system.
    const system = await findSystem(projectId);

    // Gets the images of the parsed system.
    const { image = null } = system || {};

    // A component without a number cannot be referenced, so it stays out of the report.
    const components = (system?.data?.components ?? [])
        .flatMap((component) => (component.number === undefined ? [] : [{ ...component, number: component.number }]))
        .sort((first, second) => first.name.localeCompare(second.name));

    // Maps each point of attack to its component's number so a threat can link
    // to the component it targets.
    const componentNumbersById = new Map(components.map((component) => [component.id, component.number]));
    const pointsOfAttack = await getPointsOfAttack(projectId);
    const componentNumberByPointOfAttackId = new Map(
        pointsOfAttack.map((pointOfAttack) => [
            pointOfAttack.id,
            pointOfAttack.componentId ? (componentNumbersById.get(pointOfAttack.componentId) ?? null) : null,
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
            componentNumber: componentNumberByPointOfAttackId.get(threat.pointOfAttackId) ?? null,
        }))
        .map(withInterfaceComponentName);

    const assets = (await getAssets(projectId)).sort((first, second) => first.name.localeCompare(second.name));

    const measures = (await getMeasures(projectId)).sort((first, second) => first.name.localeCompare(second.name));

    let measureImpacts = await getMeasureImpactsByProject(projectId);
    measureImpacts = measureImpacts.filter((measureImpact) =>
        threats.some((threat) => threat.id === measureImpact.threatId)
    );

    const transformedThreats = transformThreats(threats, measures, assets, measureImpacts);
    const transformedThreatsById = new Map(transformedThreats.map((threat) => [threat.id, threat]));

    // Group threats under their generic threat. Generic threats are ordered by their
    // top threat's net risk, threats by net risk within a generic threat (both descending). References
    // are the stored project-local numbers, so they can appear out of numeric order.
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

    const threatGroups = orderedGroups.map((group) => {
        const firstThreat = group.threats[0];
        return {
            number: group.genericThreat.number,
            genericThreatId: group.genericThreat.id,
            name: group.genericThreat.name,
            description: group.genericThreat.description,
            componentName: firstThreat?.componentName ?? null,
            componentType: firstThreat?.componentType ?? null,
            interfaceName: firstThreat?.interfaceName ?? null,
            pointOfAttack: group.genericThreat.pointOfAttack,
            attacker: group.genericThreat.attacker,
            threatIds: group.threats.map((threat) => threat.id),
        };
    });
    const orderedThreats = orderedGroups.flatMap((group) => group.threats);

    const measureNumbersById = new Map(measures.map((measure) => [measure.id, measure.number]));
    const threatsById = new Map(orderedThreats.map((threat) => [threat.id, threat]));
    const measureImpactsWithNumbers = measureImpacts.flatMap((measureImpact) => {
        const threat = threatsById.get(measureImpact.threatId);
        const measureNumber = measureNumbersById.get(measureImpact.measureId);
        return threat && measureNumber !== undefined
            ? [
                  {
                      ...measureImpact,
                      measureNumber,
                      threat: { genericThreatNumber: threat.genericThreatNumber, number: threat.number },
                  },
              ]
            : [];
    });

    return {
        systemImage: image,
        project: project,
        assets,
        components,
        threats: orderedThreats,
        threatGroups,
        measures: transformMeasures(measures, orderedThreats, measureImpacts),
        measureImpacts: measureImpactsWithNumbers,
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
 * @returns {Promise<ClientProject>} A promise that resolves to the created project.
 * @throws {Error} If the project could not be created.
 */
export async function createProject(
    userId: number,
    createProjectData: CreateProject,
    transaction: TransactionType | undefined = undefined
): Promise<ClientProject> {
    return await runInTransaction(transaction, async (nestedTransaction) => {
        const [project] = await nestedTransaction
            .insert(projects)
            // Callers may pass objects carrying counters the type does not declare; counters must always start from the column default.
            .values(omitKeys(createProjectData, REFERENCE_COUNTER_FIELDS))
            .returning(clientProjectColumns);

        if (!project) {
            throw new Error("Failed to create project");
        }

        await nestedTransaction.insert(usersProjects).values({
            userId: userId,
            projectId: project.id,
            role: USER_ROLES.OWNER,
        });

        return project;
    });
}

/**
 * Updates a project.
 *
 * @param {number} projectId - The id of the project.
 * @param {UpdateProject} updateProjectData - The data of the project.
 * @returns {Promise<ClientProject>} A promise that resolves to the updated project.
 * @throws {Error} If the project could not be updated.
 */
export async function updateProject(projectId: number, updateProjectData: UpdateProject): Promise<ClientProject> {
    const [project] = await db
        .update(projects)
        .set(updateProjectData)
        .where(eq(projects.id, projectId))
        .returning(clientProjectColumns);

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
 * @returns {Promise<ClientProject>} A promise that resolves to the updated project.
 * @throws {Error} If the project could not be updated.
 */
export async function updateProjectLineOfTolerance(
    projectId: number,
    lineOfToleranceData: Pick<UpdateProject, "lineOfToleranceGreen" | "lineOfToleranceRed">
): Promise<ClientProject> {
    const [project] = await db
        .update(projects)
        .set(lineOfToleranceData)
        .where(eq(projects.id, projectId))
        .returning(clientProjectColumns);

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
type ExtendedProject = ClientProject & { role: USER_ROLES; image: string | null; folderId: number | null };

/**
 * Fetches the projects of threatsea with their system images.
 *
 * @returns The data of the projects as an array with its image.
 */
export async function getProjects(userId: number): Promise<ExtendedProject[]> {
    const selectedProjects: ExtendedProject[] = [];
    const items = await db
        .select({ ...clientProjectColumns, role: usersProjects.role, folderId: usersProjects.folderId })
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
        .select({ ...clientProjectColumns, role: usersProjects.role, folderId: usersProjects.folderId })
        .from(projects)
        .innerJoin(usersProjects, eq(projects.id, usersProjects.projectId))
        .where(and(eq(projects.id, projectId), eq(usersProjects.userId, userId)));

    return project ? { ...project, image: null } : null;
}
