/**
 * Round-trip fidelity tests for import/export: they assert the actual data survives, not just the
 * HTTP status. import.test.ts/export.test.ts only check status codes, so generic threats, threats and
 * measure-impact links going through import were previously unverified.
 */
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "#server.js";
import { db } from "#db/index.js";
import { threats, genericThreats, projects } from "#db/schema.js";
import { getGenericThreatsWithExtendedThreats } from "#services/generic-threats.service.js";
import { eq } from "drizzle-orm";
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

interface ThreatRow {
    id: number;
    genericThreatId?: number;
    name: string;
    description: string;
    status?: string;
    confidentiality?: boolean;
    integrity?: boolean;
    availability?: boolean;
    probability?: number;
    attacker: string;
    pointOfAttack: string;
    pointOfAttackId: string;
}
interface MeasureRow {
    id: number;
    name: string;
    measureSetId: number;
}
interface MeasureSetRow {
    id: number;
    name: string;
    description: string;
    position: number;
    isDefault: boolean;
}
interface MeasureImpactRow {
    id: number;
    threatId: number;
    measureId: number;
    probability: number;
    damage: number;
    impactsProbability: boolean;
    impactsDamage: boolean;
    setsOutOfScope: boolean;
}
// Only the fields the tests read; the runtime object carries the full export (structuredClone keeps
// everything, so re-import still gets a complete body).
interface ExportBody {
    project: { id: number; name: string };
    genericThreats: ThreatRow[];
    threats: ThreatRow[];
    measureSets: MeasureSetRow[];
    measures: MeasureRow[];
    measureImpacts: MeasureImpactRow[];
}

async function importProject(body: ExportBody): Promise<void> {
    const res = await request(app).post("/api/import").send(body).set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
    expect(res.statusCode).toEqual(204);
}

async function exportByName(name: string): Promise<ExportBody> {
    const project = await db.query.projects.findFirst({ where: eq(projects.name, name) });
    expect(project, `imported project "${name}" should exist`).toBeTruthy();
    const res = await request(app)
        .get("/api/export/" + project!.id)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    expect(res.statusCode).toEqual(200);
    return res.body as ExportBody;
}

// Identity of a threat, stripped of the fields that legitimately change across import (surrogate
// ids, remapped foreign keys, timestamps).
const normalizeGenericThreat = (genericThreat: ThreatRow) => ({
    name: genericThreat.name,
    description: genericThreat.description,
    attacker: genericThreat.attacker,
    pointOfAttack: genericThreat.pointOfAttack,
    pointOfAttackId: genericThreat.pointOfAttackId,
});

const normalizeThreat = (threat: ThreatRow) => ({
    name: threat.name,
    description: threat.description,
    status: threat.status,
    confidentiality: threat.confidentiality,
    integrity: threat.integrity,
    availability: threat.availability,
    probability: threat.probability,
    attacker: threat.attacker,
    pointOfAttack: threat.pointOfAttack,
    pointOfAttackId: threat.pointOfAttackId,
});

// A measure impact keyed by the *names* it links rather than the remapped ids, so the same link is
// comparable across two imports.
const resolveImpactLinks = (exported: ExportBody) => {
    const threatById = new Map(exported.threats.map((threat) => [threat.id, threat]));
    const measureById = new Map(exported.measures.map((measure) => [measure.id, measure]));
    return exported.measureImpacts
        .map((measureImpact) => ({
            threatName: threatById.get(measureImpact.threatId)?.name,
            measureName: measureById.get(measureImpact.measureId)?.name,
            probability: measureImpact.probability,
            damage: measureImpact.damage,
            impactsProbability: measureImpact.impactsProbability,
            impactsDamage: measureImpact.impactsDamage,
            setsOutOfScope: measureImpact.setsOutOfScope,
        }))
        .sort((a, b) => `${a.threatName}${a.measureName}`.localeCompare(`${b.threatName}${b.measureName}`));
};

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

