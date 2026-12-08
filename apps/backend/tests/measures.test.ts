/**
 * Module that defines tests for measures.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { nanoid } from "nanoid";
import { db } from "#db/index.js";
import { getDefaultMeasureSet } from "#services/measure-sets.service.js";
import {
    catalogs,
    threats,
    CreateThreat,
    CreateGenericThreat,
    genericThreats,
    measureImpacts,
    measures,
    usersCatalogs,
} from "#db/schema.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { app } from "#server.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { CreateProjectRequest } from "#types/project.types.js";
import { CreateMeasureRequest } from "#types/measure.types.js";
import { CreateMeasureImpactRequest } from "#types/measure-impact.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { CreateCatalogThreatRequest } from "#types/catalog-threat.types.js";
import { CreateCatalogMeasureRequest } from "#types/catalog-measure.types.js";

const VALID_PROJECT: Omit<InstanceType<typeof CreateProjectRequest>, "catalogId"> = {
    name: "Project 1",
    description: "Des 1",
    confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
};

const VALID_MEASURE_1: Omit<InstanceType<typeof CreateMeasureRequest>, "catalogMeasureId"> = {
    name: "valid threat from measure",
    description: "valid description test test",
};

const VALID_MEASURE_2: InstanceType<typeof CreateMeasureRequest> = {
    name: "valid threat 2",
    description: "valid description test 2",
    catalogMeasureId: null,
};

const VALID_MEASURE_3: InstanceType<typeof CreateMeasureRequest> = {
    name: "valid threat 3",
    description: "valid description test 3",
    catalogMeasureId: null,
};

const VALID_MEASURE_IMPACT_1: Omit<InstanceType<typeof CreateMeasureImpactRequest>, "measureId" | "threatId"> = {
    probability: 2,
    description: "",
    damage: 2,
    setsOutOfScope: false,
    impactsProbability: true,
    impactsDamage: true,
};

const INVALID_MEASURE_NAME_MISSING: Omit<InstanceType<typeof CreateMeasureRequest>, "name"> = {
    description: "valid description test test",
    catalogMeasureId: null,
};

const VALID_GENERIC_THREAT_1: Omit<CreateGenericThreat, "catalogThreatId" | "projectId"> = {
    pointOfAttackId: nanoid(),
    name: "Generic Threat 1",
    description: "Generic description 1",
    pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    attacker: ATTACKERS.ADMINISTRATORS,
};

const VALID_THREAT_1: Omit<CreateThreat, "genericThreatId" | "projectId"> = {
    pointOfAttackId: nanoid(),
    name: "valid threat",
    description: "valid description test test",
    pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    attacker: ATTACKERS.ADMINISTRATORS,
    probability: 2,
    confidentiality: true,
    integrity: true,
    availability: false,
    status: THREAT_STATUSES.NEW,
};

const VALID_CATALOG_THREAT_1: InstanceType<typeof CreateCatalogThreatRequest> = {
    name: "Catalog Threat 1",
    description: "Description 1",
    pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    attacker: ATTACKERS.ADMINISTRATORS,
    probability: 1,
    confidentiality: true,
    integrity: false,
    availability: true,
};

const VALID_CATALOG_MEASURE_1: InstanceType<typeof CreateCatalogMeasureRequest> = {
    name: "Catalog Measure 1",
    description: "Description 1",
    pointOfAttack: POINTS_OF_ATTACK.USER_INTERFACE,
    attacker: ATTACKERS.SYSTEM_USERS,
    probability: 5,
    confidentiality: false,
    integrity: false,
    availability: true,
};

let projectId: number;
let catalogId: number;
let catalogThreatId: number;
let catalogMeasureId: number;
let genericThreatId: number;
let threatId: number;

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
    ).at(0)!;
    catalogId = catalog.id;

    const authRes = await request(app).get("/api/auth/status").set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);
    const userId = authRes.body.data.userId;

    await db.insert(usersCatalogs).values({
        userId,
        catalogId,
        role: USER_ROLES.OWNER,
    });

    const catalogThreatRes = await request(app)
        .post("/api/catalogs/" + catalogId + "/threats")
        .send(VALID_CATALOG_THREAT_1)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    catalogThreatId = catalogThreatRes.body.id;

    const projectRes = await request(app)
        .post("/api/projects")
        .send({ ...VALID_PROJECT, catalogId })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    projectId = projectRes.body.id;

    const catalogMeasuresRes = await request(app)
        .post("/api/catalogs/" + catalogId + "/measures")
        .send(VALID_CATALOG_MEASURE_1)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    catalogMeasureId = catalogMeasuresRes.body.id;

    await request(app)
        .post(`/api/projects/${projectId}/system/measures`)
        .send({ ...VALID_MEASURE_3, catalogMeasureId: null })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);

    const genericThreat = (
        await db
            .insert(genericThreats)
            .values({
                ...VALID_GENERIC_THREAT_1,
                catalogThreatId,
                projectId,
            })
            .returning()
    ).at(0);
    genericThreatId = genericThreat!.id;

    const threat = (
        await db
            .insert(threats)
            .values({
                ...VALID_THREAT_1,
                genericThreatId,
                projectId,
            })
            .returning()
    ).at(0);
    threatId = threat!.id;
});

describe("get or create measures", () => {
    it("should list all measures", async () => {
        const res = await request(app)
            .get(`/api/projects/${projectId}/system/measures`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(Array.isArray(res.body)).toBe(true);
    });

    it("should create a measure", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...VALID_MEASURE_1, catalogMeasureId: catalogMeasureId })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.projectId).toBe(projectId);
        // expect(res.body.threatId).toBe(threatId);
        expect(res.body.catalogMeasureId).toBe(catalogMeasureId);
        expect(res.body.name).toBe(VALID_MEASURE_1.name);
        expect(res.body.description).toBe(VALID_MEASURE_1.description);
    });

    it("should create a measure without catalog measure", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...VALID_MEASURE_1, catalogMeasureId: null })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.projectId).toBe(projectId);
        expect(res.body.catalogMeasureId).toBe(null);
        expect(res.body.name).toBe(VALID_MEASURE_1.name);
        expect(res.body.description).toBe(VALID_MEASURE_1.description);
    });

    it("should not create a measure (name missing)", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...INVALID_MEASURE_NAME_MISSING })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
        expect(res.body.validationErrors).toBeDefined();
    });

    it("should not create a measure (name not unique)", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...VALID_MEASURE_3 })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(409);
    });

    it("should put a new measure into the default measure set when none is given", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);

        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...VALID_MEASURE_1, catalogMeasureId: null })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.measureSetId).toBe(defaultMeasureSet.id);
    });

    it("should put a new measure into the given measure set", async () => {
        const measureSetRes = await request(app)
            .post(`/api/projects/${projectId}/system/measureSets`)
            .send({ name: "Phase 1" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(measureSetRes.statusCode).toEqual(200);

        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...VALID_MEASURE_1, catalogMeasureId: null, measureSetId: measureSetRes.body.id })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.measureSetId).toBe(measureSetRes.body.id);
    });

    it("should not create a measure in a measure set of another project", async () => {
        const otherProjectRes = await request(app)
            .post("/api/projects")
            .send({ ...VALID_PROJECT, catalogId })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        const otherDefaultMeasureSet = await getDefaultMeasureSet(otherProjectRes.body.id);

        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...VALID_MEASURE_1, catalogMeasureId: null, measureSetId: otherDefaultMeasureSet.id })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
    });

    it("should not create a measure in a nonexistent measure set", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({ ...VALID_MEASURE_1, catalogMeasureId: null, measureSetId: 2147483647 })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(404);
    });

    it("should not create a measure with a null or non-integer measure set", async () => {
        for (const measureSetId of [null, "abc", 1.5]) {
            const res = await request(app)
                .post(`/api/projects/${projectId}/system/measures`)
                .send({ ...VALID_MEASURE_1, catalogMeasureId: null, measureSetId })
                .set("X-CSRF-TOKEN", csrfToken)
                .set("Cookie", cookies);
            expect(res.statusCode).toEqual(400);
            expect(res.body.validationErrors).toBeDefined();
        }
    });
});

describe("get, delete or update a single measure", () => {
    let measureId: number;
    beforeEach(async () => {
        const measure = (
            await db
                .insert(measures)
                .values({
                    ...VALID_MEASURE_1,
                    catalogMeasureId,
                    projectId,
                    measureSetId: (await getDefaultMeasureSet(projectId)).id,
                })
                .returning()
        ).at(0);
        measureId = measure!.id;
        await db.insert(measureImpacts).values({ ...VALID_MEASURE_IMPACT_1, threatId, measureId });
    });

    it("should update a measure", async () => {
        const res = await request(app)
            .put("/api/projects/" + projectId + "/system/measures/" + measureId)
            .send(VALID_MEASURE_2)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.name).toBe(VALID_MEASURE_2.name);
        expect(res.body.description).toBe(VALID_MEASURE_2.description);
    });

    it("should leave the measure set unchanged when the update names none", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);

        const res = await request(app)
            .put("/api/projects/" + projectId + "/system/measures/" + measureId)
            .send(VALID_MEASURE_2)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.measureSetId).toBe(defaultMeasureSet.id);
    });

    it("should move a measure into another measure set of its project", async () => {
        const measureSetRes = await request(app)
            .post(`/api/projects/${projectId}/system/measureSets`)
            .send({ name: "Phase 2" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        const res = await request(app)
            .put("/api/projects/" + projectId + "/system/measures/" + measureId)
            .send({ ...VALID_MEASURE_2, measureSetId: measureSetRes.body.id })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.measureSetId).toBe(measureSetRes.body.id);
    });

    it("should not move a measure into a measure set of another project", async () => {
        const otherProjectRes = await request(app)
            .post("/api/projects")
            .send({ ...VALID_PROJECT, catalogId })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        const otherDefaultMeasureSet = await getDefaultMeasureSet(otherProjectRes.body.id);

        const res = await request(app)
            .put("/api/projects/" + projectId + "/system/measures/" + measureId)
            .send({ ...VALID_MEASURE_2, measureSetId: otherDefaultMeasureSet.id })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
    });

    it("should keep a measure in its project when the body names another project", async () => {
        const otherProjectResponse = await request(app)
            .post("/api/projects")
            .send({ ...VALID_PROJECT, catalogId })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(otherProjectResponse.statusCode).toEqual(200);
        const otherProjectId = otherProjectResponse.body.id;

        const response = await request(app)
            .put("/api/projects/" + projectId + "/system/measures/" + measureId)
            .send({ ...VALID_MEASURE_2, projectId: otherProjectId })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(response.statusCode).toEqual(200);
        expect(response.body.projectId).toBe(projectId);

        const otherProjectMeasuresResponse = await request(app)
            .get("/api/projects/" + otherProjectId + "/system/measures")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(otherProjectMeasuresResponse.statusCode).toEqual(200);
        expect(otherProjectMeasuresResponse.body).toEqual([]);
    });

    it("should delete a measure", async () => {
        const res = await request(app)
            .delete("/api/projects/" + projectId + "/system/measures/" + measureId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(204);
    });
});

describe("measures impacts (invalid data)", () => {
    let otherProjectId: number;
    let catalogId: number;
    let measureId: number;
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

        const authRes = await request(app)
            .get("/api/auth/status")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        const userId = authRes.body.data.userId;

        await db.insert(usersCatalogs).values({
            userId,
            catalogId,
            role: USER_ROLES.OWNER,
        });

        const res = await request(app)
            .post("/api/projects")
            .send({ ...VALID_PROJECT, catalogId })
            .set("Authorization", "Bearer fakeToken")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        otherProjectId = res.body.id;

        const measure = (
            await db
                .insert(measures)
                .values({
                    ...VALID_MEASURE_1,
                    catalogMeasureId,
                    projectId,
                    measureSetId: (await getDefaultMeasureSet(projectId)).id,
                })
                .returning()
        ).at(0);
        measureId = measure!.id;
        await db.insert(measureImpacts).values({ ...VALID_MEASURE_IMPACT_1, threatId, measureId });
    });

    it("should not update a single measure impact (invalid projectId)", async () => {
        const res = await request(app)
            .put("/api/projects/" + otherProjectId + "/system/measures/" + measureId)
            .send(VALID_MEASURE_1)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
    });

    it("should not delete a single measure impact(invalid projectId)", async () => {
        const res = await request(app)
            .delete("/api/projects/" + otherProjectId + "/system/measures/" + measureId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
    });
});
