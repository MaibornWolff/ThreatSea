/**
 * Export of a project as a Project File (format version 1): references become keys, database ids never leave
 * the server, and the result always passes the format's own schema and integrity check.
 */
import request from "supertest";
import { and, eq } from "drizzle-orm";
import {
    checkProjectFileIntegrity,
    compileProjectFileV1,
    parseProjectFile,
    PROJECT_SCHEMA_ID,
    STANDARD_ICON_DATA_URLS,
    type ProjectFileV1,
} from "@repo/project-format";
import { app } from "#server.js";
import { db } from "#db/index.js";
import {
    catalogMeasures,
    catalogs,
    componentTypes,
    genericThreats,
    measureImpacts,
    measures,
    projects,
    systems,
    threats,
    usersCatalogs,
    usersProjects,
} from "#db/schema.js";
import { Logger } from "#logging/index.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { STANDARD_ICONS } from "#types/standard-icons.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";

// APP_VERSION is read once at config load; the mock lets a test switch it without reloading modules.
const appVersionOverride = vi.hoisted(() => ({ value: "1.2.3" as string | undefined }));
vi.mock("#config/config.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("#config/config.js")>();
    return {
        ...actual,
        get APP_VERSION() {
            return appVersionOverride.value;
        },
    };
});

const CUSTOM_TYPE_SYMBOL = "data:image/png;base64,VFlQRQ==";
const CUSTOM_COMPONENT_SYMBOL = "data:image/png;base64,Q09NUE9ORU5U";

const SERVER_COMPONENT_ID = "server-component";
const CUSTOM_COMPONENT_ID = "custom-component";
const PROCESSING_POINT_OF_ATTACK_ID = "processing-point";
const COMMUNICATION_INTERFACE_ID = "https-interface";
const LEGACY_CONNECTION_POINT_OF_ATTACK_ID = "legacy-point";
const CONNECTION_ID = "server-to-custom";
const ANNOTATION_ID = "note-rectangle";

const CATALOG_THREAT_BODY = {
    description: "catalog threat description",
    attacker: ATTACKERS.UNAUTHORIZED_PARTIES,
    probability: 3,
    confidentiality: true,
    integrity: false,
    availability: true,
};

const ASSET_BODY = {
    description: "asset description",
    confidentiality: 4,
    integrity: 2,
    availability: 3,
    confidentialityJustification: "c",
    integrityJustification: "i",
    availabilityJustification: "a",
};

const projectFileValidator = compileProjectFileV1();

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

async function createCatalog(): Promise<number> {
    const [catalog] = await db.insert(catalogs).values({ name: "Export catalog", language: LANGUAGES.DE }).returning();
    await db.insert(usersCatalogs).values({ userId, catalogId: catalog!.id, role: USER_ROLES.OWNER });
    return catalog!.id;
}

async function createProject(catalogId: number, name = "Export project"): Promise<number> {
    const project = await send("post", "/api/projects", {
        name,
        description: "project description",
        confidentialityLevel: CONFIDENTIALITY_LEVELS.CONFIDENTIAL,
        catalogId,
    });
    await send("put", `/api/projects/${project.id}/lineOfTolerance`, {
        lineOfToleranceGreen: 4,
        lineOfToleranceRed: 20,
    });
    return project.id;
}

interface SeededProject {
    projectId: number;
    catalogId: number;
    processingGenericThreatId: number;
    communicationInterfaceGenericThreatId: number;
    remainingThreatId: number;
}

/**
 * Seeds a project through the API: two catalog threats and a catalog measure, assets A-1 and A-3 (A-2 deleted),
 * a custom component type, a system with a standard and a custom component, a communication interface, an unused point of attack
 * on a connection as builds before 1.0 could write it, an annotation, a second threat whose first sibling is deleted (so its key ends in ".2"),
 * a measure and a measure impact.
 */
async function seedProject(): Promise<SeededProject> {
    const catalogId = await createCatalog();
    await send("post", `/api/catalogs/${catalogId}/threats`, {
        ...CATALOG_THREAT_BODY,
        name: "Processing threat",
        pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
    });
    await send("post", `/api/catalogs/${catalogId}/threats`, {
        ...CATALOG_THREAT_BODY,
        name: "Interface threat",
        pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    });
    const catalogMeasure = await send("post", `/api/catalogs/${catalogId}/measures`, {
        name: "Catalog measure",
        description: "catalog measure description",
        attacker: ATTACKERS.ADMINISTRATORS,
        pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
        probability: 2,
        confidentiality: false,
        integrity: true,
        availability: false,
    });

    const projectId = await createProject(catalogId);
    const firstAsset = await send("post", `/api/projects/${projectId}/assets`, { ...ASSET_BODY, name: "Asset one" });
    const deletedAsset = await send("post", `/api/projects/${projectId}/assets`, { ...ASSET_BODY, name: "Gone" });
    const thirdAsset = await send("post", `/api/projects/${projectId}/assets`, { ...ASSET_BODY, name: "Asset three" });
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
                {
                    ...component(SERVER_COMPONENT_ID, "Server", "SERVER", 100, STANDARD_ICON_DATA_URLS.SERVER),
                    description: "the server",
                },
                {
                    ...component(CUSTOM_COMPONENT_ID, "Custom", customType.id, 300, CUSTOM_COMPONENT_SYMBOL),
                    communicationInterfaces: [
                        {
                            id: COMMUNICATION_INTERFACE_ID,
                            name: "HTTPS",
                            icon: "DeviceHub",
                            type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                            projectId,
                            componentId: CUSTOM_COMPONENT_ID,
                        },
                    ],
                },
            ],
            pointsOfAttack: [
                {
                    id: PROCESSING_POINT_OF_ATTACK_ID,
                    name: null,
                    type: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
                    componentId: SERVER_COMPONENT_ID,
                    connectionId: null,
                    projectId,
                    connectionPointId: null,
                    assets: [firstAsset.id, thirdAsset.id],
                },
                {
                    id: COMMUNICATION_INTERFACE_ID,
                    name: "HTTPS point",
                    type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                    componentId: CUSTOM_COMPONENT_ID,
                    connectionId: null,
                    projectId,
                    connectionPointId: null,
                    assets: [thirdAsset.id],
                },
                {
                    id: LEGACY_CONNECTION_POINT_OF_ATTACK_ID,
                    name: null,
                    type: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
                    componentId: null,
                    connectionId: CONNECTION_ID,
                    projectId,
                    connectionPointId: null,
                    assets: [],
                },
            ],
            connectionPoints: [{ id: COMMUNICATION_INTERFACE_ID, name: "HTTPS", connectionId: "", projectId }],
            connections: [
                {
                    id: CONNECTION_ID,
                    name: "Server -> Custom",
                    from: { id: SERVER_COMPONENT_ID, anchor: "right", type: "SERVER" },
                    to: {
                        id: CUSTOM_COMPONENT_ID,
                        anchor: "left",
                        type: customType.id,
                        communicationInterfaceId: COMMUNICATION_INTERFACE_ID,
                    },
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
                    id: ANNOTATION_ID,
                    projectId,
                    type: "rect",
                    x: 10,
                    y: 20,
                    width: 30,
                    height: 40,
                    stroke: "#000000",
                    strokeWidth: 2,
                },
            ],
            lastAutoSaveDate: new Date().toISOString(),
        },
        image: null,
    });

    const genericThreatRows = await db.select().from(genericThreats).where(eq(genericThreats.projectId, projectId));
    const genericThreatIdOf = (pointOfAttackId: string) =>
        genericThreatRows.find((row) => row.pointOfAttackId === pointOfAttackId)!.id;
    const processingGenericThreatId = genericThreatIdOf(PROCESSING_POINT_OF_ATTACK_ID);
    const communicationInterfaceGenericThreatId = genericThreatIdOf(COMMUNICATION_INTERFACE_ID);

    const [generatedThreat] = await db
        .select()
        .from(threats)
        .where(eq(threats.genericThreatId, processingGenericThreatId));
    const remainingThreat = await send(
        "post",
        `/api/projects/${projectId}/system/threats/${processingGenericThreatId}`,
        {
            name: "Second threat",
            description: "second threat description",
            probability: 5,
            confidentiality: false,
            integrity: true,
            availability: false,
            status: THREAT_STATUSES.IN_PROGRESS,
        }
    );
    await send("delete", `/api/projects/${projectId}/system/threats/${generatedThreat!.id}`);

    const measure = await send("post", `/api/projects/${projectId}/system/measures`, {
        name: "Measure",
        description: "measure description",
        scheduledAt: "2026-03-15",
        catalogMeasureId: catalogMeasure.id,
    });
    await send("post", `/api/projects/${projectId}/system/measureImpacts`, {
        measureId: measure.id,
        threatId: remainingThreat.id,
        description: "impact description",
        setsOutOfScope: false,
        impactsProbability: true,
        impactsDamage: false,
        probability: 2,
        damage: null,
    });

    return {
        projectId,
        catalogId,
        processingGenericThreatId,
        communicationInterfaceGenericThreatId,
        remainingThreatId: remainingThreat.id,
    };
}

