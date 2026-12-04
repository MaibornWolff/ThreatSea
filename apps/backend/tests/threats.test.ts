/**
 * Module that defines test for the threats.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { nanoid } from "nanoid";
import { db } from "#db/index.js";
import { and, eq } from "drizzle-orm";
import {
    assets,
    catalogs,
    threats,
    CreateAsset,
    CreateThreat,
    CreateGenericThreat,
    genericThreats,
    systems,
    usersCatalogs,
    usersProjects,
} from "#db/schema.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { app } from "#server.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { CreateCatalogThreatRequest } from "#types/catalog-threat.types.js";
import { UpdateThreatRequest } from "#types/threat.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";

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

const VALID_GENERIC_THREAT_1: Omit<CreateGenericThreat, "catalogThreatId" | "projectId"> = {
    pointOfAttackId: nanoid(),
    name: "Generic Threat 1",
    description: "Generic description 1",
    pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    attacker: ATTACKERS.ADMINISTRATORS,
};

// Seed data for direct db inserts; the create endpoint itself only accepts refinement fields.
const VALID_THREAT_1: Omit<CreateThreat, "genericThreatId" | "projectId"> = {
    pointOfAttackId: nanoid(),
    name: "Valid threat 1",
    description: "Valid description test 1",
    pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    attacker: ATTACKERS.ADMINISTRATORS,
    probability: 2,
    confidentiality: true,
    integrity: true,
    availability: false,
    status: THREAT_STATUSES.NEW,
};

const CREATE_THREAT_BODY: InstanceType<typeof UpdateThreatRequest> = {
    name: "Refined threat",
    description: "Refined description",
    probability: 4,
    confidentiality: false,
    integrity: true,
    availability: true,
    status: THREAT_STATUSES.NEW,
};

const VALID_UPDATE_THREAT: InstanceType<typeof UpdateThreatRequest> = {
    name: "Valid threat 2",
    description: "Valid description test 2",
    probability: 3,
    confidentiality: false,
    integrity: false,
    availability: true,
    status: THREAT_STATUSES.IN_PROGRESS,
};

const INVALID_THREAT_NAME_MISSING: Omit<InstanceType<typeof UpdateThreatRequest>, "name"> = {
    description: "Valid description test test",
    probability: 3,
    confidentiality: false,
    integrity: true,
    availability: false,
    status: THREAT_STATUSES.NEW,
};

const INVALID_THREAT_PROB_TOO_HIGH: InstanceType<typeof UpdateThreatRequest> = {
    name: "Valid threat",
    description: "Valid description test test",
    probability: 6,
    confidentiality: true,
    integrity: true,
    availability: false,
    status: THREAT_STATUSES.NEW,
};

const INVALID_THREAT_PROB_TOO_LOW: InstanceType<typeof UpdateThreatRequest> = {
    name: "Valid threat",
    description: "Valid description test test",
    probability: 0,
    confidentiality: true,
    integrity: true,
    availability: false,
    status: THREAT_STATUSES.NEW,
};

const VALID_PROJECT = {
    name: "Project 1",
    description: "Description 1",
    confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
};

const VALID_ASSET: Omit<CreateAsset, "projectId"> = {
    name: "Asset 1",
    description: "d",
    confidentiality: 3,
    integrity: 3,
    availability: 3,
    confidentialityJustification: "j",
    integrityJustification: "j",
    availabilityJustification: "j",
};

let projectId: number;
let catalogId: number;
let catalogThreatId: number;
let genericThreatId: number;
let assetId: number;
let cookies: string[];
let csrfToken: string;

async function setPointOfAttackAssets(assetIds: number[]): Promise<void> {
    await db
        .update(systems)
        .set({
            data: {
                connections: [],
                components: [],
                connectionPoints: [],
                pointsOfAttack: [
                    {
                        id: VALID_THREAT_1.pointOfAttackId,
                        name: null,
                        type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                        componentId: null,
                        connectionId: null,
                        connectionPointId: null,
                        projectId,
                        assets: assetIds,
                    },
                ],
                lastAutoSaveDate: new Date().toISOString(),
            },
        })
        .where(eq(systems.projectId, projectId));
}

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
                name: "Catalog 1",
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

    const threatRes = await request(app)
        .post("/api/catalogs/" + catalogId + "/threats")
        .send(VALID_CATALOG_THREAT_1)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    catalogThreatId = threatRes.body.id;

    const projectRes = await request(app)
        .post("/api/projects")
        .send({ ...VALID_PROJECT, catalogId })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    projectId = projectRes.body.id;

    const genericThreat = (
        await db
            .insert(genericThreats)
            .values({
                ...VALID_GENERIC_THREAT_1,
                number: 1,
                catalogThreatId,
                projectId,
            })
            .returning()
    ).at(0)!;
    genericThreatId = genericThreat.id;

    await db.insert(threats).values({
        number: 100,
        ...VALID_THREAT_1,
        genericThreatId,
        projectId,
    });

    // The display query derives a threat's assets from its point of attack, and only lists
    // threats that have at least one. Give the seeded threat's point of attack a real asset.
    const asset = (
        await db
            .insert(assets)
            .values({ ...VALID_ASSET, number: 101, projectId })
            .returning()
    ).at(0)!;
    assetId = asset.id;

    await setPointOfAttackAssets([assetId]);
});

describe("get or create threats", () => {
    it("should list all threats", async () => {
        const res = await request(app)
            .get(`/api/projects/${projectId}/system/threats/generic`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);

        const genericThreat = res.body[0];
        expect(Array.isArray(genericThreat.threats)).toBe(true);
        expect(genericThreat.threats.length).toBeGreaterThan(0);
        // Each threat carries its generic threat's name and description verbatim.
        for (const threat of genericThreat.threats) {
            expect(threat.genericThreatName).toBe(genericThreat.name);
            expect(threat.genericThreatDescription).toBe(genericThreat.description);
        }
    });

    it("should not return assets of another project", async () => {
        const otherProjectResponse = await request(app)
            .post("/api/projects")
            .send({ ...VALID_PROJECT, catalogId })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(otherProjectResponse.statusCode).toEqual(200);

        const otherProjectAsset = (
            await db
                .insert(assets)
                .values({ ...VALID_ASSET, number: 100, projectId: otherProjectResponse.body.id })
                .returning()
        ).at(0)!;
        await setPointOfAttackAssets([assetId, otherProjectAsset.id]);

        const response = await request(app)
            .get(`/api/projects/${projectId}/system/threats/generic`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(response.statusCode).toEqual(200);

        const listedThreats = response.body.flatMap(
            (genericThreat: { threats: { assets: { id: number }[] }[] }) => genericThreat.threats
        );
        expect(listedThreats).toHaveLength(1);
        expect(listedThreats[0].assets.map((asset: { id: number }) => asset.id)).toEqual([assetId]);
    });

    it("should return an empty list for a generic threat without threats", async () => {
        const genericThreatWithoutThreats = (
            await db
                .insert(genericThreats)
                .values({
                    ...VALID_GENERIC_THREAT_1,
                    number: 2,
                    pointOfAttackId: nanoid(),
                    catalogThreatId,
                    projectId,
                })
                .returning()
        ).at(0)!;

        const res = await request(app)
            .get(`/api/projects/${projectId}/system/threats/${genericThreatWithoutThreats.id}/list`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body).toEqual([]);
    });

    it("should create a threat inheriting identity from its generic threat", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send(CREATE_THREAT_BODY)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(201);

        expect(res.body.name).toBe(CREATE_THREAT_BODY.name);
        expect(res.body.description).toBe(CREATE_THREAT_BODY.description);
        expect(res.body.confidentiality).toBe(CREATE_THREAT_BODY.confidentiality);
        expect(res.body.status).toBe(CREATE_THREAT_BODY.status);
        expect(res.body.genericThreatId).toBe(genericThreatId);
        // Identity comes from the generic threat, not the request
        expect(res.body.pointOfAttack).toBe(VALID_GENERIC_THREAT_1.pointOfAttack);
        expect(res.body.pointOfAttackId).toBe(VALID_GENERIC_THREAT_1.pointOfAttackId);
        expect(res.body.attacker).toBe(VALID_GENERIC_THREAT_1.attacker);
    });

    it("should ignore client-supplied identity fields on create", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send({
                ...CREATE_THREAT_BODY,
                pointOfAttackId: "spoofed-poa-id",
                pointOfAttack: POINTS_OF_ATTACK.DATA_STORAGE_INFRASTRUCTURE,
                attacker: ATTACKERS.SYSTEM_USERS,
                genericThreatId: genericThreatId + 1000,
            })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(201);

        expect(res.body.genericThreatId).toBe(genericThreatId);
        expect(res.body.pointOfAttack).toBe(VALID_GENERIC_THREAT_1.pointOfAttack);
        expect(res.body.pointOfAttackId).toBe(VALID_GENERIC_THREAT_1.pointOfAttackId);
        expect(res.body.attacker).toBe(VALID_GENERIC_THREAT_1.attacker);
    });

    it("should create a threat from generic threat and catalog defaults when the body is empty", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send({})
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(201);

        // Identity text defaults to the generic threat
        expect(res.body.name).toBe(VALID_GENERIC_THREAT_1.name);
        // The threat's own description starts empty; the generic description is shown read-only instead.
        expect(res.body.description).toBe("");
        expect(res.body.pointOfAttack).toBe(VALID_GENERIC_THREAT_1.pointOfAttack);
        expect(res.body.pointOfAttackId).toBe(VALID_GENERIC_THREAT_1.pointOfAttackId);
        expect(res.body.attacker).toBe(VALID_GENERIC_THREAT_1.attacker);
        // Assessment defaults to the catalogue threat
        expect(res.body.probability).toBe(VALID_CATALOG_THREAT_1.probability);
        expect(res.body.confidentiality).toBe(VALID_CATALOG_THREAT_1.confidentiality);
        expect(res.body.integrity).toBe(VALID_CATALOG_THREAT_1.integrity);
        expect(res.body.availability).toBe(VALID_CATALOG_THREAT_1.availability);
        expect(res.body.status).toBe(THREAT_STATUSES.NEW);
    });

    it("should apply partial refinement overrides on top of the defaults", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send({ name: "Generic Threat 1 (new)" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(201);

        expect(res.body.name).toBe("Generic Threat 1 (new)");
        expect(res.body.description).toBe("");
        expect(res.body.probability).toBe(VALID_CATALOG_THREAT_1.probability);
    });

    it("should not create a threat (name present but empty)", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send({ ...INVALID_THREAT_NAME_MISSING, name: "   " })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
        expect(res.body.validationErrors).toBeDefined();
    });

    it("should not create a threat (probability too high)", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send(INVALID_THREAT_PROB_TOO_HIGH)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
        expect(res.body.validationErrors).toBeDefined();
    });

    it("should not create a threat (probability too low)", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send(INVALID_THREAT_PROB_TOO_LOW)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(400);
        expect(res.body.validationErrors).toBeDefined();
    });
});

describe("get, delete or update a single threat", () => {
    let threatId: number;
    beforeEach(async () => {
        const threat = (
            await db
                .insert(threats)
                .values({
                    number: 102,
                    ...VALID_THREAT_1,
                    genericThreatId,
                    projectId,
                })
                .returning()
        ).at(0);
        threatId = threat!.id;
    });

    it("should get a single threat", async () => {
        const res = await request(app)
            .get(`/api/projects/${projectId}/system/threats/${threatId}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.name).toBe(VALID_THREAT_1.name);
    });

    it("should update a threat", async () => {
        const res = await request(app)
            .put("/api/projects/" + projectId + "/system/threats/" + threatId)
            .send(VALID_UPDATE_THREAT)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.name).toBe(VALID_UPDATE_THREAT.name);
        expect(res.body.description).toBe(VALID_UPDATE_THREAT.description);
        expect(res.body.attacker).toBe(VALID_THREAT_1.attacker);
        expect(res.body.pointOfAttack).toBe(VALID_THREAT_1.pointOfAttack);
        expect(res.body.probability).toBe(VALID_UPDATE_THREAT.probability);
        expect(res.body.status).toBe(VALID_UPDATE_THREAT.status);
    });

    it("should ignore client-supplied identity fields on update", async () => {
        const res = await request(app)
            .put("/api/projects/" + projectId + "/system/threats/" + threatId)
            .send({
                ...VALID_UPDATE_THREAT,
                pointOfAttackId: "spoofed-poa-id",
                pointOfAttack: POINTS_OF_ATTACK.DATA_STORAGE_INFRASTRUCTURE,
                attacker: ATTACKERS.SYSTEM_USERS,
                genericThreatId: genericThreatId + 1000,
            })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);

        expect(res.body.name).toBe(VALID_UPDATE_THREAT.name);
        expect(res.body.genericThreatId).toBe(genericThreatId);
        expect(res.body.pointOfAttack).toBe(VALID_THREAT_1.pointOfAttack);
        expect(res.body.pointOfAttackId).toBe(VALID_THREAT_1.pointOfAttackId);
        expect(res.body.attacker).toBe(VALID_THREAT_1.attacker);
    });

    it("should delete a threat", async () => {
        const res = await request(app)
            .delete("/api/projects/" + projectId + "/system/threats/" + threatId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(204);
    });
});

describe("authorization and ownership guards on threat endpoints", () => {
    const getUserId = async (): Promise<number> => {
        const authRes = await request(app)
            .get("/api/auth/status")
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        return authRes.body.data.userId;
    };

    const setProjectRole = async (role: USER_ROLES): Promise<void> => {
        const userId = await getUserId();
        await db
            .update(usersProjects)
            .set({ role })
            .where(and(eq(usersProjects.userId, userId), eq(usersProjects.projectId, projectId)));
    };

    const createThreat = async (): Promise<number> => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send(CREATE_THREAT_BODY)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(201);
        return res.body.id;
    };

    it("should reject reads from a user that is not a project member", async () => {
        const userId = await getUserId();
        await db
            .delete(usersProjects)
            .where(and(eq(usersProjects.userId, userId), eq(usersProjects.projectId, projectId)));

        const res = await request(app)
            .get(`/api/projects/${projectId}/system/threats/generic`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(403);
    });

    it("should allow a viewer to read generic threats but not create threats", async () => {
        await setProjectRole(USER_ROLES.VIEWER);

        const readRes = await request(app)
            .get(`/api/projects/${projectId}/system/threats/generic`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(readRes.statusCode).toEqual(200);

        const createRes = await request(app)
            .post(`/api/projects/${projectId}/system/threats/${genericThreatId}`)
            .send(CREATE_THREAT_BODY)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(createRes.statusCode).toEqual(403);
    });

    it("should not update or delete a threat as viewer", async () => {
        const threatId = await createThreat();
        await setProjectRole(USER_ROLES.VIEWER);

        const updateRes = await request(app)
            .put(`/api/projects/${projectId}/system/threats/${threatId}`)
            .send(VALID_UPDATE_THREAT)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(updateRes.statusCode).toEqual(403);

        const deleteRes = await request(app)
            .delete(`/api/projects/${projectId}/system/threats/${threatId}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(deleteRes.statusCode).toEqual(403);
    });

    it("should return 404 when creating a threat for a missing generic threat", async () => {
        const res = await request(app)
            .post(`/api/projects/${projectId}/system/threats/999999`)
            .send(CREATE_THREAT_BODY)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(404);
    });

    it("should return 404 for get, update and delete of a missing threat", async () => {
        const getRes = await request(app)
            .get(`/api/projects/${projectId}/system/threats/999999`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(getRes.statusCode).toEqual(404);

        const updateRes = await request(app)
            .put(`/api/projects/${projectId}/system/threats/999999`)
            .send(VALID_UPDATE_THREAT)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(updateRes.statusCode).toEqual(404);

        const deleteRes = await request(app)
            .delete(`/api/projects/${projectId}/system/threats/999999`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(deleteRes.statusCode).toEqual(404);
    });

    it("should reject accessing threats of another project through this project's routes", async () => {
        const threatId = await createThreat();

        const otherProjectRes = await request(app)
            .post("/api/projects")
            .send({
                name: "Other project",
                description: "Description",
                confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
            })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        const otherProjectId = otherProjectRes.body.id;

        const getRes = await request(app)
            .get(`/api/projects/${otherProjectId}/system/threats/${threatId}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(getRes.statusCode).toEqual(400);

        const updateRes = await request(app)
            .put(`/api/projects/${otherProjectId}/system/threats/${threatId}`)
            .send(VALID_UPDATE_THREAT)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(updateRes.statusCode).toEqual(400);

        const createRes = await request(app)
            .post(`/api/projects/${otherProjectId}/system/threats/${genericThreatId}`)
            .send(CREATE_THREAT_BODY)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(createRes.statusCode).toEqual(400);
    });
});
