/**
 * Import of a Project File (format version 1, or a legacy export the format upgrades): validation failures answer
 * with a reason, a log id and the first issues, a valid file becomes a new project that keeps its References.
 */
import { readFileSync } from "node:fs";
import request from "supertest";
import { and, asc, eq, inArray } from "drizzle-orm";
import { PgDatabase } from "drizzle-orm/pg-core";
import { parseProjectFile, STANDARD_ICON_DATA_URLS, type ProjectFileV1 } from "@repo/project-format";
import { app } from "#server.js";
import { db } from "#db/index.js";
import {
    assets,
    catalogMeasures,
    catalogs,
    catalogThreats,
    componentTypes,
    genericThreats,
    measureImpacts,
    measures,
    projects,
    systems,
    threats,
    users,
    usersCatalogs,
    usersProjects,
} from "#db/schema.js";
import { requestBodyLimits } from "#config/config.js";
import { Logger } from "#logging/index.js";
import { importedCatalogName } from "#services/project-file/resolve-catalog.service.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { LANGUAGES } from "#types/languages.type.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";

// The real parser, wrapped so that one test can make it fail as a defect in an upgrade step would.
vi.mock("@repo/project-format", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@repo/project-format")>();
    return { ...actual, parseProjectFile: vi.fn(actual.parseProjectFile) };
});

const FIXTURES = new URL("../../../packages/project-format/tests/fixtures/v1/", import.meta.url);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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

let catalogSuffix = 0;

/** A suffix that keeps the names of catalogs created by one test run apart. */
function nextCatalogSuffix(): number {
    return ++catalogSuffix;
}

function loadFixture(name: string): ProjectFileV1 {
    return JSON.parse(readFileSync(new URL(name, FIXTURES), "utf-8")) as ProjectFileV1;
}

/** Imports reuse any catalog of the user with the same contents, so a test needs a catalog of contents of its own. */
function withOwnCatalogContents(file: ProjectFileV1): ProjectFileV1 {
    const [firstThreat] = file.catalog.threats;
    if (firstThreat !== undefined) {
        firstThreat.description = `${firstThreat.description} ${Math.random()}`;
    }
    return file;
}

/** The full fixture with a project and catalog name of its own, so tests never share a project or a catalog. */
function fullFile(label: string): ProjectFileV1 {
    const file = loadFixture("project-full.json");
    file.project.name = `Import ${label}`;
    file.catalog.name = `Catalog ${label}`;
    return withOwnCatalogContents(file);
}

function minimalFile(label: string): ProjectFileV1 {
    const file = loadFixture("project-minimal.json");
    file.project.name = `Import ${label}`;
    file.catalog.name = `Catalog ${label}`;
    return withOwnCatalogContents(file);
}

/** Renames keys everywhere in the file, in the given order; a generic threat key also renames its threats' keys. */
function renameKeys(file: ProjectFileV1, renames: [from: string, to: string][]): ProjectFileV1 {
    let text = JSON.stringify(file);
    for (const [from, to] of renames) {
        text = text.replaceAll(`"${from}"`, `"${to}"`).replaceAll(`"${from}.`, `"${to}.`);
    }
    return JSON.parse(text) as ProjectFileV1;
}

function importFile(body: unknown) {
    return authenticated(request(app).post("/api/import")).send(body as object);
}

async function importSuccessfully(file: ProjectFileV1): Promise<number> {
    const response = await importFile(file);
    expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
    const importedProjects = await projectsNamed(file.project.name);
    return importedProjects[importedProjects.length - 1]!.id;
}

async function projectsNamed(name: string) {
    return await db.select().from(projects).where(eq(projects.name, name)).orderBy(asc(projects.id));
}

async function catalogsNamed(name: string) {
    return await db.select().from(catalogs).where(eq(catalogs.name, name));
}

async function send(method: "post" | "put" | "delete", url: string, body: object = {}) {
    const response = await authenticated(request(app)[method](url)).send(body);
    expect(response.statusCode, `${method.toUpperCase()} ${url}: ${JSON.stringify(response.body)}`).toBeLessThan(300);
    return response.body;
}

async function genericThreatsOf(projectId: number) {
    return await db
        .select()
        .from(genericThreats)
        .where(eq(genericThreats.projectId, projectId))
        .orderBy(asc(genericThreats.number));
}

async function threatsOf(projectId: number) {
    return await db.select().from(threats).where(eq(threats.projectId, projectId)).orderBy(asc(threats.id));
}

async function measuresOf(projectId: number) {
    return await db.select().from(measures).where(eq(measures.projectId, projectId)).orderBy(asc(measures.number));
}

async function measureImpactsOf(projectId: number) {
    const measureIds = (await measuresOf(projectId)).map((measure) => measure.id);
    return await db
        .select()
        .from(measureImpacts)
        .where(inArray(measureImpacts.measureId, measureIds))
        .orderBy(asc(measureImpacts.id));
}

async function storedSystem(projectId: number) {
    const [system] = await db.select().from(systems).where(eq(systems.projectId, projectId));
    return system!;
}

async function storedProject(projectId: number) {
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    return project!;
}

const NEW_ASSET = {
    name: "Asset after import",
    description: "",
    confidentiality: 1,
    integrity: 1,
    availability: 1,
    confidentialityJustification: "",
    integrityJustification: "",
    availabilityJustification: "",
};

const NEW_THREAT = {
    name: "Threat after import",
    description: "",
    probability: 1,
    confidentiality: true,
    integrity: false,
    availability: false,
    status: THREAT_STATUSES.NEW,
};

