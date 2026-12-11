/**
 * Module that defines tests for measure sets.
 */
import request from "supertest";
import { and, eq } from "drizzle-orm";
import { db } from "#db/index.js";
import { catalogs, measureSets, projects, usersCatalogs, usersProjects } from "#db/schema.js";
import {
    MAX_MEASURE_SET_DESCRIPTION_LENGTH,
    MAX_MEASURE_SET_NAME_LENGTH,
} from "#middlewares/input-validations/validator-messages.js";
import { app } from "#server.js";
import { getDefaultMeasureSet, getMeasureSets } from "#services/measure-sets.service.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";

const VALID_PROJECT = {
    name: "Project 1",
    description: "Des 1",
    confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
};

let cookies: string[];
let csrfToken: string;
let userId: number;
let catalogId: number;
let projectId: number;

const createProject = async (forCatalogId: number = catalogId): Promise<number> => {
    const response = await request(app)
        .post("/api/projects")
        .send({ ...VALID_PROJECT, catalogId: forCatalogId })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    expect(response.statusCode).toEqual(200);
    return response.body.id;
};

const createCatalog = async (language: LANGUAGES): Promise<number> => {
    const [catalog] = await db.insert(catalogs).values({ name: "Katalog", language }).returning();
    await db.insert(usersCatalogs).values({ userId, catalogId: catalog!.id, role: USER_ROLES.OWNER });
    return catalog!.id;
};

const measureSetsUrl = (forProjectId: number = projectId) => `/api/projects/${forProjectId}/system/measureSets`;

const createMeasureSet = async (name: string, forProjectId: number = projectId, description?: string) => {
    const response = await request(app)
        .post(measureSetsUrl(forProjectId))
        .send({ name, description })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    expect(response.statusCode).toEqual(200);
    return response.body as {
        id: number;
        name: string;
        description: string;
        position: number;
        isDefault: boolean;
        projectId: number;
    };
};

const postMeasureSet = (body: object) =>
    request(app).post(measureSetsUrl()).send(body).set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);

const putMeasureSet = (measureSetId: number, body: object) =>
    request(app)
        .put(`${measureSetsUrl()}/${measureSetId}`)
        .send(body)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);

const createMeasure = async (name: string, measureSetId?: number, forProjectId: number = projectId) => {
    const response = await request(app)
        .post(`/api/projects/${forProjectId}/system/measures`)
        .send({ name, description: "", catalogMeasureId: null, measureSetId })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    expect(response.statusCode).toEqual(200);
    return response.body as { id: number; measureSetId: number };
};

const listMeasureSets = async (forProjectId: number = projectId) => {
    const response = await request(app)
        .get(measureSetsUrl(forProjectId))
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    expect(response.statusCode).toEqual(200);
    return response.body as { id: number; name: string; description: string; position: number; isDefault: boolean }[];
};

const reorder = (measureSetIds: unknown, forProjectId: number = projectId) =>
    request(app)
        .put(`${measureSetsUrl(forProjectId)}/order`)
        .send({ measureSetIds })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);

const setProjectRole = async (role: USER_ROLES): Promise<void> => {
    await db
        .update(usersProjects)
        .set({ role })
        .where(and(eq(usersProjects.userId, userId), eq(usersProjects.projectId, projectId)));
};

beforeAll(async () => {
    const csrfResponse = await request(app).get("/api/csrf-token");
    expect(csrfResponse.status).toBe(200);
    csrfToken = csrfResponse.body.token;

    const setCookieHeader = csrfResponse.headers["set-cookie"];
    cookies = setCookieHeader !== undefined ? [setCookieHeader] : [];
    cookies = [...cookies, "accessToken=fakeaccessToken"];

    const authResponse = await request(app)
        .get("/api/auth/status")
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    userId = authResponse.body.data.userId;
});

beforeEach(async () => {
    catalogId = await createCatalog(LANGUAGES.EN);
    projectId = await createProject();
});

