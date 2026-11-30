/**
 * Module that defines tests for the report.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { db } from "#db/index.js";
import {
    assets,
    catalogs,
    genericThreats,
    measureImpacts,
    measures,
    systems,
    threats,
    usersCatalogs,
} from "#db/schema.js";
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
import { and, eq } from "drizzle-orm";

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

const hasReportIdKey = (value: unknown): boolean => {
    if (Array.isArray(value)) {
        return value.some(hasReportIdKey);
    }
    if (value !== null && typeof value === "object") {
        return Object.entries(value).some(([key, nested]) => /reportid/i.test(key) || hasReportIdKey(nested));
    }
    return false;
};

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

    it("sorts components by name and carries their numbers", async () => {
        // Save a system whose components are intentionally out of alphabetical order.
        await request(app)
            .put("/api/projects/" + projectId + "/system")
            .send(makeSystemBody(["Zebra Service", "Alpha Service"]))
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        const response = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(200);
        expect(response.body.components.map((component: { name: string }) => component.name)).toEqual([
            "Alpha Service",
            "Zebra Service",
        ]);
        const numbers = response.body.components.map((component: { number: number }) => component.number);
        expect(numbers).toHaveLength(2);
        expect(numbers.every((number: unknown) => typeof number === "number")).toBe(true);
        expect(new Set(numbers).size).toBe(2);
        expect(hasReportIdKey(response.body)).toBe(false);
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
                    number: 100,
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

        return asset;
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
                .values({ number: 101, name: "Measure 1", description: "", scheduledAt: "2025-01-01", projectId })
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

    it("leaves out a threat's asset that no longer exists", async () => {
        const existingAsset = await seedThreatWithAsset();
        // Deleting an asset leaves its id in the stored diagram, which updateSystem would otherwise strip.
        const [system] = await db.select().from(systems).where(eq(systems.projectId, projectId));
        const [pointOfAttack] = system!.data!.pointsOfAttack!;
        await db
            .update(systems)
            .set({
                data: {
                    ...system!.data!,
                    pointsOfAttack: [{ ...pointOfAttack!, assets: [existingAsset.id, 999_999] }],
                },
            })
            .where(eq(systems.projectId, projectId));

        const reportThreat = await getReportThreat();

        expect(reportThreat.assets).toEqual([
            { id: existingAsset.id, name: existingAsset.name, number: existingAsset.number },
        ]);
    });

    it("carries reference numbers on the nested rows and measure impacts", async () => {
        await seedThreatWithAsset();
        const [threat] = await db.select().from(threats).where(eq(threats.projectId, projectId));
        const measure = (
            await db
                .insert(measures)
                .values({ number: 101, name: "Measure 1", description: "", scheduledAt: "2025-01-01", projectId })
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

        const response = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(200);
        expect(response.body.threats[0].assets[0].number).toEqual(100);
        expect(response.body.threats[0].measures[0].number).toEqual(101);
        expect(response.body.measures[0].threats[0].number).toEqual(threat!.number);
        expect(response.body.measureImpacts[0].measureNumber).toEqual(101);
        expect(response.body.measureImpacts[0]).toMatchObject({
            measureNumber: 101,
            threat: { genericThreatNumber: response.body.threats[0].genericThreatNumber, number: threat!.number },
        });
        expect(response.body.measureImpacts[0]).not.toHaveProperty("threatNumber");
        expect(response.body.measures[0].threats[0].genericThreatNumber).toEqual(
            response.body.threats[0].genericThreatNumber
        );
        expect(response.body.threatGroups[0].number).toEqual(response.body.threats[0].genericThreatNumber);
        expect(response.body.threats[0].componentNumber).toBeNull();
        expect(hasReportIdKey(response.body)).toBe(false);
    });

    it("keeps net-risk order with references out of numeric order", async () => {
        const lowRiskCatalogThreat = await request(app)
            .post("/api/catalogs/" + catalogId + "/threats")
            .send({ ...CATALOG_THREAT, name: "Low Risk Threat", probability: 1 })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(lowRiskCatalogThreat.statusCode).toEqual(200);
        const highRiskCatalogThreat = await request(app)
            .post("/api/catalogs/" + catalogId + "/threats")
            .send({ ...CATALOG_THREAT, name: "High Risk Threat", probability: 3 })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(highRiskCatalogThreat.statusCode).toEqual(200);

        const [asset] = await db
            .insert(assets)
            .values({
                number: 100,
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
            .returning();
        await updateSystem(projectId, { data: systemDataWithPointOfAttack([asset!.id]) });

        // The catalog query order is not guaranteed, so pin the numbers: the high-risk group gets the higher one.
        const LOW_RISK_NUMBER = 101;
        const HIGH_RISK_NUMBER = 102;
        await db
            .update(genericThreats)
            .set({ number: LOW_RISK_NUMBER })
            .where(and(eq(genericThreats.projectId, projectId), eq(genericThreats.name, "Low Risk Threat")));
        await db
            .update(genericThreats)
            .set({ number: HIGH_RISK_NUMBER })
            .where(and(eq(genericThreats.projectId, projectId), eq(genericThreats.name, "High Risk Threat")));

        const response = await request(app)
            .get("/api/projects/" + projectId + "/report")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(response.statusCode).toEqual(200);

        const groupNumbers = response.body.threatGroups.map((group: { number: number }) => group.number);
        expect(groupNumbers).toHaveLength(2);
        expect(response.body.threatGroups.map((group: { name: string }) => group.name)).toEqual([
            "High Risk Threat",
            "Low Risk Threat",
        ]);
        expect(groupNumbers).toEqual([HIGH_RISK_NUMBER, LOW_RISK_NUMBER]);
        expect(groupNumbers[0]).toBeGreaterThan(groupNumbers[1]);
        for (const threat of response.body.threats) {
            const group = response.body.threatGroups.find((candidate: { threatIds: number[] }) =>
                candidate.threatIds.includes(threat.id)
            );
            expect(threat.genericThreatNumber).toEqual(group.number);
        }
    });
});

describe("report assets of other projects", () => {
    const assetWithRating = (number: number, name: string, rating: number, assetProjectId: number) => ({
        number,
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
                assetWithRating(102, "Own asset", 1, projectId),
                assetWithRating(100, "Other project's asset", 5, otherProjectResponse.body.id),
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