describe("import of a valid project file", () => {
    it("creates the project with its settings and makes the importing user its owner", async () => {
        const file = fullFile("settings");
        file.project.lineOfToleranceGreen = 4;
        file.project.lineOfToleranceRed = 20;

        const projectId = await importSuccessfully(file);

        expect(await storedProject(projectId)).toMatchObject({
            name: "Import settings",
            description: "Exercises every entity of the format.",
            confidentialityLevel: "CONFIDENTIAL",
            lineOfToleranceGreen: 4,
            lineOfToleranceRed: 20,
        });
        const memberships = await db.select().from(usersProjects).where(eq(usersProjects.projectId, projectId));
        expect(memberships).toEqual([expect.objectContaining({ userId, role: USER_ROLES.OWNER })]);
    });

    it("keeps the References of the file", async () => {
        const file = renameKeys(fullFile("references"), [
            ["A-2", "A-7"],
            ["T-1", "T-4"],
            ["M-2", "M-5"],
            ["M-1", "M-2"],
            ["C-3", "C-9"],
        ]);

        const projectId = await importSuccessfully(file);

        const assetNumbers = (await db.select().from(assets).where(eq(assets.projectId, projectId)))
            .map((asset) => asset.number)
            .sort((first, second) => first - second);
        expect(assetNumbers).toEqual([1, 7]);
        const storedGenericThreats = await genericThreatsOf(projectId);
        expect(storedGenericThreats.map((genericThreat) => genericThreat.number)).toEqual([2, 3, 4]);
        const genericThreatFour = storedGenericThreats.find((genericThreat) => genericThreat.number === 4)!;
        const threatNumbersOfFour = (await threatsOf(projectId))
            .filter((threat) => threat.genericThreatId === genericThreatFour.id)
            .map((threat) => threat.number);
        expect(threatNumbersOfFour).toEqual([1, 2]);
        expect((await measuresOf(projectId)).map((measure) => measure.number)).toEqual([2, 5]);
        const system = await storedSystem(projectId);
        expect(system.data!.components.map((component) => component.number)).toEqual([1, 2, 9]);
    });

    it("continues every reference counter after the highest imported number", async () => {
        const file = renameKeys(fullFile("counters"), [
            ["A-2", "A-7"],
            ["T-1", "T-4"],
            ["M-2", "M-5"],
            ["M-1", "M-2"],
            ["C-3", "C-9"],
        ]);

        const projectId = await importSuccessfully(file);

        expect(await storedProject(projectId)).toMatchObject({
            nextAssetNumber: 8,
            nextGenericThreatNumber: 5,
            nextMeasureNumber: 6,
            nextComponentNumber: 10,
        });
        const genericThreatFour = (await genericThreatsOf(projectId)).find(
            (genericThreat) => genericThreat.number === 4
        )!;
        expect(genericThreatFour.nextThreatNumber).toBe(3);

        const newAsset = await send("post", `/api/projects/${projectId}/assets`, NEW_ASSET);
        const newMeasure = await send("post", `/api/projects/${projectId}/system/measures`, {
            name: "Measure after import",
            description: "",
            scheduledAt: "2027-02-01",
            catalogMeasureId: null,
        });
        const [assetRow] = await db.select().from(assets).where(eq(assets.id, newAsset.id));
        const [measureRow] = await db.select().from(measures).where(eq(measures.id, newMeasure.id));
        expect(assetRow!.number).toBe(8);
        expect(measureRow!.number).toBe(6);
    });

    it("answers a conflict for a new asset when the file's highest asset Reference exhausted the counter", async () => {
        const file = renameKeys(fullFile("exhausted"), [["A-2", "A-2147483646"]]);

        const projectId = await importSuccessfully(file);

        const response = await authenticated(request(app).post(`/api/projects/${projectId}/assets`)).send(NEW_ASSET);
        expect(response.statusCode).toBe(409);
        expect(response.body.message).toBe("This project has no asset references left");
    });

    it("allows exactly one new asset when the file's highest asset Reference leaves one number", async () => {
        const file = renameKeys(fullFile("one-left"), [["A-2", "A-2147483645"]]);

        const projectId = await importSuccessfully(file);

        const created = await send("post", `/api/projects/${projectId}/assets`, NEW_ASSET);
        const [createdRow] = await db.select().from(assets).where(eq(assets.id, created.id));
        expect(createdRow!.number).toBe(2_147_483_646);
        const secondResponse = await authenticated(request(app).post(`/api/projects/${projectId}/assets`)).send(
            NEW_ASSET
        );
        expect(secondResponse.statusCode).toBe(409);
    });

    it("hands out the next numbers after References deleted before the export", async () => {
        const file = renameKeys(fullFile("gaps"), [
            ["A-2", "A-3"],
            ["T-1.2", "T-1.3"],
        ]);

        const projectId = await importSuccessfully(file);

        const genericThreatOne = (await genericThreatsOf(projectId)).find(
            (genericThreat) => genericThreat.number === 1
        )!;
        const newAsset = await send("post", `/api/projects/${projectId}/assets`, NEW_ASSET);
        const newThreat = await send(
            "post",
            `/api/projects/${projectId}/system/threats/${genericThreatOne.id}`,
            NEW_THREAT
        );
        const [assetRow] = await db.select().from(assets).where(eq(assets.id, newAsset.id));
        const [threatRow] = await db.select().from(threats).where(eq(threats.id, newThreat.id));
        expect(assetRow!.number).toBe(4);
        expect(threatRow!.number).toBe(4);
        const remainingNumbers = (await threatsOf(projectId))
            .filter((threat) => threat.genericThreatId === genericThreatOne.id)
            .map((threat) => threat.number)
            .sort((first, second) => first - second);
        expect(remainingNumbers).toEqual([1, 3, 4]);
    });

    it("stores generic threats, threats, measures and measure impacts with their links", async () => {
        const projectId = await importSuccessfully(fullFile("content"));
        const project = await storedProject(projectId);
        const catalogThreatRows = await db
            .select()
            .from(catalogThreats)
            .where(eq(catalogThreats.catalogId, project.catalogId));
        const catalogThreatIdNamed = (name: string) => catalogThreatRows.find((row) => row.name === name)!.id;
        const [catalogMeasure] = await db
            .select()
            .from(catalogMeasures)
            .where(eq(catalogMeasures.catalogId, project.catalogId));

        const storedGenericThreats = await genericThreatsOf(projectId);
        expect(storedGenericThreats).toEqual([
            expect.objectContaining({
                number: 1,
                pointOfAttackId: "poa-processing-1",
                pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                attacker: "UNAUTHORISED_PARTIES",
                name: "Credential stuffing",
                description: "Attackers replay leaked credentials.",
                catalogThreatId: catalogThreatIdNamed("Credential stuffing"),
            }),
            expect.objectContaining({
                number: 2,
                pointOfAttackId: "iface-rest-1",
                pointOfAttack: "COMMUNICATION_INTERFACES",
                attacker: "APPLICATION_USERS",
                catalogThreatId: catalogThreatIdNamed("SQL injection"),
            }),
            expect.objectContaining({
                number: 3,
                pointOfAttackId: "poa-network-3",
                pointOfAttack: "COMMUNICATION_INFRASTRUCTURE",
            }),
        ]);

        const storedThreats = await threatsOf(projectId);
        expect(storedThreats).toHaveLength(4);
        const genericThreatOneId = storedGenericThreats[0]!.id;
        expect(storedThreats.filter((threat) => threat.genericThreatId === genericThreatOneId)).toEqual([
            expect.objectContaining({ number: 1, status: "new", probability: 3 }),
            expect.objectContaining({
                number: 2,
                name: "Credential stuffing",
                status: "in progress",
                probability: 2,
                confidentiality: true,
                integrity: false,
                availability: false,
                pointOfAttackId: "poa-processing-1",
                pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                attacker: "UNAUTHORISED_PARTIES",
            }),
        ]);
        expect(storedThreats.find((threat) => threat.genericThreatId === storedGenericThreats[1]!.id)).toMatchObject({
            status: "out of scope",
            pointOfAttackId: "iface-rest-1",
            pointOfAttack: "COMMUNICATION_INTERFACES",
            attacker: "APPLICATION_USERS",
        });

        const storedMeasures = await measuresOf(projectId);
        expect(storedMeasures).toEqual([
            expect.objectContaining({
                number: 1,
                name: "Multi-factor authentication",
                scheduledAt: "2026-12-31",
                catalogMeasureId: catalogMeasure!.id,
            }),
            expect.objectContaining({ number: 2, catalogMeasureId: null, scheduledAt: "2027-01-15" }),
        ]);

        const threatOneOne = storedThreats.find(
            (threat) => threat.genericThreatId === genericThreatOneId && threat.number === 1
        )!;
        expect(await measureImpactsOf(projectId)).toEqual([
            expect.objectContaining({
                threatId: threatOneOne.id,
                measureId: storedMeasures[0]!.id,
                setsOutOfScope: false,
                impactsProbability: true,
                impactsDamage: false,
                probability: 1,
                damage: null,
            }),
            expect.objectContaining({ measureId: storedMeasures[1]!.id, setsOutOfScope: true, probability: null }),
        ]);
    });

    it("lists the imported generic threats with their threats", async () => {
        const projectId = await importSuccessfully(fullFile("threat list"));

        const response = await authenticated(request(app).get(`/api/projects/${projectId}/system/threats/generic`));

        expect(response.statusCode).toBe(200);
        expect(response.body).toHaveLength(3);
        const credentialStuffing = response.body.find(
            (genericThreat: { pointOfAttackId: string }) => genericThreat.pointOfAttackId === "poa-processing-1"
        );
        expect(credentialStuffing.threats).toHaveLength(2);
    });

    it("creates the custom component types and points components at them", async () => {
        const projectId = await importSuccessfully(fullFile("component types"));

        const typeRows = await db.select().from(componentTypes).where(eq(componentTypes.projectId, projectId));
        expect(typeRows).toEqual([
            expect.objectContaining({
                name: "Message broker",
                pointsOfAttack: ["COMMUNICATION_INFRASTRUCTURE", "PROCESSING_INFRASTRUCTURE"],
                symbol: null,
                standardIcon: "SERVER",
            }),
        ]);
        const system = await storedSystem(projectId);
        expect(system.data!.components.map((component) => component.type)).toEqual([
            "SERVER",
            typeRows[0]!.id,
            "COMMUNICATION_INFRASTRUCTURE",
        ]);
    });

    it("stores the rebuilt system with the new project id and without an image", async () => {
        const projectId = await importSuccessfully(fullFile("system"));

        const system = await storedSystem(projectId);

        expect(system.image).toBeNull();
        expect(system.data!.annotations).toHaveLength(6);
        expect(system.data!.annotations!.every((annotation) => annotation.projectId === projectId)).toBe(true);
        expect(system.data!.components.every((component) => component.projectId === projectId)).toBe(true);
        expect(system.data!.pointsOfAttack.find((pointOfAttack) => pointOfAttack.id === "iface-rest-1")).toMatchObject({
            type: "COMMUNICATION_INTERFACES",
            projectId,
        });
        const assetIdByNumber = new Map(
            (await db.select().from(assets).where(eq(assets.projectId, projectId))).map((asset) => [
                asset.number,
                asset.id,
            ])
        );
        expect(
            system.data!.pointsOfAttack.find((pointOfAttack) => pointOfAttack.id === "poa-processing-1")!.assets
        ).toEqual([assetIdByNumber.get(1), assetIdByNumber.get(2)]);
    });

    it("imports a file with empty system arrays into a project whose system opens", async () => {
        const projectId = await importSuccessfully(minimalFile("empty system"));

        const response = await authenticated(request(app).get(`/api/projects/${projectId}/system`));

        expect(response.statusCode).toBe(200);
        expect(response.body.data).toMatchObject({
            components: [],
            pointsOfAttack: [],
            connections: [],
            connectionPoints: [],
            annotations: [],
        });
        expect(await measuresOf(projectId)).toEqual([]);
        expect(await genericThreatsOf(projectId)).toEqual([]);
    });

    it("imports the export of a project whose system was never opened", async () => {
        const [catalog] = await db
            .insert(catalogs)
            .values({ name: "Never opened catalog", language: LANGUAGES.EN })
            .returning();
        await db.insert(usersCatalogs).values({ userId, catalogId: catalog!.id, role: USER_ROLES.OWNER });
        const neverOpened = await send("post", "/api/projects", {
            name: "Never opened",
            description: "",
            confidentialityLevel: "INTERNAL",
            catalogId: catalog!.id,
        });
        const exported = await authenticated(request(app).get(`/api/export/${neverOpened.id}`));
        expect(exported.statusCode).toBe(200);

        const projectId = await importSuccessfully({
            ...exported.body,
            project: { ...exported.body.project, name: "Never opened again" },
        });

        const response = await authenticated(request(app).get(`/api/projects/${projectId}/system`));
        expect(response.statusCode).toBe(200);
        expect(response.body.data.components).toEqual([]);
    });

    it("serves a report and an export of the imported project", async () => {
        const projectId = await importSuccessfully(fullFile("report"));

        const report = await authenticated(request(app).get(`/api/projects/${projectId}/report`));
        const exported = await authenticated(request(app).get(`/api/export/${projectId}`));

        expect(report.statusCode).toBe(200);
        expect(exported.statusCode).toBe(200);
    });

    it("imports more projects concurrently than the database pool has connections", async () => {
        const concurrentImportCount = 30;
        const file = minimalFile("concurrent");

        const responses = await Promise.all(Array.from({ length: concurrentImportCount }, () => importFile(file)));

        expect(responses.map((response) => response.statusCode)).toEqual(Array(concurrentImportCount).fill(204));
        expect(await projectsNamed(file.project.name)).toHaveLength(concurrentImportCount);
    }, 30_000);
});