describe("default measure set", () => {
    it("should be created together with a new project", async () => {
        const sets = await listMeasureSets();

        expect(sets).toHaveLength(1);
        expect(sets[0]).toMatchObject({ name: "Default", position: 0, isDefault: true });
    });

    it("should be named after the language of the catalog", async () => {
        const germanProjectId = await createProject(await createCatalog(LANGUAGES.DE));

        const sets = await listMeasureSets(germanProjectId);

        expect(sets).toHaveLength(1);
        expect(sets[0]).toMatchObject({ name: "Standard", isDefault: true });
    });

    it("should be the only default set of its project", async () => {
        await createMeasureSet("Phase 1");
        await createMeasureSet("Phase 2");

        const sets = await listMeasureSets();

        expect(sets.filter((measureSet) => measureSet.isDefault)).toHaveLength(1);
    });

    it("should not be creatable a second time for a project", async () => {
        await expect(
            db.insert(measureSets).values({ name: "Second default", position: 5, isDefault: true, projectId })
        ).rejects.toMatchObject({
            cause: { code: "23505", constraint: "measure_sets_project_id_default_unique" },
        });

        expect((await listMeasureSets()).filter((measureSet) => measureSet.isDefault)).toHaveLength(1);
    });
});

describe("list and create measure sets", () => {
    it("should list the sets of a project only", async () => {
        const otherProjectId = await createProject();
        await createMeasureSet("Other project only", otherProjectId);

        const sets = await listMeasureSets();

        expect(sets.map((measureSet) => measureSet.name)).toEqual(["Default"]);
    });

    it("should append a new set at the end", async () => {
        const first = await createMeasureSet("Phase 1");
        const second = await createMeasureSet("Phase 2");

        expect(first).toMatchObject({ name: "Phase 1", position: 1, isDefault: false, projectId });
        expect(second).toMatchObject({ name: "Phase 2", position: 2, isDefault: false, projectId });
        expect((await listMeasureSets()).map((measureSet) => measureSet.name)).toEqual([
            "Default",
            "Phase 1",
            "Phase 2",
        ]);
    });

    it("should trim the name", async () => {
        const measureSet = await createMeasureSet("  Phase 1  ");

        expect(measureSet.name).toBe("Phase 1");
    });

    it("should not create a set with a duplicate name", async () => {
        await createMeasureSet("Phase 1");

        const response = await request(app)
            .post(measureSetsUrl())
            .send({ name: "Phase 1" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(409);
    });

    it("should not create a set with the name of the default set", async () => {
        const response = await request(app)
            .post(measureSetsUrl())
            .send({ name: "Default" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(409);
    });

    it("should allow the same name in different projects", async () => {
        const otherProjectId = await createProject();

        await createMeasureSet("Phase 1");
        const other = await createMeasureSet("Phase 1", otherProjectId);

        expect(other.projectId).toBe(otherProjectId);
    });

    it("should not create a set without a usable name", async () => {
        for (const body of [{}, { name: "" }, { name: "   " }, { name: "x".repeat(MAX_MEASURE_SET_NAME_LENGTH + 1) }]) {
            const response = await postMeasureSet(body);

            expect(response.statusCode).toEqual(400);
            expect(response.body.validationErrors).toBeDefined();
        }
    });

    it("should accept a name of exactly the maximum length", async () => {
        const name = "x".repeat(MAX_MEASURE_SET_NAME_LENGTH);

        const measureSet = await createMeasureSet(name);

        expect(measureSet.name).toBe(name);
    });

    it("should measure the maximum name length after trimming", async () => {
        const name = "x".repeat(MAX_MEASURE_SET_NAME_LENGTH);

        const measureSet = await createMeasureSet(`  ${name}  `);

        expect(measureSet.name).toBe(name);
    });

    it("should not persist a set whose name is too long", async () => {
        await postMeasureSet({ name: "x".repeat(MAX_MEASURE_SET_NAME_LENGTH + 1) });

        expect(await listMeasureSets()).toHaveLength(1);
    });
});

describe("measure set description", () => {
    it("should be empty for the default set of a new project", async () => {
        const sets = await listMeasureSets();

        expect(sets[0]).toMatchObject({ isDefault: true, description: "" });
    });

    it("should default to empty when it is omitted on create", async () => {
        const measureSet = await createMeasureSet("Phase 1");

        expect(measureSet.description).toBe("");
        expect((await listMeasureSets())[1]).toMatchObject({ name: "Phase 1", description: "" });
    });

    it("should be stored when it is given on create", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "Roll-out to all teams");

        expect(measureSet.description).toBe("Roll-out to all teams");
        expect((await listMeasureSets())[1]).toMatchObject({ name: "Phase 1", description: "Roll-out to all teams" });
    });

    it("should be trimmed", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "  Roll-out  ");

        expect(measureSet.description).toBe("Roll-out");
    });

    it("should accept an empty description", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "");

        expect(measureSet.description).toBe("");
    });

    it("should accept a description of exactly the maximum length", async () => {
        const description = "x".repeat(MAX_MEASURE_SET_DESCRIPTION_LENGTH);

        const measureSet = await createMeasureSet("Phase 1", projectId, description);

        expect(measureSet.description).toBe(description);
    });

    it("should not create a set with a description that is too long", async () => {
        const response = await postMeasureSet({
            name: "Phase 1",
            description: "x".repeat(MAX_MEASURE_SET_DESCRIPTION_LENGTH + 1),
        });

        expect(response.statusCode).toEqual(400);
        expect(response.body.validationErrors).toBeDefined();
        expect(await listMeasureSets()).toHaveLength(1);
    });

    it("should not create a set with a null description", async () => {
        const response = await postMeasureSet({ name: "Phase 1", description: null });

        expect(response.statusCode).toEqual(400);
        expect(response.body.validationErrors).toBeDefined();
        expect(await listMeasureSets()).toHaveLength(1);
    });
});

