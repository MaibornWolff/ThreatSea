/**
 * Export and import are inverse: importing an exported Project File and exporting it again yields the same file,
 * apart from the generator block.
 */
import { readdirSync, readFileSync } from "node:fs";
import request from "supertest";
import { and, asc, eq } from "drizzle-orm";
import { STANDARD_ICON_DATA_URLS, type ProjectFileV1 } from "@repo/project-format";
import { app } from "#server.js";
import { db } from "#db/index.js";
import {
    assets,
    catalogs,
    genericThreats,
    measureImpacts,
    measures,
    projects,
    systems,
    threats,
    usersCatalogs,
} from "#db/schema.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { importedCatalogName } from "#services/project-file/resolve-catalog.service.js";

let cookies: string[];
let csrfToken: string;
let userId: number;

beforeAll(async () => {
    const csrfResponse = await request(app).get("/api/csrf-token");
    csrfToken = csrfResponse.body.token;
    const setCookieHeader = csrfResponse.headers["set-cookie"];
    cookies = setCookieHeader !== undefined ? [setCookieHeader] : [];
    cookies = [...cookies, "accessToken=fakeaccessToken"];
    expect(csrfResponse.status).toBe(200);
    const authResponse = await authenticated(request(app).get("/api/auth/status"));
    userId = authResponse.body.data.userId;
});

function authenticated(httpRequest: request.Test): request.Test {
    return httpRequest.set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
}

async function send(method: "post" | "put" | "delete", url: string, body: object = {}) {
    const response = await authenticated(request(app)[method](url)).send(body);
    expect(response.statusCode, `${method.toUpperCase()} ${url}: ${JSON.stringify(response.body)}`).toBeLessThan(300);
    return response.body;
}

async function importProjectFile(file: ProjectFileV1): Promise<number> {
    const response = await authenticated(request(app).post("/api/import")).send(file);
    expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
    const [project] = await db
        .select()
        .from(projects)
        .where(eq(projects.name, file.project.name))
        .orderBy(asc(projects.id));
    return project!.id;
}

async function exportProjectFile(projectId: number): Promise<ProjectFileV1> {
    const response = await authenticated(request(app).get(`/api/export/${projectId}`));
    expect(response.statusCode, JSON.stringify(response.body)).toBe(200);
    return response.body as ProjectFileV1;
}

function withoutGenerator({ generator: _generator, ...content }: ProjectFileV1) {
    return content;
}

const CUSTOM_TYPE_SYMBOL = "data:image/png;base64,VFlQRQ==";
const CUSTOM_COMPONENT_SYMBOL = "data:image/png;base64,Q09NUE9ORU5U";