describe("import of a large project file", () => {
    /** More threats than one insert statement can bind: PostgreSQL allows 65535 parameters and a threat binds 13. */
    const LARGE_THREAT_COUNT = 6000;

    function fileWithManyThreats(label: string): ProjectFileV1 {
        const file = fullFile(label);
        const template = file.threats[0]!;
        const keptThreats = file.threats.filter((threat) => threat.genericThreat !== template.genericThreat);
        const manyThreats = Array.from({ length: LARGE_THREAT_COUNT }, (_, index) => ({
            ...template,
            key: `${template.genericThreat}.${index + 1}`,
        }));
        file.threats = [...manyThreats, ...keptThreats];
        file.measureImpacts = file.measureImpacts.filter(
            (impact) => !impact.threat.startsWith(`${template.genericThreat}.`)
        );
        return file;
    }

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("imports a project with 6000 threats", async () => {
        const file = fileWithManyThreats("many threats");

        const projectId = await importSuccessfully(file);

        const importedThreats = await threatsOf(projectId);
        expect(importedThreats).toHaveLength(file.threats.length);
        const numbersOfManyThreats = importedThreats
            .filter((threat) => threat.name === file.threats[0]!.name)
            .map((threat) => threat.number)
            .sort((left, right) => left - right);
        expect(numbersOfManyThreats).toHaveLength(LARGE_THREAT_COUNT);
        expect(numbersOfManyThreats[0]).toBe(1);
        expect(numbersOfManyThreats.at(-1)).toBe(LARGE_THREAT_COUNT);
    }, 60_000);

    it("imports a catalog with 8,000 threats and 8,000 measures", async () => {
        const file = fullFile("many catalog entries");
        const entryCount = 8000;
        file.catalog.threats = Array.from({ length: entryCount }, (_, index) => ({
            ...file.catalog.threats[0]!,
            key: `CAT-T-${index + 1}`,
            name: `Catalog threat ${index + 1}`,
        }));
        file.catalog.measures = Array.from({ length: entryCount }, (_, index) => ({
            ...file.catalog.measures[0]!,
            key: `CAT-M-${index + 1}`,
            name: `Catalog measure ${index + 1}`,
        }));
        file.genericThreats = file.genericThreats.map((genericThreat) => ({
            ...genericThreat,
            catalogThreat: "CAT-T-1",
        }));
        file.measures = file.measures.map((measure) => ({
            ...measure,
            catalogMeasure: measure.catalogMeasure === null ? null : "CAT-M-1",
        }));

        const projectId = await importSuccessfully(file);

        const [importedCatalog] = await catalogsNamed(file.catalog.name);
        expect(importedCatalog).toBeDefined();
        expect(
            await db
                .select({ id: catalogThreats.id })
                .from(catalogThreats)
                .where(eq(catalogThreats.catalogId, importedCatalog!.id))
        ).toHaveLength(entryCount);
        expect(
            await db
                .select({ id: catalogMeasures.id })
                .from(catalogMeasures)
                .where(eq(catalogMeasures.catalogId, importedCatalog!.id))
        ).toHaveLength(entryCount);
        expect((await storedProject(projectId)).catalogId).toBe(importedCatalog!.id);
    }, 120_000);

    it("imports 2,500 component types and maps every component to its own type", async () => {
        const file = fullFile("many component types");
        const typeCount = 2500;
        file.componentTypes = Array.from({ length: typeCount }, (_, index) => ({
            key: `TYPE-${index + 1}`,
            name: `Component type ${index + 1}`,
            pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"],
        })) as ProjectFileV1["componentTypes"];
        file.components = file.componentTypes.map((componentType, index) => ({
            key: `C-${index + 1}`,
            id: `component-${index + 1}`,
            name: `Component of ${componentType.name}`,
            type: componentType.key,
            x: index,
            y: index,
        })) as ProjectFileV1["components"];
        file.connections = [];
        file.pointsOfAttack = [];
        file.communicationInterfaces = [];
        file.genericThreats = [];
        file.threats = [];
        file.measureImpacts = [];

        const projectId = await importSuccessfully(file);

        const typeRows = await db.select().from(componentTypes).where(eq(componentTypes.projectId, projectId));
        expect(typeRows).toHaveLength(typeCount);
        const typeIdByName = new Map(typeRows.map((row) => [row.name, row.id]));
        const system = await storedSystem(projectId);
        expect(system.data!.components).toHaveLength(typeCount);
        for (const component of system.data!.components) {
            expect(component.type).toBe(typeIdByName.get(component.name.replace("Component of ", "")));
        }
    }, 60_000);

    it("rolls back everything when a later chunk fails", async () => {
        const file = fileWithManyThreats("chunk failure");
        // Other test files import the same fixture in parallel, so the assets get names no other test uses.
        file.assets.forEach((asset) => (asset.name = `${asset.name} (chunk failure)`));
        const assetNames = file.assets.map((asset) => asset.name);
        const assetsBefore = await db.select().from(assets).where(inArray(assets.name, assetNames));
        const threatInserts: number[] = [];
        const realInsert = PgDatabase.prototype.insert;
        vi.spyOn(PgDatabase.prototype, "insert").mockImplementation(function (this: unknown, table: never) {
            if ((table as unknown) === threats) {
                threatInserts.push(threatInserts.length + 1);
                if (threatInserts.length === 2) {
                    throw new Error("simulated failure of the second threat chunk");
                }
            }
            return realInsert.call(this as PgDatabase<never>, table);
        } as never);

        const response = await importFile(file);

        expect(response.statusCode).toBe(500);
        expect(threatInserts).toHaveLength(2);
        expect(await projectsNamed(file.project.name)).toHaveLength(0);
        expect(await catalogsNamed(file.catalog.name)).toHaveLength(0);
        expect(await db.select().from(assets).where(inArray(assets.name, assetNames))).toHaveLength(
            assetsBefore.length
        );
    }, 60_000);
});

