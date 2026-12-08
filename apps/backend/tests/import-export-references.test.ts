/**
 * Import numbers legacy files server-side; export keeps the legacy shape without any reference data.
 */
import request from "supertest";
import { eq } from "drizzle-orm";
import { app } from "#server.js";
import { db } from "#db/index.js";
import { measures, projects } from "#db/schema.js";
import { getAssets, createAsset } from "#services/assets.service.js";
import { getMeasures } from "#services/measures.service.js";
import { getGenericThreatsByProjectId } from "#services/generic-threats.service.js";
import { getThreatsByProjectId } from "#services/threats.service.js";
import { findSystem } from "#services/system.service.js";
import VALID_TEST_PROJECT from "./testData/testData.json" with { type: "json" };

let cookies: string[];
let csrfToken: string;

beforeAll(async () => {
    const csrfResponse = await request(app).get("/api/csrf-token");
    csrfToken = csrfResponse.body.token;
    const setCookieHeader = csrfResponse.headers["set-cookie"];
    cookies = setCookieHeader !== undefined ? [setCookieHeader] : [];
    cookies = [...cookies, "accessToken=fakeaccessToken"];
    expect(csrfResponse.status).toBe(200);
});

// Loose view of the import file: tests reshape it freely, so typing it strictly adds nothing.
interface ImportRow {
    id: number;
    name: string;
    number?: number;
    pointOfAttackId?: string;
}
interface ImportBody {
    project: {
        name: string;
        nextAssetNumber?: number;
        nextThreatNumber?: number;
        nextGenericThreatNumber?: number;
        nextMeasureNumber?: number;
        nextComponentNumber?: number;
    };
    assets: ImportRow[];
    measures: ImportRow[];
    genericThreats: (ImportRow & { nextThreatNumber?: number })[];
    threats: (ImportRow & { genericThreatId: number })[];
    measureImpacts: unknown[];
    system: { data: { components: (Omit<ImportRow, "id"> & { id: string })[] } };
}

/** A copy of the test project with three assets, measures, threats and components, named uniquely. */
function buildBody(projectName: string): ImportBody {
    const body = structuredClone(VALID_TEST_PROJECT) as unknown as ImportBody;
    body.project.name = projectName;
    const [asset] = body.assets;
    const [measure] = body.measures;
    const [threat] = body.threats;
    const [component] = body.system.data.components;
    for (const sourceId of [2, 3]) {
        body.assets.push({ ...asset!, id: sourceId, name: `asset ${sourceId}` });
        body.measures.push({ ...measure!, id: sourceId, name: `measure ${sourceId}` });
        body.threats.push({ ...threat!, id: sourceId, name: `threat ${sourceId}` });
        body.system.data.components.push({ ...component!, id: `component-${sourceId}`, name: `component ${sourceId}` });
    }
    asset!.name = "asset 1";
    measure!.name = "measure 1";
    threat!.name = "threat 1";
    return body;
}

interface ExportedProject {
    project: Record<string, unknown>;
    assets: Record<string, unknown>[];
    measures: Record<string, unknown>[];
    genericThreats: Record<string, unknown>[];
    threats: Record<string, unknown>[];
    system: { data: { components: Record<string, unknown>[] } };
}

function postImport(body: ImportBody) {
    return request(app).post("/api/import").send(body).set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
}

async function importBody(body: ImportBody): Promise<number> {
    const response = await postImport(body);
    expect(response.statusCode).toEqual(204);
    const project = await db.query.projects.findFirst({ where: eq(projects.name, body.project.name) });
    expect(project).toBeTruthy();
    return project!.id;
}

async function exportProject(projectId: number): Promise<ExportedProject> {
    const response = await request(app)
        .get("/api/export/" + projectId)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    expect(response.statusCode).toEqual(200);
    return response.body as ExportedProject;
}

/** Replaces the file's generic threats with ones of old ids 20 then 10, and gives threats 7, 3 (of 10) and 5 (of 20). */
function useTwoGenericThreats(body: ImportBody): void {
    const [genericThreat] = body.genericThreats;
    const [threat] = body.threats;
    body.genericThreats = [
        { ...genericThreat!, id: 20, name: "generic 20" },
        { ...genericThreat!, id: 10, name: "generic 10", pointOfAttackId: "other-point-of-attack" },
    ];
    body.threats = [
        { ...threat!, id: 7, name: "threat 7", genericThreatId: 10 },
        { ...threat!, id: 5, name: "threat 5", genericThreatId: 20 },
        { ...threat!, id: 3, name: "threat 3", genericThreatId: 10 },
    ];
    body.measureImpacts = [];
}