/** Seeds a project through the API the way the editor and the threat pages build one. */
async function seedProjectThroughTheApi(): Promise<number> {
    const [catalog] = await db
        .insert(catalogs)
        .values({ name: "Round trip catalog", language: LANGUAGES.DE })
        .returning();
    await db.insert(usersCatalogs).values({ userId, catalogId: catalog!.id, role: USER_ROLES.OWNER });
    const catalogThreat = {
        description: "catalog threat description",
        attacker: ATTACKERS.UNAUTHORIZED_PARTIES,
        probability: 3,
        confidentiality: true,
        integrity: false,
        availability: true,
    };
    await send("post", `/api/catalogs/${catalog!.id}/threats`, {
        ...catalogThreat,
        name: "Processing threat",
        pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
    });
    await send("post", `/api/catalogs/${catalog!.id}/threats`, {
        ...catalogThreat,
        name: "Interface threat",
        pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    });
    const catalogMeasure = await send("post", `/api/catalogs/${catalog!.id}/measures`, {
        name: "Catalog measure",
        description: "catalog measure description",
        attacker: ATTACKERS.ADMINISTRATORS,
        pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
        probability: 2,
        confidentiality: false,
        integrity: true,
        availability: false,
    });

    const project = await send("post", "/api/projects", {
        name: "Round trip project",
        description: "seeded through the API",
        confidentialityLevel: "HIGHLY_CONFIDENTIAL",
        catalogId: catalog!.id,
    });
    const projectId: number = project.id;
    await send("put", `/api/projects/${projectId}/lineOfTolerance`, {
        lineOfToleranceGreen: 4,
        lineOfToleranceRed: 20,
    });
    const assetBody = {
        description: "asset description",
        confidentiality: 4,
        integrity: 2,
        availability: 3,
        confidentialityJustification: "c",
        integrityJustification: "i",
        availabilityJustification: "a",
    };
    const firstAsset = await send("post", `/api/projects/${projectId}/assets`, { ...assetBody, name: "Asset one" });
    const deletedAsset = await send("post", `/api/projects/${projectId}/assets`, { ...assetBody, name: "Gone" });
    const thirdAsset = await send("post", `/api/projects/${projectId}/assets`, { ...assetBody, name: "Asset three" });
    await send("delete", `/api/projects/${projectId}/assets/${deletedAsset.id}`);
    const customType = await send("post", `/api/projects/${projectId}/componentTypes`, {
        name: "Custom type",
        pointsOfAttack: [POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE],
        symbol: CUSTOM_TYPE_SYMBOL,
        standardIcon: null,
    });

    const component = (componentId: string, name: string, type: string | number, x: number, symbol: string) => ({
        id: componentId,
        name,
        type,
        x,
        y: 40,
        gridX: x / 5,
        gridY: 8,
        width: 80,
        height: 80,
        selected: false,
        projectId,
        symbol,
    });
    await send("put", `/api/projects/${projectId}/system`, {
        data: {
            components: [
                { ...component("server", "Server", "SERVER", 100, STANDARD_ICON_DATA_URLS.SERVER), description: "d" },
                {
                    ...component("custom", "Custom", customType.id, 300, CUSTOM_COMPONENT_SYMBOL),
                    communicationInterfaces: [
                        {
                            id: "https",
                            name: "HTTPS",
                            icon: "DeviceHub",
                            type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                            projectId,
                            componentId: "custom",
                        },
                    ],
                },
                component("plain-custom", "Plain", customType.id, 500, CUSTOM_TYPE_SYMBOL),
            ],
            pointsOfAttack: [
                {
                    id: "processing",
                    name: null,
                    type: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
                    componentId: "server",
                    connectionId: null,
                    projectId,
                    connectionPointId: null,
                    assets: [thirdAsset.id, firstAsset.id],
                },
                {
                    id: "https",
                    name: "HTTPS",
                    type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                    componentId: "custom",
                    connectionId: null,
                    projectId,
                    connectionPointId: null,
                    assets: [thirdAsset.id],
                },
                {
                    id: "legacy-point",
                    name: null,
                    type: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
                    componentId: null,
                    connectionId: "server-to-custom",
                    projectId,
                    connectionPointId: null,
                    assets: [],
                },
            ],
            connectionPoints: [{ id: "https", name: "HTTPS", connectionId: "", projectId }],
            connections: [
                {
                    id: "server-to-custom",
                    name: "Server -> Custom",
                    from: { id: "server", anchor: "center", type: "SERVER" },
                    to: { id: "custom", anchor: "left", type: customType.id, communicationInterfaceId: "https" },
                    connectionPoints: [],
                    connectionPointsMeta: [],
                    waypoints: [180, 80, 300, 80],
                    recalculate: false,
                    projectId,
                    pinned: true,
                },
            ],
            annotations: [
                {
                    id: "note",
                    projectId,
                    type: "text",
                    x: 10,
                    y: 20,
                    width: 30,
                    height: 40,
                    text: "note",
                    stroke: "#000000",
                    strokeWidth: 2,
                },
            ],
            lastAutoSaveDate: new Date().toISOString(),
        },
        image: null,
    });

    const [processingGenericThreat] = await db
        .select()
        .from(genericThreats)
        .where(and(eq(genericThreats.projectId, projectId), eq(genericThreats.pointOfAttackId, "processing")));
    const generic = processingGenericThreat!;
    const [generatedThreat] = await db.select().from(threats).where(eq(threats.genericThreatId, generic.id));
    const secondThreat = await send("post", `/api/projects/${projectId}/system/threats/${generic.id}`, {
        name: "Second threat",
        description: "second",
        probability: 5,
        confidentiality: false,
        integrity: true,
        availability: false,
        status: THREAT_STATUSES.IN_PROGRESS,
    });
    await send("delete", `/api/projects/${projectId}/system/threats/${generatedThreat!.id}`);
    const firstMeasure = await send("post", `/api/projects/${projectId}/system/measures`, {
        name: "Deleted measure",
        description: "",
        scheduledAt: "2026-03-14",
        catalogMeasureId: null,
    });
    const measure = await send("post", `/api/projects/${projectId}/system/measures`, {
        name: "Measure",
        description: "measure description",
        scheduledAt: "2026-03-15",
        catalogMeasureId: catalogMeasure.id,
    });
    await send("delete", `/api/projects/${projectId}/system/measures/${firstMeasure.id}`);
    await send("post", `/api/projects/${projectId}/system/measureImpacts`, {
        measureId: measure.id,
        threatId: secondThreat.id,
        description: "impact description",
        setsOutOfScope: false,
        impactsProbability: true,
        impactsDamage: true,
        probability: 2,
        damage: 3,
    });
    return projectId;
}