describe("import of a system near the save limit", () => {
    /** A project of `count` SERVER components, each of which the editor stores with the 21-43 kB icon data URL. */
    function fileWithServers(label: string, count: number): ProjectFileV1 {
        const file = minimalFile(label);
        file.components = Array.from({ length: count }, (_, index) => ({
            key: `C-${index + 1}`,
            id: `server-${index + 1}`,
            name: `Server ${index + 1}`,
            type: "SERVER",
            x: index * 5,
            y: 0,
        })) as ProjectFileV1["components"];
        return file;
    }

    it("rejects a file whose rebuilt system exceeds the save limit", async () => {
        const file = fileWithServers("system too large", 600);

        const response = await importFile(file);

        expect(response.statusCode, JSON.stringify(response.body)).toBe(400);
        expect(response.body).toEqual({
            type: "Bad Request",
            code: "EIMPORTVALIDATION",
            message: "Import validation failed",
            reason: "invalidFile",
            logId: expect.stringMatching(UUID_PATTERN),
            issues: [{ pointer: "/components", message: "the system is too large to be stored: the limit is 10 MB" }],
            hasMoreIssues: false,
        });
        expect(await projectsNamed(file.project.name)).toEqual([]);
    }, 60_000);

    it("rejects a file whose symbols fit but whose whole stored system exceeds the save limit", async () => {
        const file = fileWithServers("system too large by a description", 200);
        file.components[0]!.description = "d".repeat(6_000_000);

        const response = await importFile(file);

        expect(response.statusCode, JSON.stringify(response.body)).toBe(400);
        expect(response.body).toEqual({
            type: "Bad Request",
            code: "EIMPORTVALIDATION",
            message: "Import validation failed",
            reason: "invalidFile",
            logId: expect.stringMatching(UUID_PATTERN),
            issues: [{ pointer: "/components", message: "the system is too large to be stored: the limit is 10 MB" }],
            hasMoreIssues: false,
        });
        expect(await projectsNamed(file.project.name)).toEqual([]);
    }, 60_000);

    it("imports 200 SERVER components and the editor can save them unchanged", async () => {
        const projectId = await importSuccessfully(fileWithServers("system near the limit", 200));
        const system = await storedSystem(projectId);
        expect(system.data!.components).toHaveLength(200);

        const response = await authenticated(request(app).put(`/api/projects/${projectId}/system`)).send({
            data: system.data,
        });

        expect(response.statusCode, JSON.stringify(response.body)).toBe(200);
    }, 60_000);
});

describe("import of an invalid project file", () => {
    async function expectRejected(body: unknown, reason: string, label: string) {
        const response = await importFile(body);

        expect(response.statusCode, JSON.stringify(response.body)).toBe(400);
        expect(response.body).toEqual({
            type: "Bad Request",
            code: "EIMPORTVALIDATION",
            message: "Import validation failed",
            reason,
            logId: expect.stringMatching(UUID_PATTERN),
            issues: expect.any(Array),
            hasMoreIssues: expect.any(Boolean),
        });
        expect(response.body.issues.length).toBeGreaterThan(0);
        for (const issue of response.body.issues) {
            expect(issue).toEqual({ pointer: expect.any(String), message: expect.any(String) });
        }
        expect(await projectsNamed(`Import ${label}`)).toEqual([]);
        expect(await catalogsNamed(`Catalog ${label}`)).toEqual([]);
        return response;
    }

    it.each([
        {
            case: "a file whose $schema is unknown",
            mutate: (file: ProjectFileV1) => ({ ...file, $schema: "https://example.com/schema.json" }),
            reason: "invalidFile",
        },
        {
            case: "a file from a newer ThreatSea",
            mutate: (file: ProjectFileV1) => ({ ...file, $schema: "https://threatsea.invalid/schemas/project/2.json" }),
            reason: "newerVersion",
        },
        {
            case: "a datamodelVersion 4 export",
            mutate: ({ $schema: _schema, ...file }: ProjectFileV1) => ({ ...file, datamodelVersion: 4 }),
            reason: "unsupportedVersion",
        },
        {
            case: "a file without $schema and datamodelVersion",
            mutate: ({ $schema: _schema, ...file }: ProjectFileV1) => file,
            reason: "invalidFile",
        },
        {
            case: "a file failing the schema",
            mutate: (file: ProjectFileV1) => ({ ...file, assets: {} }),
            reason: "invalidFile",
        },
        {
            case: "a file failing the integrity check",
            mutate: (file: ProjectFileV1) => ({
                ...file,
                threats: [{ ...file.threats[0]!, genericThreat: "T-99", key: "T-99.1" }],
                measureImpacts: [],
            }),
            reason: "invalidFile",
        },
        {
            case: "a file with two components of the same id",
            mutate: (file: ProjectFileV1) => ({
                ...file,
                components: [...file.components, { ...file.components[0]!, key: "C-4" }],
            }),
            reason: "invalidFile",
        },
    ])("rejects $case with reason $reason and writes nothing", async ({ mutate, reason }) => {
        const label = `rejected ${reason} ${Math.random()}`;
        await expectRejected(mutate(fullFile(label)), reason, label);
    });

    it.each([
        { case: "a body that is no object", body: [] },
        { case: "a malformed legacy v3 export", body: { datamodelVersion: 3, threats: {} } },
    ])("rejects $case as an invalid file", async ({ body }) => {
        await expectRejected(body, "invalidFile", "not an object");
    });

    it("logs every issue in one error entry under the log id of the response", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const file = fullFile("logged");
        file.pointsOfAttack[0]!.assets = ["A-9"];

        const response = await expectRejected(file, "invalidFile", "logged");

        const entries = consoleError.mock.calls.map((call) => call.join("\n"));
        consoleError.mockRestore();
        expect(entries).toHaveLength(1);
        expect(entries[0]).toContain(response.body.logId);
        expect(entries[0]).toContain('"stage": "integrity"');
        expect(entries[0]).toContain('"reason": "invalidFile"');
        expect(entries[0]).toContain("/pointsOfAttack/0/assets/0");
        expect(entries[0]).toContain('references unknown asset \\"A-9\\"');
    });

    it("returns the first 20 issues, logs all of them and omits upgradedFrom for a current file", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const file = fullFile("many issues");
        file.pointsOfAttack[0]!.assets = Array.from({ length: 30 }, (_, index) => `A-${100 + index}`);

        const response = await expectRejected(file, "invalidFile", "many issues");

        const entries = consoleError.mock.calls.map((call) => call.join("\n"));
        consoleError.mockRestore();
        expect(response.body.issues).toHaveLength(20);
        expect(response.body.hasMoreIssues).toBe(true);
        expect(response.body.issues[0]).toEqual({
            pointer: "/pointsOfAttack/0/assets/0",
            message: 'references unknown asset "A-100"',
        });
        expect(response.body).not.toHaveProperty("upgradedFrom");
        expect(entries[0]).toContain("/pointsOfAttack/0/assets/29");
    });

    it("cuts the issues of a file with 60 integrity issues to 20 and says more exist", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const file = fullFile("sixty issues");
        file.pointsOfAttack[0]!.assets = Array.from({ length: 60 }, (_, index) => `A-${100 + index}`);

        const response = await expectRejected(file, "invalidFile", "sixty issues");

        consoleError.mockRestore();
        expect(response.body.issues).toHaveLength(20);
        expect(response.body.hasMoreIssues).toBe(true);
    });

    it("says no more issues exist when all of them are listed", async () => {
        const file = fullFile("one issue");
        file.pointsOfAttack[0]!.assets = ["A-9"];

        const response = await expectRejected(file, "invalidFile", "one issue");

        expect(response.body.issues).toHaveLength(1);
        expect(response.body.hasMoreIssues).toBe(false);
    });

    it("answers with a generated log id when the logger hands out none", async () => {
        const loggerError = vi.spyOn(Logger, "error").mockReturnValue(null);
        try {
            const response = await expectRejected({ ...fullFile("no log id"), assets: {} }, "invalidFile", "no log id");

            expect(loggerError).toHaveBeenCalledTimes(1);
            expect(response.body.logId).toMatch(UUID_PATTERN);
        } finally {
            loggerError.mockRestore();
        }
    });

    it.each([
        { case: "is no list", assets: "A-1" },
        { case: "holds something other than asset keys", assets: [1] },
        { case: "references an unknown asset", assets: ["A-3"] },
        { case: "lists an asset twice", assets: ["A-1", "A-1"] },
    ])("rejects a point of attack whose asset list $case", async ({ assets: pointOfAttackAssets }) => {
        const label = `point of attack assets ${JSON.stringify(pointOfAttackAssets)}`;
        const file = fullFile(label) as unknown as { pointsOfAttack: { assets: unknown }[] };
        file.pointsOfAttack[0]!.assets = pointOfAttackAssets;

        await expectRejected(file, "invalidFile", label);
    });

    it.each([
        {
            case: "two generic threats of the same catalog threat and point of attack",
            mutate: (file: ProjectFileV1) => {
                file.genericThreats[2]!.pointOfAttack = "poa-processing-1";
            },
        },
        {
            case: "the same measure impact twice",
            mutate: (file: ProjectFileV1) => {
                file.measureImpacts.push({ ...file.measureImpacts[0]! });
            },
        },
        {
            case: "a measure impact on probability without a probability",
            mutate: (file: ProjectFileV1) => {
                file.measureImpacts[0]!.probability = null;
            },
        },
        {
            case: "a measure impact on damage without a damage",
            mutate: (file: ProjectFileV1) => {
                file.measureImpacts[0]!.impactsDamage = true;
            },
        },
        {
            case: "a threat of an unknown generic threat",
            mutate: (file: ProjectFileV1) => {
                file.threats[3]!.genericThreat = "T-9";
                file.threats[3]!.key = "T-9.1";
            },
        },
    ])("rejects a schema-valid file with $case before writing anything", async ({ mutate }) => {
        const label = `database rule ${Math.random()}`;
        const file = fullFile(label);
        mutate(file);

        await expectRejected(file, "invalidFile", label);
    });

    it("rejects an empty asset name, which the database forbids, before writing anything", async () => {
        const file = fullFile("empty asset name");
        file.assets[0]!.name = "";

        await expectRejected(file, "invalidFile", "empty asset name");
    });

    it("rejects a NUL character in text, which the database refuses, before writing anything", async () => {
        const file = fullFile("nul in component name");
        file.components[0]!.name = "a\u0000b";

        await expectRejected(file, "invalidFile", "nul in component name");
    });

    it("rejects a point-of-attack id longer than the database column of threats, before writing anything", async () => {
        const label = "long point of attack id";
        const longId = "p".repeat(22);
        const file = renameKeys(fullFile(label), [["poa-processing-1", longId]]);
        expect(file.genericThreats.some((genericThreat) => genericThreat.pointOfAttack === longId)).toBe(true);

        await expectRejected(file, "invalidFile", label);
    });
});

