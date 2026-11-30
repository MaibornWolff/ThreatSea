/**
 * Tests that the system save hands out project-local component numbers: new components get
 * the next number, stored numbers are kept, client numbers are ignored, and numbers are never reused.
 */
import request from "supertest";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";
import { db } from "#db/index.js";
import { assets, catalogs, catalogThreats, projects, systems, usersCatalogs } from "#db/schema.js";
import { app } from "#server.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import type { Component, PointOfAttack, SystemData } from "#types/system.types.js";
import { updateSystem } from "#services/updateSystem.service.js";
import { getGenericThreatsByProjectId } from "#services/generic-threats.service.js";
import { getThreatsByProjectId } from "#services/threats.service.js";
import { waitUntilBlockedBy } from "./wait-until-blocked.js";

let projectId: number;
let catalogId: number;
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

beforeEach(async () => {
    const catalog = (await db.insert(catalogs).values({ name: "Catalog", language: LANGUAGES.EN }).returning()).at(0)!;
    catalogId = catalog.id;

    const authResponse = await request(app)
        .get("/api/auth/status")
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    await db
        .insert(usersCatalogs)
        .values({ userId: authResponse.body.data.userId, catalogId: catalog.id, role: USER_ROLES.OWNER });

    const projectResponse = await request(app)
        .post("/api/projects")
        .send({
            name: "Project",
            description: "d",
            confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
            catalogId: catalog.id,
        })
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);
    projectId = projectResponse.body.id;
});

const makeComponent = (name: string, overrides: Partial<Component> = {}): Component => ({
    id: nanoid(),
    name,
    type: 1,
    x: 0,
    y: 0,
    gridX: 0,
    gridY: 0,
    width: 100,
    height: 100,
    selected: false,
    projectId,
    symbol: "",
    ...overrides,
});

const makePointOfAttack = (assetIds: number[]): PointOfAttack => ({
    id: nanoid(),
    name: null,
    type: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
    componentId: null,
    connectionId: null,
    projectId,
    connectionPointId: null,
    assets: assetIds,
});

const systemWith = (components: Component[], pointsOfAttack: PointOfAttack[] = []): SystemData => ({
    connections: [],
    components,
    pointsOfAttack,
    connectionPoints: [],
    lastAutoSaveDate: new Date().toISOString(),
});

const saveComponents = (components: Component[]) => updateSystem(projectId, { data: systemWith(components) });

const putSystem = (body: object) =>
    request(app)
        .put(`/api/projects/${projectId}/system`)
        .send(body)
        .set("X-CSRF-TOKEN", csrfToken)
        .set("Cookie", cookies);

const numbersByName = (system: { data: SystemData | null }) =>
    Object.fromEntries(system.data!.components.map((component) => [component.name, component.number]));