function exportRequest(projectId: number) {
    return authenticated(request(app).get(`/api/export/${projectId}`));
}

async function exportProjectFile(projectId: number): Promise<ProjectFileV1> {
    const response = await exportRequest(projectId);
    expect(response.statusCode, JSON.stringify(response.body)).toBe(200);
    return response.body as ProjectFileV1;
}

async function genericThreatNumber(genericThreatId: number): Promise<number> {
    const [row] = await db.select().from(genericThreats).where(eq(genericThreats.id, genericThreatId));
    return row!.number;
}

function collectKeys(value: unknown, keys: string[] = []): string[] {
    if (Array.isArray(value)) {
        value.forEach((item) => collectKeys(item, keys));
    } else if (typeof value === "object" && value !== null) {
        for (const [key, nested] of Object.entries(value)) {
            keys.push(key);
            collectKeys(nested, keys);
        }
    }
    return keys;
}

function collectIdValues(value: unknown, ids: unknown[] = []): unknown[] {
    if (Array.isArray(value)) {
        value.forEach((item) => collectIdValues(item, ids));
    } else if (typeof value === "object" && value !== null) {
        for (const [key, nested] of Object.entries(value)) {
            if (key === "id") {
                ids.push(nested);
            }
            collectIdValues(nested, ids);
        }
    }
    return ids;
}

describe("project file export", () => {
    let seeded: SeededProject;
    let file: ProjectFileV1;

    beforeAll(async () => {
        seeded = await seedProject();
        file = await exportProjectFile(seeded.projectId);
    });

    it("passes the project file schema and integrity check", () => {
        expect(projectFileValidator.Check(file)).toBe(true);
        expect(checkProjectFileIntegrity(file).issues).toEqual([]);
        expect(file.$schema).toBe(PROJECT_SCHEMA_ID);
    });

    it("writes the generator block with the configured app version", () => {
        expect(file.generator).toEqual({
            name: "ThreatSea",
            version: "1.2.3",
            exportedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
        });
    });

    it("leaves the generator version out when APP_VERSION is unset", async () => {
        appVersionOverride.value = undefined;
        try {
            const unversioned = await exportProjectFile(seeded.projectId);

            expect(unversioned.generator).toEqual({
                name: "ThreatSea",
                exportedAt: expect.stringMatching(/Z$/),
            });
            expect(unversioned.generator).not.toHaveProperty("version");
            expect(projectFileValidator.Check(unversioned)).toBe(true);
        } finally {
            appVersionOverride.value = "1.2.3";
        }
    });

    it("offers the file as a download named after the project", async () => {
        const catalogId = await createCatalog();
        const projectId = await createProject(catalogId, "Übersicht & Co");

        const response = await exportRequest(projectId);

        expect(response.statusCode).toBe(200);
        expect(response.headers["content-disposition"]).toBe(
            `attachment; filename="_bersicht & Co.threatsea.json"; filename*=UTF-8''${encodeURIComponent("Übersicht & Co")}.threatsea.json`
        );
        expect(response.headers["content-type"]).toMatch(/^application\/json/);
    });

    it("adds an ASCII fallback and encodes quotes in the download name", async () => {
        const catalogId = await createCatalog();
        const projectId = await createProject(catalogId, 'Prüfung "A"');

        const response = await exportRequest(projectId);

        expect(response.headers["content-disposition"]).toBe(
            `attachment; filename="Pr_fung _A_.threatsea.json"; filename*=UTF-8''Pr%C3%BCfung%20%22A%22.threatsea.json`
        );
    });

    it("exports the project settings", () => {
        expect(file.project).toEqual({
            name: "Export project",
            description: "project description",
            confidentialityLevel: "CONFIDENTIAL",
            lineOfToleranceGreen: 4,
            lineOfToleranceRed: 20,
        });
    });

    it("exports the complete catalog with file-local keys in database order", () => {
        expect(file.catalog).toEqual({
            name: "Export catalog",
            language: "DE",
            threats: [
                {
                    key: "CAT-T-1",
                    name: "Processing threat",
                    pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                    ...CATALOG_THREAT_BODY,
                },
                {
                    key: "CAT-T-2",
                    name: "Interface threat",
                    pointOfAttack: "COMMUNICATION_INTERFACES",
                    ...CATALOG_THREAT_BODY,
                },
            ],
            measures: [
                {
                    key: "CAT-M-1",
                    name: "Catalog measure",
                    description: "catalog measure description",
                    pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                    attacker: "ADMINISTRATORS",
                    probability: 2,
                    confidentiality: false,
                    integrity: true,
                    availability: false,
                },
            ],
        });
    });

    it("exports the catalog even when the owner is no member of it", async () => {
        await db
            .delete(usersCatalogs)
            .where(and(eq(usersCatalogs.userId, userId), eq(usersCatalogs.catalogId, seeded.catalogId)));

        const exported = await exportProjectFile(seeded.projectId);

        expect(exported.catalog).toEqual(file.catalog);
    });

    it("keys assets, threats and measures by their stored references", async () => {
        const processingNumber = await genericThreatNumber(seeded.processingGenericThreatId);
        const communicationInterfaceNumber = await genericThreatNumber(seeded.communicationInterfaceGenericThreatId);
        const [remainingThreat] = await db.select().from(threats).where(eq(threats.id, seeded.remainingThreatId));

        expect(remainingThreat!.number).toBe(2);
        expect(file.assets.map((asset) => [asset.key, asset.name])).toEqual([
            ["A-1", "Asset one"],
            ["A-3", "Asset three"],
        ]);
        expect(file.genericThreats.map((genericThreat) => [genericThreat.key, genericThreat.pointOfAttack])).toEqual(
            [
                [`T-${processingNumber}`, PROCESSING_POINT_OF_ATTACK_ID],
                [`T-${communicationInterfaceNumber}`, COMMUNICATION_INTERFACE_ID],
            ].sort(([firstKey], [secondKey]) => firstKey!.localeCompare(secondKey!))
        );
        expect(file.threats.map((threat) => threat.key)).toEqual(
            [`T-${processingNumber}.2`, `T-${communicationInterfaceNumber}.1`].sort()
        );
        expect(file.measures.map((measure) => measure.key)).toEqual(["M-1"]);
    });

    it("exports the content of assets, threats, measures and measure impacts", async () => {
        const processingKey = `T-${await genericThreatNumber(seeded.processingGenericThreatId)}`;

        expect(file.assets[0]).toEqual({ key: "A-1", name: "Asset one", ...ASSET_BODY });
        expect(file.genericThreats.find((genericThreat) => genericThreat.key === processingKey)).toEqual({
            key: processingKey,
            catalogThreat: "CAT-T-1",
            pointOfAttack: PROCESSING_POINT_OF_ATTACK_ID,
            name: "Processing threat",
            description: CATALOG_THREAT_BODY.description,
            attacker: CATALOG_THREAT_BODY.attacker,
        });
        expect(file.threats.find((threat) => threat.key === `${processingKey}.2`)).toEqual({
            key: `${processingKey}.2`,
            genericThreat: processingKey,
            name: "Second threat",
            description: "second threat description",
            probability: 5,
            confidentiality: false,
            integrity: true,
            availability: false,
            status: "in progress",
        });
        expect(file.measures).toEqual([
            {
                key: "M-1",
                catalogMeasure: "CAT-M-1",
                name: "Measure",
                description: "measure description",
                scheduledAt: "2026-03-15",
            },
        ]);
        expect(file.measureImpacts).toEqual([
            {
                threat: `${processingKey}.2`,
                measure: "M-1",
                description: "impact description",
                setsOutOfScope: false,
                impactsProbability: true,
                impactsDamage: false,
                probability: 2,
                damage: null,
            },
        ]);
    });

    it("exports component types and components with their references", () => {
        expect(file.componentTypes).toEqual([
            {
                key: "TYPE-1",
                name: "Custom type",
                pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"],
                symbol: CUSTOM_TYPE_SYMBOL,
            },
        ]);
        expect(file.components).toEqual([
            {
                key: "C-1",
                id: SERVER_COMPONENT_ID,
                name: "Server",
                description: "the server",
                type: "SERVER",
                x: 100,
                y: 40,
            },
            {
                key: "C-2",
                id: CUSTOM_COMPONENT_ID,
                name: "Custom",
                type: "TYPE-1",
                x: 300,
                y: 40,
                symbol: CUSTOM_COMPONENT_SYMBOL,
            },
        ]);
    });

    it("exports a communication interface once and never as point of attack", () => {
        expect(file.communicationInterfaces).toEqual([
            { id: COMMUNICATION_INTERFACE_ID, component: "C-2", name: "HTTPS", icon: "DeviceHub", assets: ["A-3"] },
        ]);
        expect(file.pointsOfAttack).toEqual([
            {
                id: PROCESSING_POINT_OF_ATTACK_ID,
                component: "C-1",
                type: "PROCESSING_INFRASTRUCTURE",
                assets: ["A-1", "A-3"],
            },
        ]);
    });

    it("exports a communication infrastructure point of attack on a connection, also when no threat uses it", () => {
        expect(file.pointsOfAttackOnConnections).toEqual([
            { id: LEGACY_CONNECTION_POINT_OF_ATTACK_ID, connection: CONNECTION_ID, assets: [] },
        ]);
        expect(file.pointsOfAttack.map((pointOfAttack) => pointOfAttack.id)).not.toContain(
            LEGACY_CONNECTION_POINT_OF_ATTACK_ID
        );
    });

    it("exports connections and annotations without editor state", () => {
        expect(file.connections).toEqual([
            {
                id: CONNECTION_ID,
                name: "Server -> Custom",
                from: { component: "C-1", anchor: "right" },
                to: { component: "C-2", anchor: "left", communicationInterface: COMMUNICATION_INTERFACE_ID },
                waypoints: [180, 80, 300, 80],
                pinned: true,
            },
        ]);
        expect(file.annotations).toEqual([
            {
                id: ANNOTATION_ID,
                type: "rect",
                x: 10,
                y: 20,
                width: 30,
                height: 40,
                stroke: "#000000",
                strokeWidth: 2,
            },
        ]);
    });

    it("leaves out database ids, project ids, timestamps and reference counters", () => {
        const keys = new Set(collectKeys(file));
        for (const forbiddenKey of [
            "projectId",
            "catalogId",
            "userId",
            "createdAt",
            "updatedAt",
            "number",
            "nextAssetNumber",
            "nextGenericThreatNumber",
            "nextThreatNumber",
            "nextMeasureNumber",
            "nextComponentNumber",
            "genericThreatId",
            "threatId",
            "measureId",
            "catalogThreatId",
            "catalogMeasureId",
            "componentId",
            "connectionId",
            "gridX",
            "selected",
            "lastAutoSaveDate",
            "image",
        ]) {
            expect(keys, forbiddenKey).not.toContain(forbiddenKey);
        }
        for (const id of collectIdValues(file)) {
            expect(typeof id).toBe("string");
        }
    });

    it("exports the same file twice apart from the generator", async () => {
        const second = await exportProjectFile(seeded.projectId);

        const { generator: _firstGenerator, ...firstContent } = file;
        const { generator: _secondGenerator, ...secondContent } = second;
        expect(JSON.stringify(secondContent)).toBe(JSON.stringify(firstContent));
    });
});