describe("import of component symbols", () => {
    function fileWithSymbols(label: string, typeSymbol: string | undefined, componentSymbol: string | undefined) {
        const file = minimalFile(label);
        file.componentTypes = [
            {
                key: "TYPE-1",
                name: "Custom",
                pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"],
                ...(typeSymbol !== undefined ? { symbol: typeSymbol } : { standardIcon: "SERVER" as const }),
            },
        ];
        file.components = [
            {
                key: "C-1",
                id: "symbol-component",
                name: "Component",
                type: "TYPE-1",
                x: 0,
                y: 0,
                ...(componentSymbol !== undefined ? { symbol: componentSymbol } : {}),
            },
        ];
        return file;
    }

    it.each([
        "data:image/png;base64,iVBORw0KGgo=",
        "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
        "data:image/webp;base64,UklGRg==",
        "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    ])("accepts the component type symbol %s", async (symbol) => {
        const projectId = await importSuccessfully(fileWithSymbols(`type symbol ${symbol}`, symbol, undefined));

        const [typeRow] = await db.select().from(componentTypes).where(eq(componentTypes.projectId, projectId));
        expect(typeRow!.symbol).toBe(symbol);
    });

    it.each([
        "data:image/svg;base64,PHN2Zz4=",
        "data:image/sv+xml;base64,PHN2Zz4=",
        "data:image/jpg;base64,/9j/4AAQ==",
        "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
        "data:text/html;base64,PHNjcmlwdD4=",
        "data:image/png;charset=utf-8;base64,AAAA",
        "/static/media/user.4176f8c5.png",
        `data:image/png;base64,${"A".repeat(200_000)}`,
    ])("rejects the component type symbol %s", async (symbol) => {
        const label = `rejected type symbol ${symbol.slice(0, 40)}`;

        const response = await importFile(fileWithSymbols(label, symbol, undefined));

        expect(response.statusCode).toBe(400);
        expect(response.body).toMatchObject({ code: "EIMPORTVALIDATION", reason: "invalidFile" });
        expect(await projectsNamed(`Import ${label}`)).toEqual([]);
    });

    it.each([
        "data:image/png;base64,iVBORw0KGgo=",
        "data:image/jpeg;base64,/9j/4AAQ==",
        "data:image/webp;base64,UklGRg==",
        "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
        "DATA:image/svg+xml;base64,PHN2Zz4=",
    ])("accepts the placed component symbol %s", async (symbol) => {
        const projectId = await importSuccessfully(fileWithSymbols(`component symbol ${symbol}`, undefined, symbol));

        expect((await storedSystem(projectId)).data!.components[0]!.symbol).toBe(symbol);
    });

    it.each([
        "data:image/svg;base64,PHN2Zz4=",
        "data:image/sv+xml;base64,PHN2Zz4=",
        "/static/media/icon.svg+xml",
        "/static/media/user.4176f8c5.png",
        "/static/media/database.b31ed5f1.png",
        "/static/media/cloud.0a1b2c3d.svg",
        "/static/media/router.4e5f6a7b.webp",
        "data:image/gif;base64,R0lGOD==",
        "data:text/html;base64,PHNjcmlwdD4=",
        "data:image/png;charset=utf-8;base64,AAAA",
        " data:image/svg+xml;base64,PHN2Zz4=",
        "\tdata:text/html;base64,PHNjcmlwdD4=",
        "http://attacker.example/pixel.png",
        "//attacker.example/pixel.png",
        "javascript:alert(1)",
        `data:image/png;base64,${"A".repeat(200_000)}`,
    ])("rejects the placed component symbol %s", async (symbol) => {
        const label = `rejected component symbol ${symbol.slice(0, 40)}`;

        const response = await importFile(fileWithSymbols(label, undefined, symbol));

        expect(response.statusCode).toBe(400);
        expect(response.body).toMatchObject({ code: "EIMPORTVALIDATION", reason: "invalidFile" });
        expect(await projectsNamed(`Import ${label}`)).toEqual([]);
    });

    it.each([
        { case: "component types", mutate: (file: Record<string, unknown>) => (file["componentTypes"] = {}) },
        { case: "components", mutate: (file: Record<string, unknown>) => (file["components"] = {}) },
    ])("rejects $case that are an object instead of a list", async ({ mutate }) => {
        const file = minimalFile("object lists") as unknown as Record<string, unknown>;
        mutate(file);

        const response = await importFile(file);

        expect(response.statusCode).toBe(400);
        expect(response.body).toMatchObject({ code: "EIMPORTVALIDATION", reason: "invalidFile" });
    });
});

describe("catalog of an imported project", () => {
    async function catalogOf(projectId: number) {
        return (await storedProject(projectId)).catalogId;
    }

    it("reuses the catalog of a previous import of the same file", async () => {
        const file = fullFile("catalog reuse");
        file.project.name = "Import catalog reuse first";
        const firstProjectId = await importSuccessfully(file);
        file.project.name = "Import catalog reuse second";
        const secondProjectId = await importSuccessfully(file);

        expect(await catalogOf(secondProjectId)).toBe(await catalogOf(firstProjectId));
        expect(await catalogsNamed("Catalog catalog reuse")).toHaveLength(1);
    });

    /** Stores a catalog with the file's name, language and entries, in the given order, owned by nobody yet. */
    async function insertCatalogLike(file: ProjectFileV1, order: "same" | "reversed") {
        const inOrder = <Entry>(entries: Entry[]) => (order === "reversed" ? [...entries].reverse() : entries);
        const [catalog] = await db
            .insert(catalogs)
            .values({ name: file.catalog.name, language: LANGUAGES.EN })
            .returning();
        for (const { key: _key, ...catalogThreat } of inOrder(file.catalog.threats)) {
            await db.insert(catalogThreats).values({
                ...catalogThreat,
                attacker: catalogThreat.attacker as ATTACKERS,
                pointOfAttack: catalogThreat.pointOfAttack as POINTS_OF_ATTACK,
                catalogId: catalog!.id,
            });
        }
        for (const { key: _key, ...catalogMeasure } of inOrder(file.catalog.measures)) {
            await db.insert(catalogMeasures).values({
                ...catalogMeasure,
                attacker: catalogMeasure.attacker as ATTACKERS,
                pointOfAttack: catalogMeasure.pointOfAttack as POINTS_OF_ATTACK,
                catalogId: catalog!.id,
            });
        }
        return catalog!;
    }

    it("never reuses a content-identical catalog that only another user can access", async () => {
        const file = fullFile("other user's catalog");
        const [otherUser] = await db
            .insert(users)
            .values({ firstname: "Other", lastname: "User", email: `other-${Math.random()}@threatsea.de` })
            .returning();
        const otherCatalog = await insertCatalogLike(file, "same");
        await db
            .insert(usersCatalogs)
            .values({ userId: otherUser!.id, catalogId: otherCatalog.id, role: USER_ROLES.OWNER });
        const otherCatalogThreatsBefore = await db
            .select()
            .from(catalogThreats)
            .where(eq(catalogThreats.catalogId, otherCatalog.id));
        const otherCatalogMeasuresBefore = await db
            .select()
            .from(catalogMeasures)
            .where(eq(catalogMeasures.catalogId, otherCatalog.id));

        const projectId = await importSuccessfully(file);

        const importedCatalogId = await catalogOf(projectId);
        expect(importedCatalogId).not.toBe(otherCatalog.id);
        expect(
            (await catalogsNamed(file.catalog.name)).map((catalog) => catalog.id).sort((left, right) => left - right)
        ).toEqual([otherCatalog.id, importedCatalogId]);
        expect(await db.select().from(usersCatalogs).where(eq(usersCatalogs.catalogId, importedCatalogId))).toEqual([
            expect.objectContaining({ userId, role: USER_ROLES.OWNER }),
        ]);
        expect(await db.select().from(usersCatalogs).where(eq(usersCatalogs.catalogId, otherCatalog.id))).toEqual([
            expect.objectContaining({ userId: otherUser!.id, role: USER_ROLES.OWNER }),
        ]);
        expect(await db.select().from(catalogs).where(eq(catalogs.id, otherCatalog.id))).toEqual([otherCatalog]);
        expect(await db.select().from(catalogThreats).where(eq(catalogThreats.catalogId, otherCatalog.id))).toEqual(
            otherCatalogThreatsBefore
        );
        expect(await db.select().from(catalogMeasures).where(eq(catalogMeasures.catalogId, otherCatalog.id))).toEqual(
            otherCatalogMeasuresBefore
        );
    });

    it("reuses a content-identical catalog of the user whose rows are stored in another order", async () => {
        const file = fullFile("reversed catalog");
        const catalog = await insertCatalogLike(file, "reversed");
        await db.insert(usersCatalogs).values({ userId, catalogId: catalog.id, role: USER_ROLES.VIEWER });

        const projectId = await importSuccessfully(file);

        expect(await catalogOf(projectId)).toBe(catalog.id);
        const catalogThreatRows = await db
            .select()
            .from(catalogThreats)
            .where(eq(catalogThreats.catalogId, catalog.id));
        const catalogThreatNameById = new Map(catalogThreatRows.map((row) => [row.id, row.name]));
        expect(
            (await genericThreatsOf(projectId)).map((genericThreat) =>
                catalogThreatNameById.get(genericThreat.catalogThreatId)
            )
        ).toEqual(["Credential stuffing", "SQL injection", "Credential stuffing"]);
    });

    it.each([
        {
            case: "a threat differs",
            change: (file: ProjectFileV1) => {
                file.catalog.threats[0]!.probability = 5;
            },
        },
        {
            case: "the file holds a threat twice",
            change: (file: ProjectFileV1) => {
                file.catalog.threats.push({ ...file.catalog.threats[0]!, key: "CAT-T-3" });
            },
        },
        {
            case: "the language differs",
            change: (file: ProjectFileV1) => {
                file.catalog.language = "DE";
            },
        },
    ])("creates a new catalog when $case", async ({ change }) => {
        const label = `catalog mismatch ${Math.random()}`;
        const file = fullFile(label);
        file.project.name = `${label} first`;
        const firstProjectId = await importSuccessfully(file);
        change(file);
        file.project.name = `${label} second`;

        const secondProjectId = await importSuccessfully(file);

        expect(await catalogOf(secondProjectId)).not.toBe(await catalogOf(firstProjectId));
        const memberships = await db
            .select()
            .from(usersCatalogs)
            .where(
                and(eq(usersCatalogs.catalogId, await catalogOf(secondProjectId)), eq(usersCatalogs.userId, userId))
            );
        expect(memberships).toEqual([expect.objectContaining({ role: USER_ROLES.OWNER })]);
    });
});