describe("update a measure set", () => {
    it("should rename a set", async () => {
        const measureSet = await createMeasureSet("Phase 1");

        const response = await request(app)
            .put(`${measureSetsUrl()}/${measureSet.id}`)
            .send({ name: "Phase one" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(200);
        expect(response.body).toMatchObject({ id: measureSet.id, name: "Phase one", position: measureSet.position });
    });

    it("should rename the default set and keep it the default", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);

        const response = await request(app)
            .put(`${measureSetsUrl()}/${defaultMeasureSet.id}`)
            .send({ name: "Backlog" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(200);
        expect(response.body).toMatchObject({ id: defaultMeasureSet.id, name: "Backlog", isDefault: true });
    });

    it("should allow keeping the current name", async () => {
        const measureSet = await createMeasureSet("Phase 1");

        const response = await request(app)
            .put(`${measureSetsUrl()}/${measureSet.id}`)
            .send({ name: "Phase 1" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(200);
    });

    it("should not rename a set to the name of another set", async () => {
        await createMeasureSet("Phase 1");
        const second = await createMeasureSet("Phase 2");

        const response = await request(app)
            .put(`${measureSetsUrl()}/${second.id}`)
            .send({ name: "Phase 1" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(409);
    });

    it("should not rename a set with an empty name", async () => {
        const measureSet = await createMeasureSet("Phase 1");

        const response = await request(app)
            .put(`${measureSetsUrl()}/${measureSet.id}`)
            .send({ name: " " })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(400);
    });

    it("should keep the description when only the name is sent", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "Roll-out to all teams");

        const response = await putMeasureSet(measureSet.id, { name: "Phase one" });

        expect(response.statusCode).toEqual(200);
        expect(response.body).toMatchObject({ name: "Phase one", description: "Roll-out to all teams" });
        expect((await listMeasureSets())[1]).toMatchObject({ name: "Phase one", description: "Roll-out to all teams" });
    });

    it("should keep the name when only the description is changed", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "Roll-out to all teams");

        const response = await putMeasureSet(measureSet.id, { name: "Phase 1", description: "Pilot team only" });

        expect(response.statusCode).toEqual(200);
        expect(response.body).toMatchObject({ name: "Phase 1", description: "Pilot team only" });
        expect((await listMeasureSets())[1]).toMatchObject({ name: "Phase 1", description: "Pilot team only" });
    });

    it("should change the name and the description together", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "Roll-out to all teams");

        const response = await putMeasureSet(measureSet.id, { name: "Phase one", description: "Pilot team only" });

        expect(response.statusCode).toEqual(200);
        expect(response.body).toMatchObject({ name: "Phase one", description: "Pilot team only" });
    });

    it("should clear the description with an empty one", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "Roll-out to all teams");

        const response = await putMeasureSet(measureSet.id, { name: "Phase 1", description: "" });

        expect(response.statusCode).toEqual(200);
        expect(response.body.description).toBe("");
        expect((await listMeasureSets())[1]?.description).toBe("");
    });

    it("should trim the description", async () => {
        const measureSet = await createMeasureSet("Phase 1");

        const response = await putMeasureSet(measureSet.id, { name: "Phase 1", description: "  Pilot  " });

        expect(response.body.description).toBe("Pilot");
    });

    it("should describe the default set and keep it the default", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);

        const response = await putMeasureSet(defaultMeasureSet.id, { name: "Default", description: "Not yet planned" });

        expect(response.statusCode).toEqual(200);
        expect(response.body).toMatchObject({ isDefault: true, description: "Not yet planned" });
    });

    it("should accept the maximum name and description length", async () => {
        const measureSet = await createMeasureSet("Phase 1");
        const name = "x".repeat(MAX_MEASURE_SET_NAME_LENGTH);
        const description = "y".repeat(MAX_MEASURE_SET_DESCRIPTION_LENGTH);

        const response = await putMeasureSet(measureSet.id, { name, description });

        expect(response.statusCode).toEqual(200);
        expect(response.body).toMatchObject({ name, description });
    });

    it("should not rename a set to a name that is too long", async () => {
        const measureSet = await createMeasureSet("Phase 1");

        const response = await putMeasureSet(measureSet.id, { name: "x".repeat(MAX_MEASURE_SET_NAME_LENGTH + 1) });

        expect(response.statusCode).toEqual(400);
        expect(response.body.validationErrors).toBeDefined();
        expect((await listMeasureSets())[1]?.name).toBe("Phase 1");
    });

    it("should not change a set to a description that is too long", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "Roll-out to all teams");

        const response = await putMeasureSet(measureSet.id, {
            name: "Phase 1",
            description: "x".repeat(MAX_MEASURE_SET_DESCRIPTION_LENGTH + 1),
        });

        expect(response.statusCode).toEqual(400);
        expect(response.body.validationErrors).toBeDefined();
        expect((await listMeasureSets())[1]?.description).toBe("Roll-out to all teams");
    });

    it("should not change a set to a null description", async () => {
        const measureSet = await createMeasureSet("Phase 1", projectId, "Roll-out to all teams");

        const response = await putMeasureSet(measureSet.id, { name: "Phase 1", description: null });

        expect(response.statusCode).toEqual(400);
        expect((await listMeasureSets())[1]?.description).toBe("Roll-out to all teams");
    });

    it("should not rename a nonexistent set", async () => {
        const response = await request(app)
            .put(`${measureSetsUrl()}/2147483647`)
            .send({ name: "Phase 1" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(404);
    });

    it("should not rename a set through another project", async () => {
        const otherProjectId = await createProject();
        const measureSet = await createMeasureSet("Phase 1");

        const response = await request(app)
            .put(`${measureSetsUrl(otherProjectId)}/${measureSet.id}`)
            .send({ name: "Hijacked" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(400);
        expect((await listMeasureSets()).map((set) => set.name)).toContain("Phase 1");
    });
});

describe("reorder measure sets", () => {
    it("should rewrite the positions to match the given order", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);
        const first = await createMeasureSet("Phase 1");
        const second = await createMeasureSet("Phase 2");

        const response = await reorder([second.id, defaultMeasureSet.id, first.id]);

        expect(response.statusCode).toEqual(200);
        expect(response.body.map((measureSet: { id: number }) => measureSet.id)).toEqual([
            second.id,
            defaultMeasureSet.id,
            first.id,
        ]);
        expect(response.body.map((measureSet: { position: number }) => measureSet.position)).toEqual([0, 1, 2]);

        const persisted = await listMeasureSets();
        expect(persisted.map((measureSet) => measureSet.id)).toEqual([second.id, defaultMeasureSet.id, first.id]);
    });

    it("should let the default set move away from the first position", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);
        const first = await createMeasureSet("Phase 1");

        await reorder([first.id, defaultMeasureSet.id]);

        expect((await getDefaultMeasureSet(projectId)).position).toBe(1);
    });

    it("should append a new set after the last one following a reorder", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);
        const first = await createMeasureSet("Phase 1");
        await reorder([first.id, defaultMeasureSet.id]);

        const appended = await createMeasureSet("Phase 2");

        expect(appended.position).toBe(2);
    });

    it("should reject ids that are not an exact permutation and change nothing", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);
        const first = await createMeasureSet("Phase 1");
        const otherProjectId = await createProject();
        const foreign = await getDefaultMeasureSet(otherProjectId);

        const invalidOrders = [
            [first.id],
            [first.id, defaultMeasureSet.id, foreign.id],
            [first.id, foreign.id],
            [first.id, first.id],
            [],
        ];
        for (const invalidOrder of invalidOrders) {
            const response = await reorder(invalidOrder);
            expect(response.statusCode).toEqual(400);
        }

        const persisted = await listMeasureSets();
        expect(persisted.map((measureSet) => measureSet.id)).toEqual([defaultMeasureSet.id, first.id]);
    });

    it("should reject a malformed body", async () => {
        for (const measureSetIds of [undefined, "1,2", [1, "a"], [1.5]]) {
            const response = await reorder(measureSetIds);
            expect(response.statusCode).toEqual(400);
            expect(response.body.validationErrors).toBeDefined();
        }
    });
});