describe("updateSystem component numbering", () => {
    it("numbers new components in payload order from 1", async () => {
        const saved = await saveComponents([makeComponent("a"), makeComponent("b")]);

        expect(saved.data!.components.map((component) => component.number)).toEqual([1, 2]);
    });

    it("keeps stored numbers and numbers only the new component", async () => {
        const componentA = makeComponent("a");
        const componentB = makeComponent("b");
        await saveComponents([componentA, componentB]);

        const saved = await saveComponents([componentB, makeComponent("c"), componentA]);

        expect(numbersByName(saved)).toEqual({ a: 1, b: 2, c: 3 });
        expect(saved.data!.components.map((component) => component.name)).toEqual(["b", "c", "a"]);
    });

    it("overwrites numbers the client sends", async () => {
        const componentA = makeComponent("a");
        await saveComponents([componentA]);

        const saved = await saveComponents([{ ...componentA, number: 7 }, makeComponent("b", { number: 99 })]);

        expect(numbersByName(saved)).toEqual({ a: 1, b: 2 });
    });

    it("never reuses a deleted component's number", async () => {
        const componentA = makeComponent("a");
        await saveComponents([componentA, makeComponent("b")]);
        await saveComponents([componentA]);

        const saved = await saveComponents([componentA, makeComponent("c")]);

        expect(numbersByName(saved)).toEqual({ a: 1, c: 3 });
    });

    it("gives a pasted copy (new id) its own number", async () => {
        const componentA = makeComponent("a");
        await saveComponents([componentA]);

        const saved = await saveComponents([componentA, { ...componentA, id: nanoid() }]);

        expect(saved.data!.components.map((component) => component.number)).toEqual([1, 2]);
    });

    it("rejects a payload in which a component id appears twice", async () => {
        const component = makeComponent("a");

        await expect(saveComponents([component, component])).rejects.toThrow(
            `Component id "${component.id}" is used more than once`
        );
    });

    it.each([undefined, "", 7])("rejects a component whose id is %s", async (componentId) => {
        await expect(saveComponents([makeComponent("a", { id: componentId as unknown as string })])).rejects.toThrow(
            "Every component needs a non-empty id"
        );
    });

    it("gives a deleted component a new number when it comes back with the same id", async () => {
        const component = makeComponent("a");
        await saveComponents([component]);
        await saveComponents([]);

        const saved = await saveComponents([component]);

        expect(numbersByName(saved)).toEqual({ a: 2 });
    });

    it("gives components a new number after the system was wiped with data: null", async () => {
        const component = makeComponent("a");
        await saveComponents([component]);
        await updateSystem(projectId, { data: null });

        const saved = await saveComponents([component]);

        expect(numbersByName(saved)).toEqual({ a: 2 });
    });

    it("saves an empty component list on a system that has no data yet", async () => {
        const saved = await saveComponents([]);

        expect(saved.data!.components).toEqual([]);
    });

    it("saves data sent without a components array", async () => {
        const response = await putSystem({ data: { connections: [] }, image: null });

        expect(response.status).toBe(200);
        const stored = await db.query.systems.findFirst({ where: eq(systems.projectId, projectId) });
        expect(stored!.data!.components).toEqual([]);
    });

    it("answers 400 when two components share an id", async () => {
        const component = makeComponent("a");

        const response = await putSystem({ data: systemWith([component, component]), image: null });

        expect(response.status).toBe(400);
        expect(JSON.stringify(response.body)).toContain(component.id);
    });

    it("answers 200 for data: null", async () => {
        const response = await putSystem({ data: null, image: null });

        expect(response.status).toBe(200);
    });

    it("numbers a component once when two saves with it run concurrently", async () => {
        const componentA = makeComponent("a");

        await Promise.all([saveComponents([componentA]), saveComponents([componentA])]);

        const stored = await db.query.systems.findFirst({ where: eq(systems.projectId, projectId) });
        expect(stored!.data!.components.map((component) => component.number)).toEqual([1]);
        const saved = await saveComponents([componentA, makeComponent("b")]);
        expect(numbersByName(saved)).toEqual({ a: 1, b: 2 });
    });

    it("leaves a null system payload untouched", async () => {
        const saved = await updateSystem(projectId, { data: null });

        expect(saved.data).toBeNull();
        const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
        expect(project!.nextComponentNumber).toBe(1);
    });

    it("returns the numbers in the save response", async () => {
        const response = await request(app)
            .put(`/api/projects/${projectId}/system`)
            .send({ data: systemWith([makeComponent("a"), makeComponent("b")]), image: null })
            .set("X-CSRF-TOKEN", csrfToken)
            .set("Cookie", cookies);

        expect(response.status).toBe(200);
        expect(response.body.data.components.map((component: Component) => component.number)).toEqual([1, 2]);
    });

    it("numbers regenerated generic threats from the project counter and their threats from 1", async () => {
        await db.insert(catalogThreats).values([
            {
                catalogId,
                name: "Catalog Threat 1",
                description: "d",
                pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                attacker: ATTACKERS.ADMINISTRATORS,
                probability: 2,
                confidentiality: true,
                integrity: false,
                availability: true,
            },
        ]);
        const assetId = (
            await db
                .insert(assets)
                .values({
                    number: 100,
                    name: "Asset",
                    description: "",
                    confidentiality: 1,
                    integrity: 1,
                    availability: 1,
                    confidentialityJustification: "",
                    integrityJustification: "",
                    availabilityJustification: "",
                    projectId,
                })
                .returning()
        ).at(0)!.id;
        const firstPointOfAttack = makePointOfAttack([assetId]);
        await updateSystem(projectId, { data: systemWith([], [firstPointOfAttack]) });
        const firstThreatNumbers = (await getThreatsByProjectId(projectId)).map((threat) => threat.number);
        expect(firstThreatNumbers).toEqual([1]);

        await updateSystem(projectId, { data: systemWith([], [makePointOfAttack([assetId])]) });

        const threatNumbers = (await getThreatsByProjectId(projectId)).map((threat) => threat.number);
        expect(threatNumbers).toEqual([1]);
        const genericThreatNumbers = (await getGenericThreatsByProjectId(projectId)).map(
            (genericThreat) => genericThreat.number
        );
        expect(genericThreatNumbers).toEqual([2]);
    });

    it("waits for the project row before it locks the system row, like a project delete does", async () => {
        let savedSystem: Promise<unknown> = Promise.resolve();

        await db.transaction(async (projectLockingTransaction) => {
            await projectLockingTransaction.select().from(projects).where(eq(projects.id, projectId)).for("update");
            savedSystem = saveComponents([makeComponent("a")]);
            await waitUntilBlockedBy(projectLockingTransaction);

            const lockedSystems = await projectLockingTransaction
                .select({ projectId: systems.projectId })
                .from(systems)
                .where(eq(systems.projectId, projectId))
                .for("update", { noWait: true });
            expect(lockedSystems).toEqual([{ projectId }]);
        });

        await expect(savedSystem).resolves.toMatchObject({ projectId });
    });
});