describe("importing the same file twice", () => {
    it("keeps the first project unchanged while the second one is edited", async () => {
        const file = fullFile("twice");
        const firstProjectId = await importSuccessfully(file);
        const secondProjectId = await importSuccessfully(file);
        expect(secondProjectId).not.toBe(firstProjectId);

        const snapshot = async (projectId: number) =>
            JSON.stringify({
                system: (await storedSystem(projectId)).data,
                genericThreats: await genericThreatsOf(projectId),
                threats: await threatsOf(projectId),
                measureImpacts: await measureImpactsOf(projectId),
            });
        const firstBefore = await snapshot(firstProjectId);
        const secondSystem = (await storedSystem(secondProjectId)).data!;
        expect(secondSystem.components.map((component) => component.id)).toEqual(
            JSON.parse(firstBefore).system.components.map((component: { id: string }) => component.id)
        );

        await send("put", `/api/projects/${secondProjectId}/system`, {
            data: {
                ...secondSystem,
                components: secondSystem.components.map((component) => ({ ...component, name: "Renamed" })),
                pointsOfAttack: secondSystem.pointsOfAttack.filter(
                    (pointOfAttack) => pointOfAttack.id !== "poa-processing-1"
                ),
            },
        });
        const threatToDelete = (await threatsOf(secondProjectId)).find(
            (threat) => threat.pointOfAttackId === "iface-rest-1"
        )!;
        await send("delete", `/api/projects/${secondProjectId}/system/threats/${threatToDelete.id}`);

        const secondAfter = JSON.parse(await snapshot(secondProjectId));
        expect(
            secondAfter.genericThreats.map(
                (genericThreat: { pointOfAttackId: string }) => genericThreat.pointOfAttackId
            )
        ).not.toContain("poa-processing-1");
        expect(secondAfter.threats).toHaveLength(1);
        expect(await snapshot(firstProjectId)).toBe(firstBefore);
    });
});

/** A Legacy Export (datamodelVersion 3) with one catalog threat, two threats and one measure impact. */
function legacyExportFile(
    projectName: string,
    catalog: { id: number; name: string; language: LANGUAGES } | null = {
        id: 3,
        name: "Catalog legacy",
        language: LANGUAGES.EN,
    }
) {
    const timestamp = "2025-03-20T14:00:11.000Z";
    const flatThreat = (threatId: number, name: string) => ({
        id: threatId,
        pointOfAttackId: "legacy-processing",
        name,
        description: "",
        pointOfAttack: "PROCESSING_INFRASTRUCTURE",
        attacker: "UNAUTHORISED_PARTIES",
        probability: 1,
        confidentiality: true,
        integrity: false,
        availability: false,
        doneEditing: false,
        createdAt: timestamp,
        updatedAt: timestamp,
        catalogThreatId: 11,
        projectId: 7,
    });
    return {
        datamodelVersion: 3,
        project: {
            id: 7,
            name: projectName,
            description: "",
            confidentialityLevel: "INTERNAL",
            lineOfToleranceGreen: 6,
            lineOfToleranceRed: 15,
            catalogId: 3,
        },
        assets: [40, 30].map((assetId) => ({
            id: assetId,
            name: `Asset ${assetId}`,
            description: "",
            confidentiality: 1,
            integrity: 1,
            availability: 1,
            confidentialityJustification: "",
            integrityJustification: "",
            availabilityJustification: "",
            projectId: 7,
        })),
        system: {
            id: 1,
            projectId: 7,
            image: null,
            data: {
                components: [
                    {
                        id: "legacy-server",
                        name: "Server",
                        type: "SERVER",
                        x: 100,
                        y: 200,
                        gridX: 20,
                        gridY: 40,
                        width: 80,
                        height: 80,
                        selected: false,
                        projectId: 7,
                        symbol: "/static/media/server.2d2244a820a2ad07de7f.png",
                    },
                ],
                connections: [],
                pointsOfAttack: [
                    {
                        id: "legacy-processing",
                        name: null,
                        type: "PROCESSING_INFRASTRUCTURE",
                        componentId: "legacy-server",
                        connectionId: null,
                        connectionPointId: null,
                        projectId: 7,
                        assets: [30],
                    },
                ],
                connectionPoints: [],
                lastAutoSaveDate: "",
            },
        },
        catalog,
        catalogThreats: [
            {
                id: 11,
                name: "Credential stuffing",
                description: "",
                pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                attacker: "UNAUTHORISED_PARTIES",
                probability: 3,
                confidentiality: true,
                integrity: false,
                availability: false,
                catalogId: 3,
            },
        ],
        catalogMeasures: [],
        componentTypes: [],
        measures: [
            {
                id: 50,
                name: "Measure",
                description: "",
                scheduledAt: "2025-04-01",
                catalogMeasureId: null,
                projectId: 7,
            },
        ],
        threats: [flatThreat(7, "Later threat"), flatThreat(3, "Earlier threat")],
        measureImpacts: [
            {
                id: 70,
                description: "",
                setsOutOfScope: false,
                impactsProbability: false,
                impactsDamage: false,
                probability: null,
                damage: null,
                threatId: 7,
                measureId: 50,
            },
        ],
    };
}