/**
 * Seeds a project on one catalog with a measure from it, then switches the project to a second catalog, so the measure
 * references an entry the current catalog does not contain. The system is saved before the switch, so its generic
 * threat comes from the old catalog, or after it, so its generic threat comes from the new one.
 */
async function seedProjectWithChangedCatalog(
    projectName: string,
    genericThreatCatalog: "old" | "new"
): Promise<number> {
    const createCatalogWith = async (name: string, threatNames: string[], measureName: string) => {
        const [catalog] = await db.insert(catalogs).values({ name, language: LANGUAGES.EN }).returning();
        await db.insert(usersCatalogs).values({ userId, catalogId: catalog!.id, role: USER_ROLES.OWNER });
        for (const threatName of threatNames) {
            await send("post", `/api/catalogs/${catalog!.id}/threats`, {
                name: threatName,
                description: "catalog threat description",
                attacker: ATTACKERS.UNAUTHORIZED_PARTIES,
                pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
                probability: 3,
                confidentiality: true,
                integrity: false,
                availability: true,
            });
        }
        const catalogMeasure = await send("post", `/api/catalogs/${catalog!.id}/measures`, {
            name: measureName,
            description: "catalog measure description",
            attacker: ATTACKERS.ADMINISTRATORS,
            pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
            probability: 2,
            confidentiality: false,
            integrity: true,
            availability: false,
        });
        return { catalogId: catalog!.id, catalogMeasureId: catalogMeasure.id as number };
    };
    const oldCatalog = await createCatalogWith("Old round trip catalog", ["Old threat"], "Old measure");
    const projectBody = {
        name: projectName,
        description: "",
        confidentialityLevel: "INTERNAL",
    };
    const project = await send("post", "/api/projects", { ...projectBody, catalogId: oldCatalog.catalogId });
    const projectId: number = project.id;
    const saveSystem = () =>
        send("put", `/api/projects/${projectId}/system`, {
            data: {
                components: [
                    {
                        id: "server",
                        name: "Server",
                        type: "SERVER",
                        x: 0,
                        y: 0,
                        gridX: 0,
                        gridY: 0,
                        width: 80,
                        height: 80,
                        selected: false,
                        projectId,
                        symbol: STANDARD_ICON_DATA_URLS.SERVER,
                    },
                ],
                pointsOfAttack: [
                    {
                        id: "processing",
                        name: null,
                        type: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
                        componentId: "server",
                        connectionId: null,
                        projectId,
                        connectionPointId: null,
                        assets: [],
                    },
                ],
                connectionPoints: [],
                connections: [],
                lastAutoSaveDate: new Date().toISOString(),
            },
            image: null,
        });
    if (genericThreatCatalog === "old") {
        await saveSystem();
    }
    await send("post", `/api/projects/${projectId}/system/measures`, {
        name: "Measure",
        description: "",
        scheduledAt: "2026-03-15",
        catalogMeasureId: oldCatalog.catalogMeasureId,
    });
    const newCatalog = await createCatalogWith("New round trip catalog", ["New threat"], "New measure");
    await send("put", `/api/projects/${projectId}`, {
        ...projectBody,
        lineOfToleranceGreen: 4,
        lineOfToleranceRed: 20,
        catalogId: newCatalog.catalogId,
    });
    if (genericThreatCatalog === "new") {
        await saveSystem();
    }
    return projectId;
}