describe("delete a measure set", () => {
    it("should delete a set and move its measures to the default set", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);
        const measureSet = await createMeasureSet("Phase 1");
        const measure = await createMeasure("Firewall", measureSet.id);
        expect(measure.measureSetId).toBe(measureSet.id);

        const response = await request(app)
            .delete(`${measureSetsUrl()}/${measureSet.id}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(204);
        expect((await listMeasureSets()).map((set) => set.id)).toEqual([defaultMeasureSet.id]);

        const measuresResponse = await request(app)
            .get(`/api/projects/${projectId}/system/measures`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(measuresResponse.body).toHaveLength(1);
        expect(measuresResponse.body[0]).toMatchObject({ id: measure.id, measureSetId: defaultMeasureSet.id });
    });

    it("should close the gap in the positions", async () => {
        const first = await createMeasureSet("Phase 1");
        await createMeasureSet("Phase 2");
        await createMeasureSet("Phase 3");

        await request(app)
            .delete(`${measureSetsUrl()}/${first.id}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        const sets = await listMeasureSets();
        expect(sets.map((measureSet) => measureSet.name)).toEqual(["Default", "Phase 2", "Phase 3"]);
        expect(sets.map((measureSet) => measureSet.position)).toEqual([0, 1, 2]);
    });

    it("should not delete the default set", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);

        const response = await request(app)
            .delete(`${measureSetsUrl()}/${defaultMeasureSet.id}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(400);
        expect(await listMeasureSets()).toHaveLength(1);
    });

    it("should not delete the default set after it was renamed and moved", async () => {
        const defaultMeasureSet = await getDefaultMeasureSet(projectId);
        const first = await createMeasureSet("Phase 1");
        await reorder([first.id, defaultMeasureSet.id]);

        const response = await request(app)
            .delete(`${measureSetsUrl()}/${defaultMeasureSet.id}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(400);
    });

    it("should not delete a nonexistent set", async () => {
        const response = await request(app)
            .delete(`${measureSetsUrl()}/2147483647`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(404);
    });

    it("should not delete a set through another project", async () => {
        const otherProjectId = await createProject();
        const measureSet = await createMeasureSet("Phase 1");

        const response = await request(app)
            .delete(`${measureSetsUrl(otherProjectId)}/${measureSet.id}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(400);
        expect(await listMeasureSets()).toHaveLength(2);
    });
});

describe("roles", () => {
    it("should let a viewer read the sets but not change them", async () => {
        const measureSet = await createMeasureSet("Phase 1");
        await setProjectRole(USER_ROLES.VIEWER);

        const readResponse = await request(app)
            .get(measureSetsUrl())
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(readResponse.statusCode).toEqual(200);

        const createResponse = await request(app)
            .post(measureSetsUrl())
            .send({ name: "Phase 2" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(createResponse.statusCode).toEqual(403);

        const renameResponse = await request(app)
            .put(`${measureSetsUrl()}/${measureSet.id}`)
            .send({ name: "Renamed" })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(renameResponse.statusCode).toEqual(403);

        const reorderResponse = await reorder([measureSet.id]);
        expect(reorderResponse.statusCode).toEqual(403);

        const deleteResponse = await request(app)
            .delete(`${measureSetsUrl()}/${measureSet.id}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(deleteResponse.statusCode).toEqual(403);
    });

    it("should let an editor change the sets", async () => {
        await setProjectRole(USER_ROLES.EDITOR);

        const measureSet = await createMeasureSet("Phase 1");

        const deleteResponse = await request(app)
            .delete(`${measureSetsUrl()}/${measureSet.id}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);
        expect(deleteResponse.statusCode).toEqual(204);
    });

    it("should not expose the sets of a project the user is not a member of", async () => {
        await db.delete(usersProjects).where(eq(usersProjects.projectId, projectId));

        const response = await request(app).get(measureSetsUrl()).set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);

        expect(response.statusCode).toEqual(403);
    });
});

describe("deleting a project", () => {
    it("should delete the sets and measures of the project", async () => {
        const measureSet = await createMeasureSet("Phase 1");
        await createMeasure("Firewall", measureSet.id);
        await createMeasure("Logging");

        const response = await request(app)
            .delete(`/api/projects/${projectId}`)
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.statusCode).toEqual(204);
        expect(await db.select().from(projects).where(eq(projects.id, projectId))).toHaveLength(0);
        expect(await getMeasureSets(projectId)).toHaveLength(0);
    });
});