const byNumber = <Type extends { number: number }>(items: Type[]) =>
    [...items].sort((first, second) => first.number - second.number);

describe("legacy import numbering", () => {
    it("numbers imported assets, measures and threats in order of their old ids", async () => {
        const body = buildBody("references-order");
        body.assets.reverse();
        body.measures.reverse();
        body.threats.reverse();

        const projectId = await importBody(body);

        expect(byNumber(await getAssets(projectId)).map((row) => [row.number, row.name])).toEqual([
            [1, "asset 1"],
            [2, "asset 2"],
            [3, "asset 3"],
        ]);
        expect(byNumber(await getMeasures(projectId)).map((row) => [row.number, row.name])).toEqual([
            [1, "measure 1"],
            [2, "measure 2"],
            [3, "measure 3"],
        ]);
        expect(byNumber(await getThreatsByProjectId(projectId)).map((row) => [row.number, row.name])).toEqual([
            [1, "threat 1"],
            [2, "threat 2"],
            [3, "threat 3"],
        ]);
    });

    it("ignores numbers and counters in the import file", async () => {
        const body = buildBody("references-ignored");
        for (const row of [...body.assets, ...body.measures, ...body.threats, ...body.system.data.components]) {
            row.number = 50;
        }
        body.project.nextAssetNumber = 900;
        body.project.nextGenericThreatNumber = 900;
        body.project.nextMeasureNumber = 900;
        body.project.nextComponentNumber = 900;

        const projectId = await importBody(body);

        expect((await getAssets(projectId)).map((row) => row.number).sort()).toEqual([1, 2, 3]);
        expect((await getMeasures(projectId)).map((row) => row.number).sort()).toEqual([1, 2, 3]);
        expect((await getThreatsByProjectId(projectId)).map((row) => row.number).sort()).toEqual([1, 2, 3]);
        const genericThreatCount = (await getGenericThreatsByProjectId(projectId)).length;
        expect(
            (await getGenericThreatsByProjectId(projectId))
                .map((row) => row.number)
                .sort((first, second) => first - second)
        ).toEqual(Array.from({ length: genericThreatCount }, (_, index) => index + 1));

        const extraAsset = await createAsset({
            name: "extra",
            description: "",
            confidentiality: 1,
            integrity: 1,
            availability: 1,
            confidentialityJustification: "",
            integrityJustification: "",
            availabilityJustification: "",
            projectId,
        });
        expect(extraAsset.number).toBe(4);
    });

    it("numbers imported generic threats by old id", async () => {
        const body = buildBody("references-generic-order");
        useTwoGenericThreats(body);

        const projectId = await importBody(body);

        const rows = await getGenericThreatsByProjectId(projectId);
        expect(byNumber(rows).map((row) => [row.number, row.name])).toEqual([
            [1, "generic 10"],
            [2, "generic 20"],
        ]);
    });

    it("numbers imported threats per generic threat by old id", async () => {
        const body = buildBody("references-threat-order");
        useTwoGenericThreats(body);

        const projectId = await importBody(body);

        const genericThreats = await getGenericThreatsByProjectId(projectId);
        const idByName = new Map(genericThreats.map((row) => [row.name, row.id]));
        const threats = await getThreatsByProjectId(projectId);
        const numbersOf = (genericThreatName: string) =>
            byNumber(threats.filter((row) => row.genericThreatId === idByName.get(genericThreatName))).map((row) => [
                row.number,
                row.name,
            ]);
        expect(numbersOf("generic 10")).toEqual([
            [1, "threat 3"],
            [2, "threat 7"],
        ]);
        expect(numbersOf("generic 20")).toEqual([[1, "threat 5"]]);
    });

    it("ignores number and nextThreatNumber in the file", async () => {
        const body = buildBody("references-generic-ignored");
        useTwoGenericThreats(body);
        for (const genericThreat of body.genericThreats) {
            genericThreat.number = 99;
            genericThreat.nextThreatNumber = 99;
        }
        body.project.nextGenericThreatNumber = 99;

        const projectId = await importBody(body);

        const rows = await getGenericThreatsByProjectId(projectId);
        expect(byNumber(rows).map((row) => row.number)).toEqual([1, 2]);
        const counters = new Map(rows.map((row) => [row.name, row.nextThreatNumber]));
        expect(counters.get("generic 10")).toBe(3);
        expect(counters.get("generic 20")).toBe(2);
        const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
        expect(project!.nextGenericThreatNumber).toBe(3);
    });

    it("numbers imported components in system order", async () => {
        const body = buildBody("references-components");
        body.system.data.components.forEach((component) => (component.number = 77));

        const projectId = await importBody(body);

        const system = await findSystem(projectId);
        const components = (system!.data!.components ?? []) as unknown as { name: string; number: number }[];
        expect(components.map((component) => [component.number, component.name])).toEqual([
            [1, "Database"],
            [2, "component 2"],
            [3, "component 3"],
        ]);
        const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
        expect(project!.nextComponentNumber).toBe(4);
    });
});

