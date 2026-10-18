/**
 * Import numbers legacy files server-side; export keeps the legacy shape without any reference data.
 */
import request from "supertest";
import { eq } from "drizzle-orm";
import { app } from "#server.js";
import { db } from "#db/index.js";
import { projects } from "#db/schema.js";
import { getAssets, createAsset } from "#services/assets.service.js";
import { getMeasures } from "#services/measures.service.js";
import { getThreatsByProjectId } from "#services/threats.service.js";
import { findSystem } from "#services/system.service.js";
import VALID_TEST_PROJECT from "./testData/testData.json" with { type: "json" };

let cookies: string[];
let csrfToken: string;

beforeAll(async () => {
    const csrfRes = await request(app).get("/api/csrf-token");
    csrfToken = csrfRes.body.token;
    const setCookieHeader = csrfRes.headers["set-cookie"];
    cookies = setCookieHeader !== undefined ? [setCookieHeader] : [];
    cookies = [...cookies, "accessToken=fakeaccessToken"];
    expect(csrfRes.status).toBe(200);
});

// Loose view of the import file: tests reshape it freely, so typing it strictly adds nothing.
interface ImportRow {
    id: number;
    name: string;
    number?: number;
}
interface ImportBody {
    project: {
        name: string;
        nextAssetNumber?: number;
        nextThreatNumber?: number;
        nextMeasureNumber?: number;
        nextComponentNumber?: number;
    };
    assets: ImportRow[];
    measures: ImportRow[];
    threats: ImportRow[];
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
    for (const id of [2, 3]) {
        body.assets.push({ ...asset!, id, name: `asset ${id}` });
        body.measures.push({ ...measure!, id, name: `measure ${id}` });
        body.threats.push({ ...threat!, id, name: `threat ${id}` });
        body.system.data.components.push({ ...component!, id: `component-${id}`, name: `component ${id}` });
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
    threats: Record<string, unknown>[];
    system: { data: { components: Record<string, unknown>[] } };
}

async function importBody(body: ImportBody): Promise<number> {
    const res = await request(app).post("/api/import").send(body).set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
    expect(res.statusCode).toEqual(204);
    const project = await db.query.projects.findFirst({ where: eq(projects.name, body.project.name) });
    expect(project).toBeTruthy();
    return project!.id;
}

async function exportProject(projectId: number): Promise<ExportedProject> {
    const res = await request(app)
        .get("/api/export/" + projectId)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    expect(res.statusCode).toEqual(200);
    return res.body as ExportedProject;
}

const byNumber = <Type extends { number: number }>(items: Type[]) => [...items].sort((a, b) => a.number - b.number);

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
        body.project.nextThreatNumber = 900;
        body.project.nextMeasureNumber = 900;
        body.project.nextComponentNumber = 900;

        const projectId = await importBody(body);

        expect((await getAssets(projectId)).map((row) => row.number).sort()).toEqual([1, 2, 3]);
        expect((await getMeasures(projectId)).map((row) => row.number).sort()).toEqual([1, 2, 3]);
        expect((await getThreatsByProjectId(projectId)).map((row) => row.number).sort()).toEqual([1, 2, 3]);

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
        expect(Object.keys(exported.threats[0]!).sort()).toEqual(
            Object.keys(VALID_TEST_PROJECT.threats[0] ?? {}).sort()
        );
        expect(Object.keys(exported.measures[0]!).sort()).toEqual(
            Object.keys(VALID_TEST_PROJECT.measures[0] ?? {}).sort()
        );
        for (const counter of ["nextAssetNumber", "nextThreatNumber", "nextMeasureNumber", "nextComponentNumber"]) {
            expect(exported.project).not.toHaveProperty(counter);
        }
        expect(exported.system.data.components.length).toBe(3);
        for (const component of exported.system.data.components) {
            expect(component).not.toHaveProperty("number");
        }
    });
});