describe("legacy export", () => {
    it("imports a Legacy Export by rebuilding generic threats in the order of the old ids", async () => {
        const legacyExport = legacyExportFile("Import legacy");

        const response = await importFile(legacyExport);
        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);

        const [project] = await projectsNamed("Import legacy");
        const projectId = project!.id;
        const storedGenericThreats = await genericThreatsOf(projectId);
        expect(storedGenericThreats).toHaveLength(1);
        const storedThreats = await threatsOf(projectId);
        expect(
            storedThreats
                .map((threat) => ({ name: threat.name, number: threat.number, status: threat.status }))
                .sort((first, second) => first.number - second.number)
        ).toEqual([
            { name: "Earlier threat", number: 1, status: "new" },
            { name: "Later threat", number: 2, status: "new" },
        ]);
        expect(storedThreats.every((threat) => threat.genericThreatId === storedGenericThreats[0]!.id)).toBe(true);
        const laterThreat = storedThreats.find((threat) => threat.name === "Later threat")!;
        expect(await measureImpactsOf(projectId)).toEqual([expect.objectContaining({ threatId: laterThreat.id })]);
        const assetRows = await db.select().from(assets).where(eq(assets.projectId, projectId));
        expect(assetRows.map((asset) => [asset.name, asset.number]).sort()).toEqual([
            ["Asset 30", 1],
            ["Asset 40", 2],
        ]);
        expect(await storedProject(projectId)).toMatchObject({ nextAssetNumber: 3, nextGenericThreatNumber: 2 });
        expect(storedGenericThreats[0]!.nextThreatNumber).toBe(3);
        const system = await storedSystem(projectId);
        expect(system.data!.components[0]!.symbol).toBe(STANDARD_ICON_DATA_URLS.SERVER);
    });

    it("keeps a point of attack on a connection with its threats, stored as 1.x stored it", async () => {
        const legacyExport = legacyExportFile("Import legacy connection point of attack");
        const data = legacyExport.system.data as {
            components: Record<string, unknown>[];
            connections: unknown[];
            pointsOfAttack: unknown[];
        };
        data.components.push({ ...data.components[0], id: "legacy-client", name: "Client", type: "CLIENT", x: 300 });
        data.connections.push({
            id: "legacy-connection",
            name: "Connection: Server -> Client",
            from: { id: "legacy-server", type: "SERVER", anchor: "right" },
            to: { id: "legacy-client", type: "CLIENT", anchor: "left" },
            waypoints: [],
            projectId: 7,
            recalculate: false,
            connectionPoints: [],
            communicationInterface: null,
        });
        data.pointsOfAttack.push({
            id: "legacy-on-connection",
            type: "COMMUNICATION_INFRASTRUCTURE",
            assets: [40],
            projectId: 7,
            connectionId: "legacy-connection",
            componentName: null,
        });
        legacyExport.catalogThreats.push({
            ...legacyExport.catalogThreats[0]!,
            id: 12,
            name: "Sniffing",
            pointOfAttack: "COMMUNICATION_INFRASTRUCTURE",
        });
        legacyExport.threats.push({
            ...legacyExport.threats[0]!,
            id: 9,
            name: "Sniffing on the wire",
            pointOfAttackId: "legacy-on-connection",
            pointOfAttack: "COMMUNICATION_INFRASTRUCTURE",
            catalogThreatId: 12,
        });

        const response = await importFile(legacyExport);
        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);

        const [project] = await projectsNamed("Import legacy connection point of attack");
        const projectId = project!.id;
        const [assetOf40] = await db
            .select()
            .from(assets)
            .where(and(eq(assets.projectId, projectId), eq(assets.name, "Asset 40")));
        const system = await storedSystem(projectId);
        expect(system.data!.pointsOfAttack).toContainEqual({
            id: "legacy-on-connection",
            name: null,
            type: "COMMUNICATION_INFRASTRUCTURE",
            componentId: null,
            componentName: null,
            connectionId: "legacy-connection",
            connectionPointId: null,
            projectId,
            assets: [assetOf40!.id],
        });
        const sniffing = (await threatsOf(projectId)).find((threat) => threat.name === "Sniffing on the wire");
        expect(sniffing).toMatchObject({
            pointOfAttackId: "legacy-on-connection",
            pointOfAttack: "COMMUNICATION_INFRASTRUCTURE",
        });
    });
});

describe("an unexpected failure while upgrading a legacy export", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("answers 500 as a defect and not 400 as a problem of the file", async () => {
        vi.mocked(parseProjectFile).mockImplementationOnce(() => {
            throw new Error("simulated failure of an upgrade step");
        });

        const response = await importFile(legacyExportFile("Import legacy upgrade defect"));

        expect(response.statusCode).toBe(500);
        expect(await projectsNamed("Import legacy upgrade defect")).toEqual([]);
    });
});

describe("legacy export without a catalog", () => {
    const LEGACY_CATALOG_THREAT = {
        name: "Credential stuffing",
        description: "",
        pointOfAttack: POINTS_OF_ATTACK.PROCESSING_INFRASTRUCTURE,
        attacker: ATTACKERS.UNAUTHORIZED_PARTIES,
        probability: 3,
        confidentiality: true,
        integrity: false,
        availability: false,
    };

    /** A catalog with the given threats; the importing user is its owner unless `member` is false. */
    async function createCatalog(name: string, threatsOfCatalog: (typeof LEGACY_CATALOG_THREAT)[], member = true) {
        const [catalog] = await db.insert(catalogs).values({ name, language: LANGUAGES.DE }).returning();
        if (member) {
            await db.insert(usersCatalogs).values({ userId, catalogId: catalog!.id, role: USER_ROLES.OWNER });
        }
        for (const catalogThreat of threatsOfCatalog) {
            await db.insert(catalogThreats).values({ ...catalogThreat, catalogId: catalog!.id });
        }
        return catalog!;
    }

    function importIntoCatalog(body: unknown, catalogId: number | string) {
        return authenticated(request(app).post(`/api/import?catalogId=${catalogId}`)).send(body as object);
    }

    it("asks for a catalog for a Legacy Export without one", async () => {
        const response = await importFile(legacyExportFile("Import legacy without catalog", null));

        expect(response.statusCode, JSON.stringify(response.body)).toBe(400);
        expect(response.body).toEqual({
            type: "Bad Request",
            code: "EIMPORTVALIDATION",
            message: "Import validation failed",
            reason: "catalogRequired",
            logId: expect.stringMatching(UUID_PATTERN),
            issues: [{ pointer: "/catalog", message: expect.any(String) }],
            hasMoreIssues: false,
        });
        expect(await projectsNamed("Import legacy without catalog")).toEqual([]);
    });

    it("logs the catalog-required answer below error level", async () => {
        const errorWithId = vi.spyOn(Logger, "errorWithId");
        const info = vi.spyOn(Logger, "info").mockReturnValue(undefined);
        try {
            const response = await importFile(legacyExportFile("Import legacy log level", null));

            expect(response.body.reason).toBe("catalogRequired");
            expect(errorWithId).not.toHaveBeenCalled();
            expect(info).toHaveBeenCalledTimes(1);
            expect(info.mock.calls[0]![0]).toContain(response.body.logId);
        } finally {
            errorWithId.mockRestore();
            info.mockRestore();
        }
    });

    it.each(["1e1", "0x1", "%201", "01", "1.0"])(
        "rejects the catalogId %s, which is not plain digits",
        async (value) => {
            const response = await importIntoCatalog(legacyExportFile("Import legacy bad catalogId", null), value);

            expect(response.statusCode).toBe(400);
            expect(response.body.code).toBe("EINPUTVALIDATION");
        }
    );

    it("lets a plain-digit catalogId reach the membership check", async () => {
        const response = await importIntoCatalog(legacyExportFile("Import legacy digits", null), 2147483647);

        expect(response.statusCode).toBe(404);
    });

    it("imports a Legacy Export without catalog into the chosen catalog's name", async () => {
        const chosenCatalog = await createCatalog(`Chosen ${Math.random()}`, [LEGACY_CATALOG_THREAT]);

        const response = await importIntoCatalog(
            legacyExportFile("Import legacy into chosen catalog", null),
            chosenCatalog.id
        );

        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
        const [project] = await projectsNamed("Import legacy into chosen catalog");
        expect(project!.catalogId).toBe(chosenCatalog.id);
    });

    it("creates a catalog named after the chosen catalog and the project when the chosen one has other entries", async () => {
        const chosenCatalog = await createCatalog(`Chosen ${Math.random()}`, []);

        const file = legacyExportFile("Import legacy into other catalog", null);
        file.catalogThreats[0]!.description = `${Math.random()}`;

        const response = await importIntoCatalog(file, chosenCatalog.id);

        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
        const [project] = await projectsNamed("Import legacy into other catalog");
        const [createdCatalog] = await db.select().from(catalogs).where(eq(catalogs.id, project!.catalogId));
        expect(createdCatalog).toMatchObject({
            name: `${chosenCatalog.name} (Import legacy into other catalog)`,
            language: LANGUAGES.DE,
        });
    });

    it("reuses the chosen catalog before a lower-id identical one of the same name", async () => {
        const name = `Same name ${nextCatalogSuffix()}`;
        const lowerCatalog = await createCatalog(name, [LEGACY_CATALOG_THREAT]);
        const chosenCatalog = await createCatalog(name, [LEGACY_CATALOG_THREAT]);

        const response = await importIntoCatalog(
            legacyExportFile("Import legacy into same-named twin", null),
            chosenCatalog.id
        );

        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
        expect(chosenCatalog.id).toBeGreaterThan(lowerCatalog.id);
        const [project] = await projectsNamed("Import legacy into same-named twin");
        expect(project!.catalogId).toBe(chosenCatalog.id);
    });

    it("answers 404 for a catalog the user is no member of and writes nothing", async () => {
        const foreignCatalog = await createCatalog(`Foreign ${Math.random()}`, [LEGACY_CATALOG_THREAT], false);

        const response = await importIntoCatalog(
            legacyExportFile("Import legacy into foreign catalog", null),
            foreignCatalog.id
        );

        expect(response.statusCode, JSON.stringify(response.body)).toBe(404);
        expect(response.body.message).toBe("Catalog not found");
        expect(await projectsNamed("Import legacy into foreign catalog")).toEqual([]);
    });

    it.each(["0", "-1", "1.5", "abc", "2147483648"])("rejects the catalog id %s", async (catalogId) => {
        const response = await importIntoCatalog(legacyExportFile("Import legacy invalid catalog id", null), catalogId);

        expect(response.statusCode, JSON.stringify(response.body)).toBe(400);
        expect(response.body.code).toBe("EINPUTVALIDATION");
        expect(response.body.validationErrors).toEqual(
            expect.arrayContaining([expect.stringMatching(/^Parameter catalogId must be an integer/)])
        );
        expect(await projectsNamed("Import legacy invalid catalog id")).toEqual([]);
    });
});

