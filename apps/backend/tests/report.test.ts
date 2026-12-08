/**
 * Module that defines tests for the report.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { db } from "#db/index.js";
import { getDefaultMeasureSet } from "#services/measure-sets.service.js";
import { assets, catalogs, measureImpacts, measures, threats, usersCatalogs } from "#db/schema.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { app } from "#server.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { CreateProjectRequest } from "#types/project.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import type { PointOfAttack, SystemData } from "#types/system.types.js";
import { updateSystem } from "#services/updateSystem.service.js";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";

const VALID_PROJECT: Omit<InstanceType<typeof CreateProjectRequest>, "catalogId"> = {
    name: "Project 1",
    description: "Des 1",
    confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
};

function makeSystemBody(componentNames: string[], description?: string) {
    return {
        data: {
            connections: [],
            pointsOfAttack: [],
            connectionPoints: [],
            annotations: [],
            lastAutoSaveDate: "2025-01-01T00:00:00.000Z",
            components: componentNames.map((name, index) => ({
                id: "comp-" + index,
                name,
                description,
                type: 0,
                x: 0,
                y: 0,
                gridX: 0,
                gridY: 0,
                width: 80,
                height: 80,
                selected: false,
                projectId: 0,
                symbol: "",
            })),
        },
        image: "",
    };
}

let projectId: number;
let catalogId: number;
let cookies: string[];
let csrfToken: string;

beforeAll(async () => {
    // Get CSRF token
    const csrfRes = await request(app).get("/api/csrf-token"); // Replace with your actual path
    csrfToken = csrfRes.body.token;

    const setCookieHeader = csrfRes.headers["set-cookie"];
    cookies = setCookieHeader !== undefined ? [setCookieHeader] : [];
    cookies = [...cookies, "accessToken=fakeaccessToken"];
    expect(csrfRes.status).toBe(200);
    csrfToken = csrfRes.body.token;
});

beforeEach(async () => {
    const catalog = (
        await db
            .insert(catalogs)
            .values({
                name: "Katalog 1",
                language: LANGUAGES.EN,
            })
            .returning()
    ).at(0);
    catalogId = catalog!.id;

    const authRes = await request(app).get("/api/auth/status").set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
    const userId = authRes.body.data.userId;

    await db.insert(usersCatalogs).values({
        userId,
        catalogId,
        role: USER_ROLES.OWNER,
    });

    const res = await request(app)
        .post("/api/projects")
        .send({ ...VALID_PROJECT, catalogId })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    projectId = res.body.id;
});

describe("report", () => {
    it("should generate a report", async () => {
        const res = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
    });

    it("should include a components array in the report", async () => {
        const res = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(Array.isArray(res.body.components)).toBe(true);
    });

    it("sorts components by name and tags them with sequential report ids", async () => {
        // Save a system whose components are intentionally out of alphabetical order.
        await request(app)
            .put("/api/projects/" + projectId + "/system")
            .send(makeSystemBody(["Zebra Service", "Alpha Service"]))
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        const res = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(res.statusCode).toEqual(200);
        expect(res.body.components.map((component: { name: string }) => component.name)).toEqual([
            "Alpha Service",
            "Zebra Service",
        ]);
        expect(res.body.components.map((component: { reportId: string }) => component.reportId)).toEqual([
            "C.1",
            "C.2",
        ]);
    });

    it("carries the component description through into the report", async () => {
        await request(app)
            .put("/api/projects/" + projectId + "/system")
            .send(makeSystemBody(["Only Component"], "A described component."))
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        const res = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(res.statusCode).toEqual(200);
        expect(res.body.components).toHaveLength(1);
        expect(res.body.components[0].description).toEqual("A described component.");
    });
});

const POINT_OF_ATTACK_TYPE = POINTS_OF_ATTACK.COMMUNICATION_INTERFACES;

// Catalogue threat affecting confidentiality and availability, so the asset's integrity
// rating is deliberately ignored by the damage calculation.
const CATALOG_THREAT = {
    name: "Catalog Threat 1",
    description: "Description 1",
    pointOfAttack: POINT_OF_ATTACK_TYPE,
    attacker: ATTACKERS.ADMINISTRATORS,
    probability: 2,
    confidentiality: true,
    integrity: false,
    availability: true,
};

function systemDataWithPointOfAttack(assetIds: number[]): SystemData {
    const pointOfAttack: PointOfAttack = {
        id: nanoid(),
        name: null,
        type: POINT_OF_ATTACK_TYPE,
        componentId: null,
        connectionId: null,
        projectId,
        connectionPointId: null,
        assets: assetIds,
    };
    return {
        connections: [],
        components: [],
        pointsOfAttack: [pointOfAttack],
        connectionPoints: [],
        lastAutoSaveDate: new Date().toISOString(),
    };
}

describe("report risk of out-of-scope threats", () => {
    // Exposing a point of attack that carries an asset makes updateSystem generate the generic
    // threat and its first threat, which is the threat the report renders.
    const seedThreatWithAsset = async () => {
        const catalogThreatResponse = await request(app)
            .post("/api/catalogs/" + catalogId + "/threats")
            .send(CATALOG_THREAT)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(catalogThreatResponse.statusCode).toEqual(200);

        const asset = (
            await db
                .insert(assets)
                .values({
                    name: "Asset 1",
                    description: "",
                    confidentiality: 4,
                    integrity: 5,
                    availability: 1,
                    confidentialityJustification: "",
                    integrityJustification: "",
                    availabilityJustification: "",
                    projectId,
                })
                .returning()
        ).at(0)!;

        await updateSystem(projectId, { data: systemDataWithPointOfAttack([asset.id]) });
    };

    const getReportThreat = async () => {
        const res = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(res.statusCode).toEqual(200);
        expect(res.body.threats).toHaveLength(1);

        return res.body.threats[0];
    };

    it("reports the net risk of an in-scope threat", async () => {
        await seedThreatWithAsset();

        const threat = await getReportThreat();

        // Probability 2, damage 4 (the asset's confidentiality; its integrity does not apply).
        expect(threat.risk).toEqual(8);
        expect(threat.netProbability).toEqual(2);
        expect(threat.netDamage).toEqual(4);
        expect(threat.netRisk).toEqual(8);
    });

    it("reports no net risk for a threat a user put out of scope, keeping the gross risk", async () => {
        await seedThreatWithAsset();
        await db.update(threats).set({ status: THREAT_STATUSES.OUTOFSCOPE }).where(eq(threats.projectId, projectId));

        const threat = await getReportThreat();

        expect(threat.netProbability).toEqual(0);
        expect(threat.netDamage).toEqual(0);
        expect(threat.netRisk).toEqual(0);
        expect(threat.probability).toEqual(2);
        expect(threat.damage).toEqual(4);
        expect(threat.risk).toEqual(8);
    });

    it("reports no net risk for an out-of-scope threat even when a measure lowers its probability", async () => {
        await seedThreatWithAsset();
        const [threat] = await db.select().from(threats).where(eq(threats.projectId, projectId));
        const measure = (
            await db
                .insert(measures)
                .values({
                    name: "Measure 1",
                    description: "",
                    projectId,
                    measureSetId: (await getDefaultMeasureSet(projectId)).id,
                })
                .returning()
        ).at(0)!;
        await db.insert(measureImpacts).values({
            description: "",
            setsOutOfScope: false,
            impactsProbability: true,
            probability: 1,
            impactsDamage: false,
            damage: null,
            threatId: threat!.id,
            measureId: measure.id,
        });

        // In scope, the measure lowers the net probability from 2 to 1: net risk 1 × 4.
        expect((await getReportThreat()).netRisk).toEqual(4);

        await db.update(threats).set({ status: THREAT_STATUSES.OUTOFSCOPE }).where(eq(threats.projectId, projectId));
        const outOfScopeThreat = await getReportThreat();

        expect(outOfScopeThreat.netProbability).toEqual(0);
        expect(outOfScopeThreat.netDamage).toEqual(0);
        expect(outOfScopeThreat.netRisk).toEqual(0);
        expect(outOfScopeThreat.risk).toEqual(8);
    });
});

describe("report assets of other projects", () => {
    const assetWithRating = (name: string, rating: number, assetProjectId: number) => ({
        name,
        description: "",
        confidentiality: rating,
        integrity: rating,
        availability: rating,
        confidentialityJustification: "",
        integrityJustification: "",
        availabilityJustification: "",
        projectId: assetProjectId,
    });

    it("should not use assets of another project in threats", async () => {
        const catalogThreatResponse = await request(app)
            .post("/api/catalogs/" + catalogId + "/threats")
            .send(CATALOG_THREAT)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(catalogThreatResponse.statusCode).toEqual(200);

        const otherProjectResponse = await request(app)
            .post("/api/projects")
            .send({ ...VALID_PROJECT, catalogId })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(otherProjectResponse.statusCode).toEqual(200);

        const [ownAsset, otherProjectAsset] = await db
            .insert(assets)
            .values([
                assetWithRating("Own asset", 1, projectId),
                assetWithRating("Other project's asset", 5, otherProjectResponse.body.id),
            ])
            .returning();

        await updateSystem(projectId, {
            data: systemDataWithPointOfAttack([ownAsset!.id, otherProjectAsset!.id]),
        });

        const response = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(200);
        expect(response.body.threats).toHaveLength(1);
        expect(response.body.threats[0].damage).toEqual(1);
        expect(response.body.threats[0].assets.map((asset: { id: number }) => asset.id)).toEqual([ownAsset!.id]);
    });
});

describe("report measure sets", () => {
    const systemUrl = () => `/api/projects/${projectId}/system`;

    const post = async (url: string, body: object) => {
        const res = await request(app).post(url).send(body).set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
        expect(res.statusCode, `POST ${url}`).toEqual(200);
        return res.body;
    };

    const getReport = async () => {
        const res = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        return res.body;
    };

    // Two sets ("Phase 1" after the default set) with measures Alpha and Beta in Phase 1 and Zeta in
    // the default set, all impacting the one seeded threat.
    const seedMeasuresInSets = async () => {
        await post("/api/catalogs/" + catalogId + "/threats", CATALOG_THREAT);
        const asset = (
            await db
                .insert(assets)
                .values({
                    name: "Asset 1",
                    description: "",
                    confidentiality: 4,
                    integrity: 5,
                    availability: 1,
                    confidentialityJustification: "",
                    integrityJustification: "",
                    availabilityJustification: "",
                    projectId,
                })
                .returning()
        ).at(0)!;
        await updateSystem(projectId, { data: systemDataWithPointOfAttack([asset.id]) });
        const [threat] = await db.select().from(threats).where(eq(threats.projectId, projectId));

        const defaultMeasureSet = await getDefaultMeasureSet(projectId);
        const phase1 = await post(`${systemUrl()}/measureSets`, { name: "Phase 1" });

        const createMeasure = async (name: string, measureSetId: number) => {
            const measure = await post(`${systemUrl()}/measures`, {
                name,
                description: "",
                catalogMeasureId: null,
                measureSetId,
            });
            await db.insert(measureImpacts).values({
                description: "",
                setsOutOfScope: false,
                impactsProbability: true,
                probability: 1,
                impactsDamage: false,
                damage: null,
                threatId: threat!.id,
                measureId: measure.id,
            });
            return measure;
        };
        await createMeasure("Zeta", defaultMeasureSet.id);
        await createMeasure("Beta", phase1.id);
        await createMeasure("Alpha", phase1.id);

        return { defaultMeasureSet, phase1 };
    };

    it("lists the measure sets of the project in set order", async () => {
        const { defaultMeasureSet, phase1 } = await seedMeasuresInSets();

        const report = await getReport();

        expect(report.measureSets).toHaveLength(2);
        expect(report.measureSets[0]).toMatchObject({ id: defaultMeasureSet.id, name: "Default", position: 0 });
        expect(report.measureSets[1]).toMatchObject({ id: phase1.id, name: "Phase 1", position: 1 });
    });

    it("tags every report measure with its measure set", async () => {
        const { defaultMeasureSet, phase1 } = await seedMeasuresInSets();

        const report = await getReport();

        const byName = Object.fromEntries(
            report.measures.map((measure: { name: string }) => [measure.name, measure] as const)
        );
        expect(byName["Zeta"]).toMatchObject({
            measureSetId: defaultMeasureSet.id,
            measureSetName: "Default",
            measureSetPosition: 0,
        });
        expect(byName["Alpha"]).toMatchObject({
            measureSetId: phase1.id,
            measureSetName: "Phase 1",
            measureSetPosition: 1,
        });
        expect(byName["Beta"]).toMatchObject({ measureSetId: phase1.id, measureSetName: "Phase 1" });
        for (const measure of report.measures) {
            expect(measure).not.toHaveProperty("scheduledAt");
        }
    });

    it("orders the measures of a threat by set position, then by name", async () => {
        await seedMeasuresInSets();

        const report = await getReport();

        expect(report.threats).toHaveLength(1);
        expect(report.threats[0].measures.map((measure: { name: string }) => measure.name)).toEqual([
            "Zeta",
            "Alpha",
            "Beta",
        ]);
        expect(report.threats[0].measures[0]).toMatchObject({ measureSetName: "Default", measureSetPosition: 0 });
        expect(report.threats[0].measures[1]).toMatchObject({ measureSetName: "Phase 1", measureSetPosition: 1 });
    });

    it("follows a reordering of the measure sets", async () => {
        const { defaultMeasureSet, phase1 } = await seedMeasuresInSets();
        const orderRes = await request(app)
            .put(`${systemUrl()}/measureSets/order`)
            .send({ measureSetIds: [phase1.id, defaultMeasureSet.id] })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(orderRes.statusCode).toEqual(200);

        const report = await getReport();

        expect(report.measureSets.map((measureSet: { name: string }) => measureSet.name)).toEqual([
            "Phase 1",
            "Default",
        ]);
        expect(report.threats[0].measures.map((measure: { name: string }) => measure.name)).toEqual([
            "Alpha",
            "Beta",
            "Zeta",
        ]);
    });

    it("reports the default measure set of a project without measures", async () => {
        const report = await getReport();

        expect(report.measureSets).toHaveLength(1);
        expect(report.measureSets[0]).toMatchObject({ name: "Default", position: 0, isDefault: true });
        expect(report.measures).toEqual([]);
    });
});