describe("project file export of special projects", () => {
    it("exports empty system arrays for a project without a saved system", async () => {
        const projectId = await createProject(await createCatalog());

        const file = await exportProjectFile(projectId);

        expect(projectFileValidator.Check(file)).toBe(true);
        expect(file.components).toEqual([]);
        expect(file.communicationInterfaces).toEqual([]);
        expect(file.pointsOfAttack).toEqual([]);
        expect(file.connections).toEqual([]);
        expect(file.annotations).toEqual([]);
        expect(file.genericThreats).toEqual([]);
        expect(file.catalog.threats).toEqual([]);
    });

    async function exportTwoClientsConnectedBy(
        connections: { id: string; from: object; to: object; communicationInterfaceId?: string; name?: undefined }[]
    ): Promise<ProjectFileV1> {
        const projectId = await createProject(await createCatalog());
        const component = (componentId: string, x: number) => ({
            id: componentId,
            name: componentId,
            type: "CLIENT",
            x,
            y: 0,
            gridX: x / 5,
            gridY: 0,
            width: 80,
            height: 80,
            selected: false,
            projectId,
            symbol: STANDARD_ICON_DATA_URLS.CLIENT,
            communicationInterfaces: [
                { id: `${componentId}-port`, name: "Port", type: "COMMUNICATION_INTERFACES", projectId, componentId },
            ],
        });
        await send("put", `/api/projects/${projectId}/system`, {
            data: {
                components: [component("left-client", 0), component("right-client", 200)],
                pointsOfAttack: [],
                connectionPoints: [],
                connections: connections.map((connection) => ({
                    name: "left -> right",
                    connectionPoints: [],
                    connectionPointsMeta: [],
                    waypoints: [],
                    recalculate: false,
                    projectId,
                    ...connection,
                })),
                lastAutoSaveDate: new Date().toISOString(),
            },
        });
        return await exportProjectFile(projectId);
    }

    const LEFT_TO_RIGHT = {
        from: { id: "left-client", anchor: "right", type: "CLIENT" },
        to: { id: "right-client", anchor: "left", type: "CLIENT" },
    };

    it.each([
        { owner: "from component", communicationInterfaceId: "left-client-port", side: "from" },
        { owner: "to component", communicationInterfaceId: "right-client-port", side: "to" },
        { owner: "no component (deleted)", communicationInterfaceId: "deleted-port", side: null },
    ])(
        "assigns a legacy connection-level communication interface owned by the $owner to its endpoint",
        async ({ communicationInterfaceId, side }) => {
            const file = await exportTwoClientsConnectedBy([
                { id: "legacy-connection", ...LEFT_TO_RIGHT, communicationInterfaceId },
            ]);

            expect(projectFileValidator.Check(file)).toBe(true);
            expect(checkProjectFileIntegrity(file).issues).toEqual([]);
            expect(file.communicationInterfaces).toEqual([
                { id: "left-client-port", component: "C-1", name: "Port", icon: null, assets: [] },
                { id: "right-client-port", component: "C-2", name: "Port", icon: null, assets: [] },
            ]);
            const from = { component: "C-1", anchor: "right" };
            const to = { component: "C-2", anchor: "left" };
            expect(file.connections).toEqual([
                {
                    id: "legacy-connection",
                    name: "left -> right",
                    from: side === "from" ? { ...from, communicationInterface: communicationInterfaceId } : from,
                    to: side === "to" ? { ...to, communicationInterface: communicationInterfaceId } : to,
                    waypoints: [],
                    pinned: false,
                },
            ]);
        }
    );

    it.each([
        { side: "from", case: "a deleted communication interface", communicationInterfaceId: "deleted-port" },
        { side: "to", case: "a deleted communication interface", communicationInterfaceId: "deleted-port" },
        {
            side: "from",
            case: "a communication interface of the other endpoint",
            communicationInterfaceId: "right-client-port",
        },
        {
            side: "to",
            case: "a communication interface of the other endpoint",
            communicationInterfaceId: "left-client-port",
        },
    ])(
        "drops the $side communication interface of a connection when it names $case",
        async ({ side, communicationInterfaceId }) => {
            const withCommunicationInterface = { communicationInterfaceId };
            const file = await exportTwoClientsConnectedBy([
                {
                    id: "dangling-connection",
                    from:
                        side === "from" ? { ...LEFT_TO_RIGHT.from, ...withCommunicationInterface } : LEFT_TO_RIGHT.from,
                    to: side === "to" ? { ...LEFT_TO_RIGHT.to, ...withCommunicationInterface } : LEFT_TO_RIGHT.to,
                },
            ]);

            expect(projectFileValidator.Check(file)).toBe(true);
            expect(checkProjectFileIntegrity(file).issues).toEqual([]);
            expect(file.connections).toEqual([
                {
                    id: "dangling-connection",
                    name: "left -> right",
                    from: { component: "C-1", anchor: "right" },
                    to: { component: "C-2", anchor: "left" },
                    waypoints: [],
                    pinned: false,
                },
            ]);
        }
    );

    it("exports and re-imports components and connections with 32-digit hex ids as the editor once wrote them", async () => {
        const leftId = "0b63a949567c401ca1fe4542e1790dbd";
        const rightId = "a5e2b1bd72e54bc69981fadcd7f463cc";
        const connectionId = "c9289e27dd88409c9813cb14d008f4f8";
        const projectId = await createProject(await createCatalog(), "Hex id project");
        const component = (componentId: string, x: number) => ({
            id: componentId,
            name: componentId,
            type: "CLIENT",
            x,
            y: 0,
            gridX: x / 5,
            gridY: 0,
            width: 80,
            height: 80,
            selected: false,
            projectId,
            symbol: STANDARD_ICON_DATA_URLS.CLIENT,
            communicationInterfaces: [],
        });
        await send("put", `/api/projects/${projectId}/system`, {
            data: {
                components: [component(leftId, 0), component(rightId, 200)],
                pointsOfAttack: [],
                connectionPoints: [],
                connections: [
                    {
                        id: connectionId,
                        name: "left -> right",
                        from: { id: leftId, anchor: "right", type: "CLIENT" },
                        to: { id: rightId, anchor: "left", type: "CLIENT" },
                        connectionPoints: [],
                        connectionPointsMeta: [],
                        waypoints: [],
                        recalculate: false,
                        projectId,
                    },
                ],
                lastAutoSaveDate: new Date().toISOString(),
            },
        });

        const file = await exportProjectFile(projectId);
        const importResponse = await authenticated(request(app).post("/api/import")).send({
            ...file,
            project: { ...file.project, name: "Hex id project imported" },
        });
        expect(importResponse.statusCode, JSON.stringify(importResponse.body)).toBe(204);
        const [imported] = await db.select().from(projects).where(eq(projects.name, "Hex id project imported"));
        const reexported = await exportProjectFile(imported!.id);

        expect(file.components.map((exportedComponent) => exportedComponent.id)).toEqual([leftId, rightId]);
        expect(file.connections.map((connection) => connection.id)).toEqual([connectionId]);
        expect(reexported.components).toEqual(file.components);
        expect(reexported.connections).toEqual(file.connections);
    });

    it("exports and re-imports component and communication interface names longer than 255 characters", async () => {
        const longComponentName = "c".repeat(300);
        const longCommunicationInterfaceName = "i".repeat(300);
        const projectId = await createProject(await createCatalog(), "Long name project");
        await send("put", `/api/projects/${projectId}/system`, {
            data: {
                components: [
                    {
                        id: "long-named",
                        name: longComponentName,
                        type: "CLIENT",
                        x: 0,
                        y: 0,
                        gridX: 0,
                        gridY: 0,
                        width: 80,
                        height: 80,
                        selected: false,
                        projectId,
                        symbol: STANDARD_ICON_DATA_URLS.CLIENT,
                        communicationInterfaces: [
                            {
                                id: "long-port",
                                name: longCommunicationInterfaceName,
                                type: "COMMUNICATION_INTERFACES",
                                projectId,
                                componentId: "long-named",
                            },
                        ],
                    },
                ],
                pointsOfAttack: [],
                connectionPoints: [],
                connections: [],
                lastAutoSaveDate: new Date().toISOString(),
            },
        });

        const file = await exportProjectFile(projectId);
        const importResponse = await authenticated(request(app).post("/api/import")).send({
            ...file,
            project: { ...file.project, name: "Long name project imported" },
        });
        expect(importResponse.statusCode, JSON.stringify(importResponse.body)).toBe(204);
        const [imported] = await db.select().from(projects).where(eq(projects.name, "Long name project imported"));
        const reexported = await exportProjectFile(imported!.id);

        expect(file.components.map((component) => component.name)).toEqual([longComponentName]);
        expect(file.communicationInterfaces.map((communicationInterface) => communicationInterface.name)).toEqual([
            longCommunicationInterfaceName,
        ]);
        expect(reexported.components).toEqual(file.components);
        expect(reexported.communicationInterfaces).toEqual(file.communicationInterfaces);
    });

    it("names a connection without a stored name as the editor would, in English", async () => {
        const file = await exportTwoClientsConnectedBy([
            { id: "unnamed-connection", ...LEFT_TO_RIGHT, name: undefined },
        ]);

        expect(file.connections.map((connection) => connection.name)).toEqual([
            "Connection: left-client -> right-client",
        ]);
    });

    it("exports connections anchored at the center of a component", async () => {
        const file = await exportTwoClientsConnectedBy([
            {
                id: "center-connection",
                from: {
                    id: "left-client",
                    anchor: "center",
                    type: "CLIENT",
                    communicationInterfaceId: "left-client-port",
                },
                to: { id: "right-client", anchor: "center", type: "CLIENT" },
            },
        ]);

        expect(projectFileValidator.Check(file)).toBe(true);
        expect(file.connections).toEqual([
            {
                id: "center-connection",
                name: "left -> right",
                from: { component: "C-1", anchor: "center", communicationInterface: "left-client-port" },
                to: { component: "C-2", anchor: "center" },
                waypoints: [],
                pinned: false,
            },
        ]);
    });

    it("synthesizes component types that were deleted while components still use them", async () => {
        const projectId = await createProject(await createCatalog());
        const createType = (name: string) =>
            send("post", `/api/projects/${projectId}/componentTypes`, {
                name,
                pointsOfAttack: [POINTS_OF_ATTACK.USER_INTERFACE],
                symbol: null,
                standardIcon: "SERVER",
            });
        const firstDeletedType = await createType("First deleted");
        const keptType = await createType("Kept");
        const secondDeletedType = await createType("Second deleted");
        const component = (componentId: string, type: number, symbol: string) => ({
            id: componentId,
            name: componentId,
            type,
            x: 0,
            y: 0,
            gridX: 0,
            gridY: 0,
            width: 80,
            height: 80,
            selected: false,
            projectId,
            symbol,
        });
        const pointOfAttack = (pointOfAttackId: string, type: string, componentId: string) => ({
            id: pointOfAttackId,
            name: null,
            type,
            componentId,
            connectionId: null,
            projectId,
            connectionPointId: null,
            assets: [],
        });
        await send("put", `/api/projects/${projectId}/system`, {
            data: {
                components: [
                    component("first-orphan", firstDeletedType.id, CUSTOM_COMPONENT_SYMBOL),
                    component("kept", keptType.id, CUSTOM_TYPE_SYMBOL),
                    component("second-orphan", secondDeletedType.id, "/server.png"),
                ],
                pointsOfAttack: [
                    pointOfAttack("orphan-storage", POINTS_OF_ATTACK.DATA_STORAGE_INFRASTRUCTURE, "first-orphan"),
                    pointOfAttack("orphan-users", POINTS_OF_ATTACK.USER_BEHAVIOR, "first-orphan"),
                    pointOfAttack("orphan-port", POINTS_OF_ATTACK.COMMUNICATION_INTERFACES, "first-orphan"),
                ],
                connectionPoints: [],
                connections: [],
                lastAutoSaveDate: new Date().toISOString(),
            },
        });
        await send("delete", `/api/projects/${projectId}/componentTypes/${firstDeletedType.id}`);
        await send("delete", `/api/projects/${projectId}/componentTypes/${secondDeletedType.id}`);

        const file = await exportProjectFile(projectId);

        expect(projectFileValidator.Check(file)).toBe(true);
        expect(checkProjectFileIntegrity(file).issues).toEqual([]);
        expect(file.componentTypes).toEqual([
            {
                key: "TYPE-1",
                name: "Deleted component type",
                pointsOfAttack: ["DATA_STORAGE_INFRASTRUCTURE", "USER_BEHAVIOUR"],
                symbol: CUSTOM_COMPONENT_SYMBOL,
            },
            { key: "TYPE-2", name: "Kept", pointsOfAttack: ["USER_INTERFACE"], standardIcon: "SERVER" },
            {
                key: "TYPE-3",
                name: "Deleted component type",
                pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"],
                symbol: STANDARD_ICON_DATA_URLS.SERVER,
            },
        ]);
        expect(file.components.map(({ id, type, symbol }) => ({ id, type, symbol }))).toEqual([
            { id: "first-orphan", type: "TYPE-1", symbol: undefined },
            { id: "kept", type: "TYPE-2", symbol: CUSTOM_TYPE_SYMBOL },
            { id: "second-orphan", type: "TYPE-3", symbol: undefined },
        ]);
    });

    it(
        "synthesizes tens of thousands of deleted component types in time linear in the system size",
        { timeout: 10_000 },
        async () => {
            const count = 30_000;
            const file = await exportStoredSystem((projectId) => ({
                components: Array.from({ length: count }, (_, index) => ({
                    ...storedComponent(projectId, `orphan-${index}`, index + 1, []),
                    type: 100_000 + index,
                })),
                pointsOfAttack: Array.from({ length: count }, (_, index) => ({
                    id: `orphan-poa-${index}`,
                    name: null,
                    type: POINTS_OF_ATTACK.USER_INTERFACE,
                    componentId: `orphan-${index}`,
                    connectionId: null,
                    projectId,
                    connectionPointId: null,
                    assets: [],
                })),
            }));

            const deletedTypes = file.componentTypes.filter(
                (componentType) => componentType.name === "Deleted component type"
            );
            expect(deletedTypes).toHaveLength(count);
            expect(deletedTypes[0]?.pointsOfAttack).toContain("USER_INTERFACE");
        }
    );

    async function createProjectWithFractionalComponent(): Promise<number> {
        const projectId = await createProject(await createCatalog());
        await db
            .update(systems)
            .set({
                data: {
                    components: [
                        {
                            id: "fractional",
                            name: "Fractional",
                            type: "SERVER",
                            x: 1.5,
                            y: 0,
                            gridX: 0,
                            gridY: 0,
                            width: 80,
                            height: 80,
                            selected: false,
                            projectId,
                            symbol: "",
                            number: 1,
                        },
                    ],
                    pointsOfAttack: [],
                    connectionPoints: [],
                    connections: [],
                    lastAutoSaveDate: new Date().toISOString(),
                } as never,
            })
            .where(eq(systems.projectId, projectId));
        return projectId;
    }

    async function createProjectWithSelfConnection(): Promise<number> {
        const { projectId } = await seedProject();
        const [system] = await db.select().from(systems).where(eq(systems.projectId, projectId));
        const data = system!.data as unknown as {
            connections: { id: string; from: { id: string }; to: { id: string } }[];
        };
        const connection = data.connections.find((candidate) => candidate.id === CONNECTION_ID)!;
        connection.to.id = connection.from.id;
        await db
            .update(systems)
            .set({ data: data as never })
            .where(eq(systems.projectId, projectId));
        return projectId;
    }

    it("exports a component position that is not a whole number", async () => {
        const file = await exportProjectFile(await createProjectWithFractionalComponent());

        expect(file.components.map(({ x, y }) => ({ x, y }))).toEqual([{ x: 1.5, y: 0 }]);
    });

    async function exportStoredSystem(
        buildData: (projectId: number) => Record<string, unknown>
    ): Promise<ProjectFileV1> {
        const projectId = await createProject(await createCatalog());
        await db
            .update(systems)
            .set({
                data: {
                    pointsOfAttack: [],
                    connectionPoints: [],
                    connections: [],
                    lastAutoSaveDate: new Date().toISOString(),
                    ...buildData(projectId),
                } as never,
            })
            .where(eq(systems.projectId, projectId));
        return await exportProjectFile(projectId);
    }

    function storedComponent(
        projectId: number,
        componentId: string,
        number: number,
        communicationInterfaces: { id: string; name: string }[]
    ) {
        return {
            id: componentId,
            name: componentId,
            type: "SERVER",
            x: 0,
            y: 0,
            gridX: 0,
            gridY: 0,
            width: 80,
            height: 80,
            selected: false,
            projectId,
            symbol: "",
            number,
            communicationInterfaces: communicationInterfaces.map((communicationInterface) => ({
                ...communicationInterface,
                type: "COMMUNICATION_INTERFACES",
                projectId,
                componentId,
            })),
        };
    }

    it("names a communication interface by connection point, then point of attack, then component communication interface", async () => {
        const file = await exportStoredSystem((projectId) => ({
            components: [
                storedComponent(projectId, "only-component", 1, [{ id: "if-component", name: "from component" }]),
                storedComponent(projectId, "with-attack", 2, [
                    { id: "if-attack", name: "from component" },
                    { id: "if-all", name: "from component" },
                ]),
            ],
            pointsOfAttack: [
                { id: "if-attack", type: "COMMUNICATION_INTERFACES", name: "from attack", componentId: "with-attack" },
                { id: "if-all", type: "COMMUNICATION_INTERFACES", name: "from attack", componentId: "with-attack" },
            ],
            connectionPoints: [{ id: "if-all", name: "from connection point" }],
        }));

        expect(file.communicationInterfaces.map(({ id, name }) => ({ id, name }))).toEqual([
            { id: "if-component", name: "from component" },
            { id: "if-attack", name: "from attack" },
            { id: "if-all", name: "from connection point" },
        ]);
    });

    it("lets empty names fall through to the next source", async () => {
        const file = await exportStoredSystem((projectId) => ({
            components: [
                storedComponent(projectId, "owner", 1, [
                    { id: "if-attack", name: "from component" },
                    { id: "if-component", name: "from component" },
                ]),
            ],
            pointsOfAttack: [
                { id: "if-attack", type: "COMMUNICATION_INTERFACES", name: "from attack", componentId: "owner" },
                { id: "if-component", type: "COMMUNICATION_INTERFACES", name: "", componentId: "owner" },
            ],
            connectionPoints: [
                { id: "if-attack", name: "" },
                { id: "if-component", name: "" },
            ],
        }));

        expect(file.communicationInterfaces.map(({ id, name }) => ({ id, name }))).toEqual([
            { id: "if-attack", name: "from attack" },
            { id: "if-component", name: "from component" },
        ]);
    });

    it("exports communication interfaces in component reference order, then stored position", async () => {
        const file = await exportStoredSystem((projectId) => ({
            components: [
                storedComponent(projectId, "second", 2, [
                    { id: "second-a", name: "2a" },
                    { id: "second-b", name: "2b" },
                ]),
                storedComponent(projectId, "first", 1, [{ id: "first-a", name: "1a" }]),
            ],
        }));

        expect(file.communicationInterfaces.map(({ id, component }) => ({ id, component }))).toEqual([
            { id: "first-a", component: "C-1" },
            { id: "second-a", component: "C-2" },
            { id: "second-b", component: "C-2" },
        ]);
    });

    it("fails with a project export error when the stored project cannot form a valid file", async () => {
        const projectId = await createProjectWithSelfConnection();

        const response = await exportRequest(projectId);

        expect(response.statusCode).toBe(422);
        expect(response.body.code).toBe("EPROJECTEXPORT");
        expect(response.body.logId).toEqual(expect.any(String));
        expect(response.headers["content-disposition"]).toBeUndefined();
    });

    it("fails with a project export error when a component has two points of attack of the same type", async () => {
        const projectId = await createProject(await createCatalog());
        const pointOfAttack = (pointOfAttackId: string) => ({
            id: pointOfAttackId,
            name: null,
            type: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
            componentId: "doubled",
            connectionId: null,
            projectId,
            connectionPointId: null,
            assets: [],
        });
        await db
            .update(systems)
            .set({
                data: {
                    components: [storedComponent(projectId, "doubled", 1, [])],
                    pointsOfAttack: [pointOfAttack("doubled-poa-1"), pointOfAttack("doubled-poa-2")],
                    connectionPoints: [],
                    connections: [],
                    lastAutoSaveDate: new Date().toISOString(),
                } as never,
            })
            .where(eq(systems.projectId, projectId));

        const response = await exportRequest(projectId);

        expect(response.statusCode).toBe(422);
        expect(response.body.code).toBe("EPROJECTEXPORT");
    });

    it("exports a project whose catalog was changed, with generic threats from both catalogs", async () => {
        const oldCatalogId = await createCatalog();
        const createCatalogThreat = (catalogId: number, name: string) =>
            send("post", `/api/catalogs/${catalogId}/threats`, {
                ...CATALOG_THREAT_BODY,
                name,
                pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
            });
        const createCatalogMeasure = (catalogId: number, name: string) =>
            send("post", `/api/catalogs/${catalogId}/measures`, {
                name,
                description: "catalog measure description",
                attacker: ATTACKERS.ADMINISTRATORS,
                pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
                probability: 2,
                confidentiality: false,
                integrity: true,
                availability: false,
            });
        await createCatalogThreat(oldCatalogId, "Old threat");
        const oldCatalogMeasure = await createCatalogMeasure(oldCatalogId, "Old measure");
        const projectId = await createProject(oldCatalogId, "Changed catalog project");
        const processingPointOfAttack = (componentId: string) => ({
            id: `${componentId}-processing`,
            name: null,
            type: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
            componentId,
            connectionId: null,
            projectId,
            connectionPointId: null,
            assets: [],
        });
        const saveSystem = (componentIds: string[]) =>
            send("put", `/api/projects/${projectId}/system`, {
                data: {
                    components: componentIds.map((componentId, index) =>
                        storedComponent(projectId, componentId, index + 1, [])
                    ),
                    pointsOfAttack: componentIds.map(processingPointOfAttack),
                    connectionPoints: [],
                    connections: [],
                    lastAutoSaveDate: new Date().toISOString(),
                },
                image: null,
            });
        await saveSystem(["server"]);
        await send("post", `/api/projects/${projectId}/system/measures`, {
            name: "Measure",
            description: "measure description",
            scheduledAt: "2026-03-15",
            catalogMeasureId: oldCatalogMeasure.id,
        });
        const newCatalogId = await createCatalog();
        await createCatalogThreat(newCatalogId, "New threat one");
        await createCatalogThreat(newCatalogId, "New threat two");
        await createCatalogMeasure(newCatalogId, "New measure");
        await send("put", `/api/projects/${projectId}`, {
            name: "Changed catalog project",
            description: "project description",
            confidentialityLevel: CONFIDENTIALITY_LEVELS.CONFIDENTIAL,
            lineOfToleranceGreen: 4,
            lineOfToleranceRed: 20,
            catalogId: newCatalogId,
        });
        // A component added after the switch gets generic threats from the new catalog, next to the old one's.
        await saveSystem(["server", "database"]);

        const file = await exportProjectFile(projectId);

        // The catalog's own threats come back in no guaranteed order, so the two new ones are compared as a set.
        const catalogThreatNames = file.catalog.threats.map(({ name }) => name);
        expect(catalogThreatNames.slice(0, 2).toSorted()).toEqual(["New threat one", "New threat two"]);
        expect(catalogThreatNames[2]).toBe("Old threat");
        expect(file.catalog.threats.map(({ key }) => key)).toEqual(["CAT-T-1", "CAT-T-2", "CAT-T-3"]);
        const nameOfCatalogThreat = new Map(file.catalog.threats.map(({ key, name }) => [key, name]));
        const genericThreatNames = file.genericThreats.map((genericThreat) =>
            nameOfCatalogThreat.get(genericThreat.catalogThreat!)
        );
        expect(genericThreatNames[0]).toBe("Old threat");
        expect(genericThreatNames.slice(1).toSorted()).toEqual(["New threat one", "New threat two"]);
        expect(file.catalog.measures.map(({ key, name }) => ({ key, name }))).toEqual([
            { key: "CAT-M-1", name: "New measure" },
            { key: "CAT-M-2", name: "Old measure" },
        ]);
        expect(file.measures.map((measure) => measure.catalogMeasure)).toEqual(["CAT-M-2"]);
    });

    it("leaves out catalog measures of catalogs the exporting user cannot access", async () => {
        const projectId = await createProject(await createCatalog());
        const [foreignCatalog] = await db
            .insert(catalogs)
            .values({ name: "Foreign catalog", language: LANGUAGES.DE })
            .returning();
        const [foreignCatalogMeasure] = await db
            .insert(catalogMeasures)
            .values({
                catalogId: foreignCatalog!.id,
                name: "Foreign secret measure",
                description: "foreign catalog measure description",
                attacker: ATTACKERS.ADMINISTRATORS,
                pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
                probability: 2,
                confidentiality: false,
                integrity: true,
                availability: false,
            })
            .returning();
        await db.insert(measures).values({
            projectId,
            number: 1,
            name: "Linked measure",
            description: "measure description",
            scheduledAt: "2026-03-15",
            catalogMeasureId: foreignCatalogMeasure!.id,
        });

        const file = await exportProjectFile(projectId);

        expect(file.catalog.measures.map((catalogMeasure) => catalogMeasure.name)).not.toContain(
            "Foreign secret measure"
        );
        expect(file.measures.map(({ name, catalogMeasure }) => ({ name, catalogMeasure }))).toEqual([
            { name: "Linked measure", catalogMeasure: null },
        ]);
    });

    it("drops duplicate and communication interface types from a component type", async () => {
        const projectId = await createProject(await createCatalog());
        // The API accepted such lists before it refused them, so the rows are written directly.
        await db.insert(componentTypes).values([
            {
                projectId,
                name: "Doubled",
                pointsOfAttack: [
                    POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                    POINTS_OF_ATTACK.USER_INTERFACE,
                    POINTS_OF_ATTACK.USER_INTERFACE,
                    POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
                ],
                symbol: null,
                standardIcon: STANDARD_ICONS.SERVER,
            },
            {
                projectId,
                name: "Only communication interfaces",
                pointsOfAttack: [POINTS_OF_ATTACK.COMMUNICATION_INTERFACES],
                symbol: null,
                standardIcon: STANDARD_ICONS.SERVER,
            },
        ]);

        const file = await exportProjectFile(projectId);

        expect(parseProjectFile(file).ok).toBe(true);
        expect(file.componentTypes.map(({ name, pointsOfAttack }) => ({ name, pointsOfAttack }))).toEqual([
            { name: "Doubled", pointsOfAttack: ["USER_INTERFACE", "PROCESSING_INFRASTRUCTURE"] },
            { name: "Only communication interfaces", pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"] },
        ]);
    });

    it.each([
        { case: "a connection without endpoints", data: { connections: [{ id: "k1" }] }, detail: 'connection "k1"' },
        {
            case: "a connection whose endpoint is null",
            data: { connections: [{ id: "k1", from: null, to: { id: "c" } }] },
            detail: 'connection "k1"',
        },
        { case: "a null component", data: { components: [null] }, detail: "entry 0 of its components" },
        {
            case: "communication interfaces that are no list",
            data: { components: [{ id: "c", type: "SERVER", communicationInterfaces: {} }] },
            detail: 'component "c"',
        },
        {
            case: "a point of attack without a type",
            data: { pointsOfAttack: [{ id: "p", componentId: "c" }] },
            detail: 'point of attack "p"',
        },
        { case: "points of attack that are no list", data: { pointsOfAttack: {} }, detail: "pointsOfAttack" },
        { case: "a null annotation", data: { annotations: [null] }, detail: "annotations" },
    ])("exports a malformed stored system as 422: $case", async ({ data, detail }) => {
        const projectId = await createProject(await createCatalog());
        await db
            .update(systems)
            .set({
                data: {
                    components: [],
                    pointsOfAttack: [],
                    connectionPoints: [],
                    connections: [],
                    lastAutoSaveDate: new Date().toISOString(),
                    ...data,
                } as never,
            })
            .where(eq(systems.projectId, projectId));

        const loggerError = vi.spyOn(Logger, "error");
        try {
            const response = await exportRequest(projectId);

            expect(response.statusCode).toBe(422);
            expect(response.body.code).toBe("EPROJECTEXPORT");
            expect(loggerError).toHaveBeenCalledWith(expect.stringContaining(detail));
        } finally {
            loggerError.mockRestore();
        }
    });

    it("keeps a point of attack on a connection with its generic threat", async () => {
        const { projectId, processingGenericThreatId } = await seedProject();
        const [processingGenericThreat] = await db
            .select()
            .from(genericThreats)
            .where(eq(genericThreats.id, processingGenericThreatId));
        const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...copy } = processingGenericThreat!;
        const foreignCatalogThreat = await send("post", `/api/catalogs/${await createCatalog()}/threats`, {
            ...CATALOG_THREAT_BODY,
            name: "Foreign threat",
            pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
        });
        await db.insert(genericThreats).values({
            ...copy,
            catalogThreatId: foreignCatalogThreat.id,
            pointOfAttackId: LEGACY_CONNECTION_POINT_OF_ATTACK_ID,
            pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
            number: copy.number + 100,
        });

        const file = await exportProjectFile(projectId);

        expect(file.pointsOfAttackOnConnections?.map((pointOfAttack) => pointOfAttack.id)).toEqual([
            LEGACY_CONNECTION_POINT_OF_ATTACK_ID,
        ]);
        const genericThreat = file.genericThreats.find((candidate) => candidate.key === `T-${copy.number + 100}`);
        expect(genericThreat?.pointOfAttack).toBe(LEGACY_CONNECTION_POINT_OF_ATTACK_ID);
        expect(file.catalog.threats.map((catalogThreat) => catalogThreat.name)).toContain("Foreign threat");
    });

    async function addThreatOnConnectionPointOfAttack(
        projectId: number,
        processingGenericThreatId: number,
        remainingThreatId: number
    ) {
        const [processingGenericThreat] = await db
            .select()
            .from(genericThreats)
            .where(eq(genericThreats.id, processingGenericThreatId));
        const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...copy } = processingGenericThreat!;
        const [connectionGenericThreat] = await db
            .insert(genericThreats)
            .values({
                ...copy,
                pointOfAttackId: LEGACY_CONNECTION_POINT_OF_ATTACK_ID,
                pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
                number: copy.number + 100,
            })
            .returning();
        const [processingThreat] = await db.select().from(threats).where(eq(threats.id, remainingThreatId));
        const {
            id: _threatId,
            createdAt: _threatCreatedAt,
            updatedAt: _threatUpdatedAt,
            ...threatCopy
        } = processingThreat!;
        await db.insert(threats).values({
            ...threatCopy,
            projectId,
            genericThreatId: connectionGenericThreat!.id,
            pointOfAttackId: LEGACY_CONNECTION_POINT_OF_ATTACK_ID,
            pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE,
            number: 1,
        });
        return copy.number + 100;
    }

    it("exports the threats on a point of attack on a connection", async () => {
        const { projectId, processingGenericThreatId, remainingThreatId } = await seedProject();
        const genericThreatNumber = await addThreatOnConnectionPointOfAttack(
            projectId,
            processingGenericThreatId,
            remainingThreatId
        );

        const file = await exportProjectFile(projectId);

        expect(file.pointsOfAttackOnConnections?.map((pointOfAttack) => pointOfAttack.id)).toEqual([
            LEGACY_CONNECTION_POINT_OF_ATTACK_ID,
        ]);
        expect(file.threats.map((threat) => threat.key)).toContain(`T-${genericThreatNumber}.1`);
    });

    it("fails rather than drop a point of attack with threats on a connection that no longer exists", async () => {
        const { projectId, processingGenericThreatId, remainingThreatId } = await seedProject();
        await addThreatOnConnectionPointOfAttack(projectId, processingGenericThreatId, remainingThreatId);
        const [system] = await db.select().from(systems).where(eq(systems.projectId, projectId));
        const data = system!.data as unknown as { pointsOfAttack: { id: string; connectionId: string | null }[] };
        data.pointsOfAttack.find(
            (pointOfAttack) => pointOfAttack.id === LEGACY_CONNECTION_POINT_OF_ATTACK_ID
        )!.connectionId = "deleted-connection";
        await db
            .update(systems)
            .set({ data: data as never })
            .where(eq(systems.projectId, projectId));

        const loggerError = vi.spyOn(Logger, "error");
        try {
            const response = await exportRequest(projectId);

            expect(response.statusCode).toBe(422);
            expect(response.body.code).toBe("EPROJECTEXPORT");
            expect(loggerError).toHaveBeenCalledWith(
                expect.stringContaining(
                    `"${LEGACY_CONNECTION_POINT_OF_ATTACK_ID}": it belongs to connection "deleted-connection" and has threats`
                )
            );
        } finally {
            loggerError.mockRestore();
        }
    });

    it("fails with a project export error on a connection that ends at a missing component", async () => {
        const { projectId } = await seedProject();
        const [system] = await db.select().from(systems).where(eq(systems.projectId, projectId));
        const data = system!.data as unknown as {
            connections: { id: string; to: { id: string } }[];
        };
        const connection = data.connections.find((candidate) => candidate.id === CONNECTION_ID)!;
        connection.to.id = "missing-component";
        await db
            .update(systems)
            .set({ data: data as never })
            .where(eq(systems.projectId, projectId));

        const loggerError = vi.spyOn(Logger, "error");
        try {
            const response = await exportRequest(projectId);

            expect(response.statusCode).toBe(422);
            expect(response.body.code).toBe("EPROJECTEXPORT");
            expect(response.body.logId).toEqual(expect.any(String));
            expect(loggerError).toHaveBeenCalledWith(expect.stringContaining('"missing-component"'));
        } finally {
            loggerError.mockRestore();
        }
    });

    it("answers a failed export with a generated log id when the logger hands out none", async () => {
        const projectId = await createProjectWithSelfConnection();
        const loggerError = vi.spyOn(Logger, "error").mockReturnValue(null);
        try {
            const response = await exportRequest(projectId);

            expect(response.statusCode).toBe(422);
            expect(loggerError).toHaveBeenCalled();
            expect(response.body.logId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
        } finally {
            loggerError.mockRestore();
        }
    });

    async function seedProjectWithoutInterfaceEntry() {
        const seeded = await seedProject();
        const [system] = await db.select().from(systems).where(eq(systems.projectId, seeded.projectId));
        const data = system!.data as unknown as { components: Record<string, unknown>[] };
        await db
            .update(systems)
            .set({
                data: {
                    ...data,
                    components: data.components.map(
                        ({ communicationInterfaces: _communicationInterfaces, ...component }) => component
                    ),
                } as never,
            })
            .where(eq(systems.projectId, seeded.projectId));
        return seeded;
    }

    it("fails with 422 when an interface point of attack without an interface entry has threats", async () => {
        const { projectId } = await seedProjectWithoutInterfaceEntry();

        const loggerError = vi.spyOn(Logger, "error");
        try {
            const response = await exportRequest(projectId);

            expect(response.statusCode).toBe(422);
            expect(response.body.code).toBe("EPROJECTEXPORT");
            expect(loggerError).toHaveBeenCalledWith(
                expect.stringContaining(
                    `Cannot export point of attack "${COMMUNICATION_INTERFACE_ID}": its communication interface no longer exists and it has threats`
                )
            );
        } finally {
            loggerError.mockRestore();
        }
    });

    it("leaves out such a point of attack when no threat uses it", async () => {
        const { projectId } = await seedProjectWithoutInterfaceEntry();
        await db
            .delete(threats)
            .where(and(eq(threats.projectId, projectId), eq(threats.pointOfAttackId, COMMUNICATION_INTERFACE_ID)));

        const response = await exportRequest(projectId);

        expect(response.statusCode).toBe(200);
        const file = await exportProjectFile(projectId);
        expect(file.communicationInterfaces).toEqual([]);
        expect(file.genericThreats.map((genericThreat) => genericThreat.pointOfAttack)).toEqual([
            PROCESSING_POINT_OF_ATTACK_ID,
        ]);
        expect(file.threats.map((threat) => threat.name)).toEqual(["Second threat"]);
        expect(file.measureImpacts.map((impact) => impact.description)).toEqual(["impact description"]);
        expect(file.connections[0]!.to).toEqual({ component: "C-2", anchor: "left" });
    });

    it("fails with a project export error on a measure impact whose threat is not part of the project", async () => {
        const { projectId, remainingThreatId } = await seedProject();
        const { remainingThreatId: otherProjectThreatId } = await seedProject();
        const [measureImpact] = await db
            .select()
            .from(measureImpacts)
            .where(eq(measureImpacts.threatId, remainingThreatId));
        const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...copy } = measureImpact!;
        await db.insert(measureImpacts).values({ ...copy, threatId: otherProjectThreatId });

        const loggerError = vi.spyOn(Logger, "error");
        try {
            const response = await exportRequest(projectId);

            expect(response.statusCode).toBe(422);
            expect(response.body.code).toBe("EPROJECTEXPORT");
            expect(loggerError).toHaveBeenCalledWith(
                expect.stringContaining(`Cannot export the threat of a measure impact "${otherProjectThreatId}"`)
            );
        } finally {
            loggerError.mockRestore();
        }
    });

    it("exports a stored annotation without editor state and empty fill or rotation", async () => {
        const file = await exportStoredSystem((projectId) => ({
            components: [],
            annotations: [
                {
                    id: ANNOTATION_ID,
                    projectId,
                    type: "rect",
                    x: 10,
                    y: 20,
                    width: 30,
                    height: 40,
                    stroke: "#000000",
                    strokeWidth: 2,
                    fill: null,
                    rotation: null,
                    selected: true,
                },
            ],
        }));

        expect(file.annotations).toEqual([
            {
                id: ANNOTATION_ID,
                type: "rect",
                x: 10,
                y: 20,
                width: 30,
                height: 40,
                stroke: "#000000",
                strokeWidth: 2,
            },
        ]);
    });

    it("fails with a project export error on a stored annotation of unknown type", async () => {
        const projectId = await createProject(await createCatalog());
        await db
            .update(systems)
            .set({
                data: {
                    components: [],
                    pointsOfAttack: [],
                    connectionPoints: [],
                    connections: [],
                    annotations: [{ id: ANNOTATION_ID, type: "hexagon", x: 0, y: 0 }],
                    lastAutoSaveDate: new Date().toISOString(),
                } as never,
            })
            .where(eq(systems.projectId, projectId));

        const response = await exportRequest(projectId);

        expect(response.statusCode).toBe(422);
        expect(response.body.code).toBe("EPROJECTEXPORT");
    });

    it("writes no symbol for a component or component type whose symbol is no standard icon path", async () => {
        const projectId = await createProject(await createCatalog());
        const [componentType] = await db
            .insert(componentTypes)
            .values({
                name: "Own icon",
                pointsOfAttack: [POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE],
                symbol: "/images/custom/type-icon.svg",
                projectId,
            })
            .returning();
        const component = (componentId: string, number: number, type: string | number, symbol: string) => ({
            id: componentId,
            name: componentId,
            type,
            x: 0,
            y: 0,
            gridX: 0,
            gridY: 0,
            width: 80,
            height: 80,
            selected: false,
            projectId,
            symbol,
            number,
        });
        await db
            .update(systems)
            .set({
                data: {
                    components: [
                        component("own-symbol", 1, "SERVER", "/images/custom/my-own.svg"),
                        component("standard-path", 2, "SERVER", "/database.png"),
                        component("own-type", 3, componentType!.id, "/images/custom/type-icon.svg"),
                    ],
                    pointsOfAttack: [],
                    connectionPoints: [],
                    connections: [],
                    lastAutoSaveDate: new Date().toISOString(),
                } as never,
            })
            .where(eq(systems.projectId, projectId));

        const file = await exportProjectFile(projectId);

        expect(file.componentTypes).toEqual([
            { key: "TYPE-1", name: "Own icon", pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"] },
        ]);
        expect(file.components.map(({ id, symbol }) => ({ id, symbol }))).toEqual([
            { id: "own-symbol", symbol: undefined },
            { id: "standard-path", symbol: STANDARD_ICON_DATA_URLS.DATABASE },
            { id: "own-type", symbol: undefined },
        ]);
    });

    it("forbids the export to a project member who is not the owner", async () => {
        const projectId = await createProject(await createCatalog());
        await db
            .update(usersProjects)
            .set({ role: USER_ROLES.EDITOR })
            .where(and(eq(usersProjects.userId, userId), eq(usersProjects.projectId, projectId)));

        const response = await exportRequest(projectId);

        expect(response.statusCode).toBe(403);
    });
});