describe("name of a catalog an import creates", () => {
    it("adds the project name to a catalog name the user already has with other content, and reuses that catalog on later imports", async () => {
        const catalogName = `Taken ${Math.random()}`;
        const [existingCatalog] = await db
            .insert(catalogs)
            .values({ name: catalogName, language: LANGUAGES.EN })
            .returning();
        await db.insert(usersCatalogs).values({ userId, catalogId: existingCatalog!.id, role: USER_ROLES.OWNER });
        const file = fullFile("taken catalog name");
        file.project.name = "Project";
        file.catalog.name = catalogName;

        const projectIds = [
            await importSuccessfully(file),
            await importSuccessfully(file),
            await importSuccessfully(file),
        ];

        const created = await catalogsNamed(`${catalogName} (Project)`);
        expect(created).toHaveLength(1);
        for (const projectId of projectIds) {
            expect((await storedProject(projectId)).catalogId).toBe(created[0]!.id);
        }
    });

    it("reuses a catalog with the same contents and language whatever its name", async () => {
        const file = fullFile("same content other name");
        const firstProjectId = await importSuccessfully(file);
        const { catalogId } = await storedProject(firstProjectId);
        await db
            .update(catalogs)
            .set({ name: `Renamed ${Math.random()}` })
            .where(eq(catalogs.id, catalogId));

        const secondProjectId = await importSuccessfully(file);

        expect((await storedProject(secondProjectId)).catalogId).toBe(catalogId);
    });

    it("keeps a 255-character catalog name within 255 characters", async () => {
        const catalogName = `${Math.random()}`.padEnd(255, "x");
        const [existingCatalog] = await db
            .insert(catalogs)
            .values({ name: catalogName, language: LANGUAGES.EN })
            .returning();
        await db.insert(usersCatalogs).values({ userId, catalogId: existingCatalog!.id, role: USER_ROLES.OWNER });
        const file = fullFile("long catalog name");
        file.catalog.name = catalogName;

        const projectId = await importSuccessfully(file);

        const [createdCatalog] = await db
            .select()
            .from(catalogs)
            .where(eq(catalogs.id, (await storedProject(projectId)).catalogId));
        expect(createdCatalog!.name).toBe(importedCatalogName(catalogName, file.project.name));
        expect(createdCatalog!.name).toHaveLength(255);
    });

    /** Copies the entries of a catalog into a new catalog of the user with another name. */
    async function cloneCatalog(sourceId: number, name: string) {
        const [source] = await db.select().from(catalogs).where(eq(catalogs.id, sourceId));
        const [clone] = await db.insert(catalogs).values({ name, language: source!.language }).returning();
        await db.insert(usersCatalogs).values({ userId, catalogId: clone!.id, role: USER_ROLES.OWNER });
        for (const { id: _id, ...row } of await db
            .select()
            .from(catalogThreats)
            .where(eq(catalogThreats.catalogId, sourceId))) {
            await db.insert(catalogThreats).values({ ...row, catalogId: clone!.id });
        }
        for (const { id: _id, ...row } of await db
            .select()
            .from(catalogMeasures)
            .where(eq(catalogMeasures.catalogId, sourceId))) {
            await db.insert(catalogMeasures).values({ ...row, catalogId: clone!.id });
        }
        return clone!;
    }

    function importWithChosenCatalog(file: unknown, catalogId: number) {
        return authenticated(request(app).post(`/api/import?catalogId=${catalogId}`)).send(file as object);
    }

    async function emptyCatalogOfUser(language: LANGUAGES) {
        const [catalog] = await db
            .insert(catalogs)
            .values({ name: `Empty ${nextCatalogSuffix()}`, language })
            .returning();
        await db.insert(usersCatalogs).values({ userId, catalogId: catalog!.id, role: USER_ROLES.OWNER });
        return catalog!;
    }

    it("reuses the identical catalog with the file's name before a lower id", async () => {
        const file = fullFile("named twin");
        const firstId = (await storedProject(await importSuccessfully(file))).catalogId;
        const twin = await cloneCatalog(firstId, `Twin ${nextCatalogSuffix()}`);
        file.catalog.name = twin.name;

        const projectId = await importSuccessfully(file);

        expect(twin.id).toBeGreaterThan(firstId);
        expect((await storedProject(projectId)).catalogId).toBe(twin.id);
    });

    it("reuses the chosen catalog before a lower-id identical one", async () => {
        const file = fullFile("chosen twin");
        const firstId = (await storedProject(await importSuccessfully(file))).catalogId;
        const twin = await cloneCatalog(firstId, `Twin ${nextCatalogSuffix()}`);
        file.catalog.name = `Unrelated ${nextCatalogSuffix()}`;

        const response = await importWithChosenCatalog(file, twin.id);

        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
        const project = (await projectsNamed(file.project.name)).at(-1);
        expect(project!.catalogId).toBe(twin.id);
    });

    it("never reuses an empty catalog it was not given", async () => {
        const file = minimalFile("empty not given");
        file.catalog.threats = [];
        file.catalog.measures = [];
        const emptyCatalog = await emptyCatalogOfUser(file.catalog.language as LANGUAGES);

        const projectId = await importSuccessfully(file);

        const { catalogId } = await storedProject(projectId);
        expect(catalogId).toBeGreaterThan(emptyCatalog.id);
        expect((await catalogsNamed(file.catalog.name)).map((catalog) => catalog.id)).toEqual([catalogId]);
    });

    it("reuses an empty chosen catalog", async () => {
        const file = minimalFile("empty chosen");
        file.catalog.threats = [];
        file.catalog.measures = [];
        const emptyCatalog = await emptyCatalogOfUser(file.catalog.language as LANGUAGES);

        const response = await importWithChosenCatalog(file, emptyCatalog.id);

        expect(response.statusCode, JSON.stringify(response.body)).toBe(204);
        const [project] = await projectsNamed(file.project.name);
        expect(project!.catalogId).toBe(emptyCatalog.id);
    });

    it("keeps the file's catalog name when the user has no catalog of that name", async () => {
        const file = fullFile("free catalog name");

        const projectId = await importSuccessfully(file);

        const [createdCatalog] = await db
            .select()
            .from(catalogs)
            .where(eq(catalogs.id, (await storedProject(projectId)).catalogId));
        expect(createdCatalog!.name).toBe("Catalog free catalog name");
    });
});

describe("importedCatalogName", () => {
    it("adds a short project name in parentheses", () => {
        expect(importedCatalogName("Catalog", "Project")).toBe("Catalog (Project)");
    });

    it("cuts a 41-character project name to 40 characters ending in an ellipsis", () => {
        const projectName = "p".repeat(41);

        const name = importedCatalogName("Catalog", projectName);

        expect(name).toBe(`Catalog (${"p".repeat(39)}…)`);
        expect(name.slice("Catalog (".length, -1)).toHaveLength(40);
    });

    it("keeps a 40-character project name", () => {
        const projectName = "p".repeat(40);

        expect(importedCatalogName("Catalog", projectName)).toBe(`Catalog (${projectName})`);
    });

    it("cuts a 250-character catalog name so the whole name has exactly 255 characters", () => {
        const name = importedCatalogName("c".repeat(250), "Project");

        expect(name).toHaveLength(255);
        expect(name).toBe(`${"c".repeat(244)}… (Project)`);
    });
});

describe("import body size", () => {
    it("rejects a body above the configured project import limit as too large", async () => {
        const file = minimalFile("too large");
        file.project.description = "x".repeat((Number.parseInt(requestBodyLimits.projectImport, 10) + 1) * 1024 * 1024);

        const response = await importFile(file);

        expect(response.statusCode).toBe(413);
        expect(await projectsNamed("Import too large")).toEqual([]);
    });
});