describe("project file round trip", () => {
    it.each([
        { genericThreatCatalog: "old" as const, catalogThreatKeys: ["CAT-T-2"], catalogThreatCount: 2 },
        // Review Focus 2: the generic threat resolves into the new catalog's own entries, the measure to the appended one.
        { genericThreatCatalog: "new" as const, catalogThreatKeys: ["CAT-T-1"], catalogThreatCount: 1 },
    ])(
        "reproduces the keys of a project whose catalog was changed, generic threat from the $genericThreatCatalog catalog",
        async ({ genericThreatCatalog, catalogThreatKeys, catalogThreatCount }) => {
            const projectName = `Changed catalog round trip (${genericThreatCatalog})`;
            const firstExport = await exportProjectFile(
                await seedProjectWithChangedCatalog(projectName, genericThreatCatalog)
            );
            expect(firstExport.catalog.threats).toHaveLength(catalogThreatCount);
            expect(firstExport.genericThreats.map((genericThreat) => genericThreat.catalogThreat)).toEqual(
                catalogThreatKeys
            );
            expect(firstExport.catalog.measures.map(({ key, name }) => ({ key, name }))).toEqual([
                { key: "CAT-M-1", name: "New measure" },
                { key: "CAT-M-2", name: "Old measure" },
            ]);
            expect(firstExport.measures.map((measure) => measure.catalogMeasure)).toEqual(["CAT-M-2"]);

            const renamed = { ...firstExport.project, name: `${projectName} again` };
            const secondExport = await exportProjectFile(await importProjectFile({ ...firstExport, project: renamed }));

            // The user owns the new catalog, whose contents differ from the exported one, so the import names its copy
            // after the project.
            expect(withoutGenerator(secondExport)).toEqual({
                ...withoutGenerator(firstExport),
                project: renamed,
                catalog: { ...firstExport.catalog, name: importedCatalogName(firstExport.catalog.name, renamed.name) },
            });
        }
    );

    it("exports an imported project file unchanged", async () => {
        const file = JSON.parse(
            readFileSync(
                new URL("../../../packages/project-format/tests/fixtures/v1/project-full.json", import.meta.url),
                "utf-8"
            )
        ) as ProjectFileV1;
        file.project.name = "Round trip fixture";
        file.catalog.name = "Round trip fixture catalog";

        const exported = await exportProjectFile(await importProjectFile(file));

        expect(withoutGenerator(exported)).toEqual(withoutGenerator(file));
    });

    it("reuses the catalog of a project when its export is imported again", async () => {
        const file = JSON.parse(
            readFileSync(
                new URL("../../../packages/project-format/tests/fixtures/v1/project-full.json", import.meta.url),
                "utf-8"
            )
        ) as ProjectFileV1;
        file.project.name = "Catalog reuse round trip";
        file.catalog.name = "Catalog reuse round trip catalog";
        file.catalog.threats[0]!.description = `${Math.random()}`;
        const firstProjectId = await importProjectFile(file);

        const exported = await exportProjectFile(firstProjectId);
        const secondProjectId = await importProjectFile({
            ...exported,
            project: { ...exported.project, name: "Catalog reuse round trip again" },
        });

        const [first, second] = await Promise.all(
            [firstProjectId, secondProjectId].map(
                async (projectId) => (await db.select().from(projects).where(eq(projects.id, projectId)))[0]!
            )
        );
        expect(second!.catalogId).toBe(first!.catalogId);
        expect(
            await db.select().from(catalogs).where(eq(catalogs.name, "Catalog reuse round trip catalog"))
        ).toHaveLength(1);
    });

    it("exports the Playwright fixture unchanged after importing it", async () => {
        // The e2e suite imports this file but does not run with the unit tests, so a format change must not break it.
        const file = JSON.parse(
            readFileSync(new URL("../../frontend/playwright/fixtures/project-file.json", import.meta.url), "utf-8")
        ) as ProjectFileV1;
        file.project.name = "Round trip Playwright fixture";

        const exported = await exportProjectFile(await importProjectFile(file));

        expect(withoutGenerator(exported)).toEqual(withoutGenerator(file));
    });

    it("exports the same file after importing the export of a project built through the API", async () => {
        const firstExport = await exportProjectFile(await seedProjectThroughTheApi());
        expect(firstExport.genericThreats.length).toBeGreaterThan(0);
        expect(firstExport.measures.map((measure) => measure.key)).toEqual(["M-2"]);

        const secondExport = await exportProjectFile(
            await importProjectFile({ ...firstExport, project: { ...firstExport.project, name: "Round trip again" } })
        );

        expect(withoutGenerator(secondExport)).toEqual({
            ...withoutGenerator(firstExport),
            project: { ...firstExport.project, name: "Round trip again" },
        });
    });
});

