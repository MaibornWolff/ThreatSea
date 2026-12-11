/**
 * Module that defines tests for the export.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { db } from "#db/index.js";
import { catalogs, usersCatalogs } from "#db/schema.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { app } from "#server.js";
import { DATAMODEL_VERSION } from "#dataModelVersion.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";

let projectId: number;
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
    const VALID_PROJECT = {
        name: "Project 1",
        description: "Des 1",
        confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
    };

    const catalog = (
        await db
            .insert(catalogs)
            .values({
                name: "Katalog 1",
                language: LANGUAGES.EN,
            })
            .returning()
    ).at(0);
    const catalogId = catalog!.id;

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

describe("export", () => {
    it("should generate an export", async () => {
        const res = await request(app)
            .get("/api/export/" + projectId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
    });

    it("should export the current data model version", async () => {
        const res = await request(app)
            .get("/api/export/" + projectId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.datamodelVersion).toBe(DATAMODEL_VERSION);
    });

    it("should export the measure sets of the project, starting with its default set", async () => {
        const res = await request(app)
            .get("/api/export/" + projectId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.measureSets).toHaveLength(1);
        expect(res.body.measureSets[0]).toMatchObject({
            name: "Default",
            description: "",
            position: 0,
            isDefault: true,
            projectId,
        });
    });

    it("should export the description of a measure set", async () => {
        const phase = await request(app)
            .post(`/api/projects/${projectId}/system/measureSets`)
            .send({ name: "Phase 1", description: "Roll-out to all teams" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(phase.statusCode).toEqual(200);

        const res = await request(app)
            .get("/api/export/" + projectId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.measureSets[1]).toMatchObject({ name: "Phase 1", description: "Roll-out to all teams" });
    });

    it("should export every measure together with its measure set", async () => {
        const phase = await request(app)
            .post(`/api/projects/${projectId}/system/measureSets`)
            .send({ name: "Phase 1" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(phase.statusCode).toEqual(200);
        const measure = await request(app)
            .post(`/api/projects/${projectId}/system/measures`)
            .send({
                name: "Measure 1",
                description: "Description 1",
                catalogMeasureId: null,
                measureSetId: phase.body.id,
            })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(measure.statusCode).toEqual(200);

        const res = await request(app)
            .get("/api/export/" + projectId)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(res.statusCode).toEqual(200);
        expect(res.body.measureSets.map((measureSet: { name: string }) => measureSet.name)).toEqual([
            "Default",
            "Phase 1",
        ]);
        expect(res.body.measures).toHaveLength(1);
        expect(res.body.measures[0].measureSetId).toBe(phase.body.id);
        expect(res.body.measures[0]).not.toHaveProperty("scheduledAt");
    });
});