describe("import with unsafe component ids", () => {
    it("rejects an import whose system has two components with the same id", async () => {
        const body = buildBody("references-duplicate-component");
        body.system.data.components.push({ ...body.system.data.components[0]! });

        const response = await request(app)
            .post("/api/import")
            .send(body)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(400);
        // Counting all projects would race with other test files; the unique name pins this import.
        expect(await db.query.projects.findFirst({ where: eq(projects.name, body.project.name) })).toBeUndefined();
    });
});

describe("export strips references", () => {
    it("exports no reference fields", async () => {
        const projectId = await importBody(buildBody("references-export"));

        const exported = await exportProject(projectId);

        const assetKeys = [
            "id",
            "name",
            "description",
            "confidentiality",
            "integrity",
            "availability",
            "confidentialityJustification",
            "integrityJustification",
            "availabilityJustification",
            "createdAt",
            "updatedAt",
            "projectId",
        ].sort();
        expect(Object.keys(exported.assets[0]!).sort()).toEqual(assetKeys);
        expect(Object.keys(exported.threats[0]!)).not.toContain("number");
        expect(Object.keys(exported.measures[0]!)).not.toContain("number");
        expect(Object.keys(exported.genericThreats[0]!).sort()).toEqual(
            Object.keys(VALID_TEST_PROJECT.genericThreats[0] ?? {}).sort()
        );
        expect(Object.keys(exported.threats[0]!).sort()).toEqual(
            Object.keys(VALID_TEST_PROJECT.threats[0] ?? {}).sort()
        );
        expect(Object.keys(exported.measures[0]!).sort()).toEqual(
            Object.keys(VALID_TEST_PROJECT.measures[0] ?? {}).sort()
        );
        for (const counter of [
            "nextAssetNumber",
            "nextThreatNumber",
            "nextGenericThreatNumber",
            "nextMeasureNumber",
            "nextComponentNumber",
        ]) {
            expect(exported.project).not.toHaveProperty(counter);
        }
        expect(exported.system.data.components.length).toBe(3);
        for (const component of exported.system.data.components) {
            expect(component).not.toHaveProperty("number");
        }
    });
});

describe("import with batched inserts", () => {
    it("imports a project without measures, threats and measure impacts", async () => {
        const body = buildBody("empty import");
        body.measures = [];
        body.genericThreats = [];
        body.threats = [];
        body.measureImpacts = [];

        const response = await postImport(body);

        expect(response.statusCode).toBe(204);
        const [project] = await db.select().from(projects).where(eq(projects.name, "empty import"));
        expect(await db.select().from(measures).where(eq(measures.projectId, project!.id))).toEqual([]);
    });

    it("leaves nothing behind when a threat in the file cannot be inserted", async () => {
        const body = buildBody("broken import");
        body.threats[1]!.genericThreatId = 999_999;

        const response = await postImport(body);

        expect(response.statusCode).toBeGreaterThanOrEqual(400);
        expect(await db.select().from(projects).where(eq(projects.name, "broken import"))).toEqual([]);
    });
});