describe("import/export round-trip fidelity", () => {
    const SOURCE_NAME = "roundtrip-source";
    const COPY_NAME = "roundtrip-copy";

    it("import persists generic threats, threats and their measure-impact links", async () => {
        const body = structuredClone(VALID_TEST_PROJECT) as unknown as ExportBody;
        body.project.name = SOURCE_NAME;
        await importProject(body);

        const exported = await exportByName(SOURCE_NAME);

        // Generic threat + threat actually landed.
        expect(exported.genericThreats).toHaveLength(VALID_TEST_PROJECT.genericThreats.length);
        expect(exported.threats).toHaveLength(VALID_TEST_PROJECT.threats.length);

        const threat = exported.threats[0]!;
        expect(threat.name).toBe("Test");
        expect(threat.status).toBe("new");
        expect(threat.confidentiality).toBe(true);
        expect(threat.integrity).toBe(false);
        expect(threat.availability).toBe(false);
        expect(threat.probability).toBe(1);

        // Threat hangs off a generic threat that exists in the same project.
        expect(exported.genericThreats.some((genericThreat) => genericThreat.id === threat.genericThreatId)).toBe(true);

        // The measure impact still connects the imported threat and measure after id remapping.
        expect(exported.measureImpacts).toHaveLength(1);
        const impact = exported.measureImpacts[0]!;
        expect(exported.threats.some((exportedThreat) => exportedThreat.id === impact.threatId)).toBe(true);
        expect(exported.measures.some((measure) => measure.id === impact.measureId)).toBe(true);
        expect(impact.impactsProbability).toBe(true);
        expect(impact.impactsDamage).toBe(true);
        expect(impact.setsOutOfScope).toBe(false);
    });

    it("imports every threat when a generic threat has multiple threats", async () => {
        const NAME = "multi-threat-source";
        const body = structuredClone(VALID_TEST_PROJECT) as unknown as ExportBody;
        body.project.name = NAME;
        const second = structuredClone(body.threats[0]!);
        second.id = 987654;
        second.name = "Second Threat";
        body.threats.push(second);

        await importProject(body);

        const project = await db.query.projects.findFirst({ where: eq(projects.name, NAME) });
        expect(project).toBeTruthy();

        // Ground truth: both threats are actually in the DB, under a single generic threat.
        const dbThreats = await db.query.threats.findMany({
            where: eq(threats.projectId, project!.id),
        });
        const dbGenericThreats = await db.query.genericThreats.findMany({
            where: eq(genericThreats.projectId, project!.id),
        });
        expect(dbGenericThreats).toHaveLength(1);
        expect(dbThreats).toHaveLength(2);
        expect(new Set(dbThreats.map((threat) => threat.genericThreatId))).toEqual(new Set([dbGenericThreats[0]!.id]));

        // Export reflects both threats too.
        const exported = await exportByName(NAME);
        expect(exported.threats).toHaveLength(2);

        // The display path (threats page + report both consume this) returns both threats.
        const grouped = await getGenericThreatsWithExtendedThreats(project!.id);
        expect(grouped).toHaveLength(1);
        expect(grouped[0]!.threats).toHaveLength(2);

        // And the HTTP endpoint the threats page actually calls returns both threats.
        const endpointRes = await request(app)
            .get(`/api/projects/${project!.id}/system/threats/generic`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(endpointRes.statusCode).toEqual(200);
        expect(endpointRes.body).toHaveLength(1);
        expect(endpointRes.body[0].threats).toHaveLength(2);
    });

    it("export -> import -> export preserves threats and measure-impact links", async () => {
        const first = await exportByName(SOURCE_NAME);

        const reimport = structuredClone(first);
        reimport.project.name = COPY_NAME;
        await importProject(reimport);

        const second = await exportByName(COPY_NAME);

        expect(second.genericThreats.map(normalizeGenericThreat).sort(byName)).toEqual(
            first.genericThreats.map(normalizeGenericThreat).sort(byName)
        );
        expect(second.threats.map(normalizeThreat).sort(byName)).toEqual(
            first.threats.map(normalizeThreat).sort(byName)
        );
        expect(resolveImpactLinks(second)).toEqual(resolveImpactLinks(first));
    });
});

const orderedSetNames = (exported: ExportBody) =>
    [...exported.measureSets]
        .sort((a, b) => a.position - b.position || a.id - b.id)
        .map((measureSet) => measureSet.name);

const descriptionBySetName = (exported: ExportBody) =>
    Object.fromEntries(exported.measureSets.map((measureSet) => [measureSet.name, measureSet.description]));

// Name of the set each measure sits in, keyed by measure name, so the assignment is comparable
// across two imports despite remapped ids.
const setNameByMeasureName = (exported: ExportBody) => {
    const setById = new Map(exported.measureSets.map((measureSet) => [measureSet.id, measureSet.name]));
    return Object.fromEntries(exported.measures.map((measure) => [measure.name, setById.get(measure.measureSetId)]));
};

async function apiRequest(method: "post" | "put", url: string, body: object) {
    const res = await request(app)[method](url).send(body).set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
    expect(res.statusCode, `${method.toUpperCase()} ${url}`).toEqual(200);
    return res.body;
}

describe("import/export round-trip of measure sets", () => {
    const SOURCE_NAME = "measure-sets-source";
    const COPY_NAME = "measure-sets-copy";

    it("exports the measure sets together with the measure assignment", async () => {
        const body = structuredClone(VALID_TEST_PROJECT) as unknown as ExportBody;
        body.project.name = SOURCE_NAME;
        await importProject(body);

        const source = await exportByName(SOURCE_NAME);
        const systemUrl = `/api/projects/${source.project.id}/system`;

        // The fixture is a v4 export, so its scheduled measure already became a "2025-03-20" set next to
        // the default set. Shape the project further: rename the default set, add two sets, and
        // reorder so the default set ends up last.
        expect(orderedSetNames(source)).toEqual(["Default", "2025-03-20"]);
        const defaultSet = source.measureSets.find((measureSet) => measureSet.isDefault)!;
        const dateSet = source.measureSets.find((measureSet) => !measureSet.isDefault)!;
        await apiRequest("put", `${systemUrl}/measureSets/${defaultSet.id}`, {
            name: "Backlog",
            description: "Not yet planned",
        });
        const phase1 = await apiRequest("post", `${systemUrl}/measureSets`, {
            name: "Phase 1",
            description: "Roll-out to all teams",
        });
        const phase2 = await apiRequest("post", `${systemUrl}/measureSets`, { name: "Phase 2" });
        await apiRequest("put", `${systemUrl}/measureSets/order`, {
            measureSetIds: [phase2.id, phase1.id, dateSet.id, defaultSet.id],
        });
        await apiRequest("post", `${systemUrl}/measures`, {
            name: "In phase 1",
            description: "assigned to Phase 1",
            catalogMeasureId: null,
            measureSetId: phase1.id,
        });
        await apiRequest("post", `${systemUrl}/measures`, {
            name: "In phase 2",
            description: "assigned to Phase 2",
            catalogMeasureId: null,
            measureSetId: phase2.id,
        });

        const exported = await exportByName(SOURCE_NAME);

        expect(orderedSetNames(exported)).toEqual(["Phase 2", "Phase 1", "2025-03-20", "Backlog"]);
        expect(exported.measureSets.filter((measureSet) => measureSet.isDefault)).toHaveLength(1);
        expect(exported.measureSets.find((measureSet) => measureSet.isDefault)!.name).toBe("Backlog");
        expect(setNameByMeasureName(exported)).toMatchObject({
            "Test measure": "2025-03-20",
            "In phase 1": "Phase 1",
            "In phase 2": "Phase 2",
        });
        expect(descriptionBySetName(exported)).toEqual({
            Backlog: "Not yet planned",
            "Phase 1": "Roll-out to all teams",
            "Phase 2": "",
            "2025-03-20": "",
        });
    });

    it("export -> import -> export preserves set names, descriptions, order, default flag and assignments", async () => {
        const first = await exportByName(SOURCE_NAME);

        const reimport = structuredClone(first);
        reimport.project.name = COPY_NAME;
        await importProject(reimport);

        const second = await exportByName(COPY_NAME);

        expect(orderedSetNames(second)).toEqual(orderedSetNames(first));
        expect(descriptionBySetName(second)).toEqual(descriptionBySetName(first));
        expect(descriptionBySetName(second)).toMatchObject({
            Backlog: "Not yet planned",
            "Phase 1": "Roll-out to all teams",
        });
        expect(setNameByMeasureName(second)).toEqual(setNameByMeasureName(first));

        // Exactly one default set, and it is the renamed one - the import reuses the project's own
        // default set instead of adding a second one.
        expect(second.measureSets).toHaveLength(first.measureSets.length);
        const defaultSets = second.measureSets.filter((measureSet) => measureSet.isDefault);
        expect(defaultSets).toHaveLength(1);
        expect(defaultSets[0]!.name).toBe("Backlog");

        // The copy owns its sets: nothing points back into the source project.
        const sourceSetIds = new Set(first.measureSets.map((measureSet) => measureSet.id));
        expect(second.measureSets.some((measureSet) => sourceSetIds.has(measureSet.id))).toBe(false);
    });

    it("imports measure sets that carry no description as sets with an empty one", async () => {
        const NAME = "measure-sets-no-description";
        const body = structuredClone(await exportByName(SOURCE_NAME));
        body.project.name = NAME;
        // An export written before sets had a description. The default set is folded into the
        // project's own default set, the others are inserted - both paths must fall back to "".
        for (const measureSet of body.measureSets) {
            delete (measureSet as Partial<MeasureSetRow>).description;
        }

        await importProject(body);

        const exported = await exportByName(NAME);
        expect(orderedSetNames(exported)).toEqual(["Phase 2", "Phase 1", "2025-03-20", "Backlog"]);
        expect(descriptionBySetName(exported)).toEqual({
            Backlog: "",
            "Phase 1": "",
            "Phase 2": "",
            "2025-03-20": "",
        });
    });

    it("puts measures without a usable measure set into the default set", async () => {
        const NAME = "measure-sets-fallback";
        const body = structuredClone(VALID_TEST_PROJECT) as unknown as ExportBody;
        body.project.name = NAME;
        // A current-version export whose measures reference a set that is not part of the export.
        const current = body as unknown as { datamodelVersion: number; measureSets: unknown[] };
        current.datamodelVersion = 5;
        current.measureSets = [];
        for (const measure of body.measures) {
            measure.measureSetId = 987654;
        }

        await importProject(body);

        const exported = await exportByName(NAME);
        const defaultSet = exported.measureSets.find((measureSet) => measureSet.isDefault)!;
        expect(exported.measureSets).toHaveLength(1);
        expect(exported.measures.length).toBeGreaterThan(0);
        for (const measure of exported.measures) {
            expect(measure.measureSetId).toBe(defaultSet.id);
        }
    });
});

describe("import upgrades legacy exports", () => {
    it("imports a v4 export by turning scheduled dates into measure sets", async () => {
        const NAME = "legacy-v4-source";
        const body = structuredClone(VALID_TEST_PROJECT) as unknown as ExportBody & {
            datamodelVersion: number;
            measures: Record<string, unknown>[];
        };
        body.project.name = NAME;
        body.datamodelVersion = 4;
        const [original] = body.measures;
        // The fixture is a v4 export: one measure scheduled on 2025-03-20. Add an earlier day and a
        // second measure on the same day as the original.
        body.measures.push(
            { ...original, id: 2, name: "Earlier measure", scheduledAt: "2025-01-05T08:00:00.000Z" },
            { ...original, id: 3, name: "Same day measure", scheduledAt: "2025-03-20T17:45:00.000Z" }
        );

        await importProject(body);

        const exported = await exportByName(NAME);
        expect(orderedSetNames(exported)).toEqual(["Default", "2025-01-05", "2025-03-20"]);
        expect(exported.measureSets.find((measureSet) => measureSet.isDefault)!.name).toBe("Default");
        expect(descriptionBySetName(exported)).toEqual({ Default: "", "2025-01-05": "", "2025-03-20": "" });
        expect(setNameByMeasureName(exported)).toEqual({
            "Test measure": "2025-03-20",
            "Earlier measure": "2025-01-05",
            "Same day measure": "2025-03-20",
        });
        for (const measure of exported.measures) {
            expect(measure).not.toHaveProperty("scheduledAt");
        }
    });

    it("imports a v3 flat-threat export by rebuilding generic threats + threats", async () => {
        const NAME = "legacy-v3-source";

        // Down-convert the current fixture to the old flat shape the shim must accept: a single
        // `threats` array carrying catalogThreatId + doneEditing, and no `genericThreats`.
        const genericThreatById = new Map(
            VALID_TEST_PROJECT.genericThreats.map((genericThreat) => [genericThreat.id, genericThreat])
        );
        const flatThreats = VALID_TEST_PROJECT.threats.map((threat) => ({
            id: threat.id,
            pointOfAttackId: threat.pointOfAttackId,
            name: threat.name,
            description: threat.description,
            pointOfAttack: threat.pointOfAttack,
            attacker: threat.attacker,
            probability: threat.probability,
            confidentiality: threat.confidentiality,
            integrity: threat.integrity,
            availability: threat.availability,
            doneEditing: threat.status === "finalized",
            catalogThreatId: genericThreatById.get(threat.genericThreatId)!.catalogThreatId,
            projectId: threat.projectId,
        }));

        const body = structuredClone(VALID_TEST_PROJECT) as unknown as {
            datamodelVersion: number;
            project: { name: string };
            threats: unknown;
            genericThreats?: unknown;
        };
        body.datamodelVersion = 3;
        body.threats = flatThreats;
        delete body.genericThreats;
        body.project.name = NAME;

        await importProject(body as unknown as ExportBody);

        const project = await db.query.projects.findFirst({ where: eq(projects.name, NAME) });
        expect(project).toBeTruthy();

        const dbGenericThreats = await db.query.genericThreats.findMany({
            where: eq(genericThreats.projectId, project!.id),
        });
        const dbThreats = await db.query.threats.findMany({ where: eq(threats.projectId, project!.id) });
        // One generic per (catalogThreatId, pointOfAttackId); one threat per flat threat.
        expect(dbGenericThreats).toHaveLength(VALID_TEST_PROJECT.genericThreats.length);
        expect(dbThreats).toHaveLength(VALID_TEST_PROJECT.threats.length);
        expect(new Set(dbThreats.map((threat) => threat.genericThreatId))).toEqual(
            new Set(dbGenericThreats.map((genericThreat) => genericThreat.id))
        );

        const exported = await exportByName(NAME);
        const threat = exported.threats[0]!;
        expect(threat.name).toBe("Test");
        expect(threat.status).toBe("new"); // derived from doneEditing = false
        expect(exported.genericThreats.some((genericThreat) => genericThreat.id === threat.genericThreatId)).toBe(true);
        // The measure impact still links through the flat -> threat id mapping.
        expect(exported.measureImpacts).toHaveLength(1);
        expect(
            exported.threats.some((exportedThreat) => exportedThreat.id === exported.measureImpacts[0]!.threatId)
        ).toBe(true);
    });
});