describe("legacy production exports", () => {
    // Real Legacy Exports, shared with the format package's upgrade tests.
    const fixtureDirectory = new URL("../../../packages/project-format/tests/fixtures/legacy-v3/", import.meta.url);
    const files = readdirSync(fixtureDirectory).filter((fileName) => fileName.endsWith(".json"));

    it.each(files)("imports %s with every entity and exports a file that round-trips", async (fileName) => {
        const legacy = JSON.parse(readFileSync(new URL(fileName, fixtureDirectory), "utf-8"));
        legacy.project.name = `${legacy.project.name} (legacy round trip)`;

        const response = await authenticated(request(app).post("/api/import")).send(legacy);
        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
        const [project] = await db.select().from(projects).where(eq(projects.name, legacy.project.name));
        const projectId = project!.id;

        const rowsOf = async (table: typeof assets | typeof measures | typeof threats) =>
            db.select().from(table).where(eq(table.projectId, projectId));
        const measureIds = (await rowsOf(measures)).map((measure) => measure.id);
        const storedImpacts = (await db.select().from(measureImpacts)).filter((impact) =>
            measureIds.includes(impact.measureId)
        );
        const [system] = await db.select().from(systems).where(eq(systems.projectId, projectId));
        expect({
            assets: (await rowsOf(assets)).length,
            measures: measureIds.length,
            threats: (await rowsOf(threats)).length,
            measureImpacts: storedImpacts.length,
            components: system!.data!.components.length,
            connections: system!.data!.connections.length,
            annotations: system!.data!.annotations?.length ?? 0,
        }).toEqual({
            assets: legacy.assets.length,
            measures: legacy.measures.length,
            threats: legacy.threats.length,
            measureImpacts: legacy.measureImpacts.length,
            components: legacy.system.data.components.length,
            connections: legacy.system.data.connections.length,
            annotations: legacy.system.data.annotations?.length ?? 0,
        });

        const firstExport = await exportProjectFile(projectId);
        const renamed = { ...firstExport.project, name: `${firstExport.project.name} again` };
        const secondExport = await exportProjectFile(await importProjectFile({ ...firstExport, project: renamed }));

        expect(withoutGenerator(secondExport)).toEqual({ ...withoutGenerator(firstExport), project: renamed });
    });
});
