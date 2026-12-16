import request from "supertest";
import { desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "#db/index.js";
import {
    assets,
    catalogs,
    catalogThreats,
    genericThreats,
    projects,
    systems,
    threats,
    usersCatalogs,
} from "#db/schema.js";
import { app } from "#server.js";
import {
    allocateNumbersForRows,
    assignComponentNumbers,
    continueReferenceCountersAfterImport,
    allocateReferenceNumbers,
    allocateThreatNumbers,
} from "#services/project-references.service.js";
import { createAssets } from "#services/assets.service.js";
import { createThreatForGenericThreat, createThreats } from "#services/threats.service.js";
import { createGenericThreat as createGenericThreatRecord } from "#services/generic-threats.service.js";
import { waitUntilBlockedBy } from "./wait-until-blocked.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";
import { MAX_DATABASE_ID } from "#middlewares/input-validations/validator-messages.js";

const VALID_ASSET = {
    name: "Asset",
    description: "Description",
    confidentiality: 1,
    integrity: 2,
    availability: 3,
    confidentialityJustification: "j",
    integrityJustification: "j",
    availabilityJustification: "j",
};

let catalogId: number;
let projectId: number;
let cookies: string[];
let csrfToken: string;

beforeAll(async () => {
    const csrfResponse = await request(app).get("/api/csrf-token");
    csrfToken = csrfResponse.body.token;
    const setCookieHeader = csrfResponse.headers["set-cookie"];
    cookies = setCookieHeader !== undefined ? [setCookieHeader] : [];
    cookies = [...cookies, "accessToken=fakeaccessToken"];
});

const authenticated = (httpRequest: request.Test) => httpRequest.set("X-CSRF-TOKEN", csrfToken).set("Cookie", cookies);

async function createProject(body: object = {}): Promise<number> {
    const response = await authenticated(request(app).post("/api/projects")).send({
        name: "Project",
        description: "d",
        confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
        catalogId,
        ...body,
    });
    return response.body.id;
}

const assetsUrl = (targetProjectId = projectId) => `/api/projects/${targetProjectId}/assets`;
const measuresUrl = () => `/api/projects/${projectId}/system/measures`;

async function createAsset(name: string, extra: object = {}, targetProjectId = projectId) {
    return await authenticated(request(app).post(assetsUrl(targetProjectId))).send({
        ...VALID_ASSET,
        name,
        ...extra,
    });
}

async function createGenericThreat(targetProjectId = projectId): Promise<number> {
    const [catalogThreat] = await db
        .insert(catalogThreats)
        .values({
            name: "Catalog threat",
            description: "d",
            pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
            attacker: ATTACKERS.ADMINISTRATORS,
            probability: 2,
            confidentiality: true,
            integrity: true,
            availability: true,
            catalogId,
        })
        .returning();
    const genericThreat = await createGenericThreatRecord({
        pointOfAttackId: nanoid(),
        name: "Generic threat",
        description: "d",
        pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
        attacker: ATTACKERS.ADMINISTRATORS,
        catalogThreatId: catalogThreat!.id,
        projectId: targetProjectId,
    });
    return genericThreat.id;
}

beforeEach(async () => {
    const [catalog] = await db.insert(catalogs).values({ name: "Catalog", language: LANGUAGES.EN }).returning();
    catalogId = catalog!.id;
    const authResponse = await authenticated(request(app).get("/api/auth/status"));
    await db.insert(usersCatalogs).values({ userId: authResponse.body.data.userId, catalogId, role: USER_ROLES.OWNER });
    projectId = await createProject();
});

describe("project-local reference numbers", () => {
    it("numbers assets per project from 1", async () => {
        const numbers = [];
        for (const name of ["A", "B", "C"]) {
            numbers.push((await createAsset(name)).body.number);
        }
        expect(numbers).toEqual([1, 2, 3]);

        const otherProjectId = await createProject();
        expect((await createAsset("A", {}, otherProjectId)).body.number).toBe(1);
    });

    it("never reuses the number of a deleted asset", async () => {
        await createAsset("A");
        const second = await createAsset("B");
        await authenticated(request(app).delete(`${assetsUrl()}/${second.body.id}`));

        expect((await createAsset("C")).body.number).toBe(3);
    });

    it("ignores a number sent in the create body", async () => {
        const response = await createAsset("A", { number: 999 });
        expect(response.body.number).toBe(1);
    });

    it("keeps the number when an update body sends another one", async () => {
        const created = await createAsset("A");
        const updated = await authenticated(request(app).put(`${assetsUrl()}/${created.body.id}`)).send({
            ...VALID_ASSET,
            name: "Renamed",
            number: 999,
        });

        expect(updated.statusCode).toBe(200);
        expect(updated.body.name).toBe("Renamed");
        expect(updated.body.number).toBe(1);
    });

    it("gives concurrent asset creations distinct consecutive numbers", async () => {
        const responses = await Promise.all(
            Array.from({ length: 10 }, (_, index) => createAsset(`Concurrent ${index}`))
        );

        expect(responses.map((response) => response.body.number).sort((first, second) => first - second)).toEqual([
            1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
        ]);
    });

    it("numbers measures the same way", async () => {
        const createMeasure = (name: string) =>
            authenticated(request(app).post(measuresUrl())).send({
                name,
                description: "d",
                scheduledAt: "2025-01-01",
                catalogMeasureId: null,
                number: 999,
            });
        const first = await createMeasure("A");
        const second = await createMeasure("B");
        await authenticated(request(app).delete(`${measuresUrl()}/${second.body.id}`));
        const third = await createMeasure("C");

        expect([first.body.number, third.body.number]).toEqual([1, 3]);

        const updated = await authenticated(request(app).put(`${measuresUrl()}/${first.body.id}`)).send({
            name: "A",
            description: "d",
            scheduledAt: "2025-01-01",
            number: 999,
        });
        expect(updated.body.number).toBe(1);
    });

    const threatUrl = (genericThreatId: number) => `/api/projects/${projectId}/system/threats/${genericThreatId}`;

    async function createThreatNumbers(genericThreatId: number, count: number): Promise<number[]> {
        const numbers = [];
        for (let index = 0; index < count; index++) {
            numbers.push((await authenticated(request(app).post(threatUrl(genericThreatId))).send({})).body.number);
        }
        return numbers;
    }

    async function buildThreatData(genericThreatId: number, name: string) {
        const [genericThreat] = await db.select().from(genericThreats).where(eq(genericThreats.id, genericThreatId));
        return {
            pointOfAttackId: genericThreat!.pointOfAttackId,
            name,
            description: "d",
            pointOfAttack: genericThreat!.pointOfAttack,
            attacker: genericThreat!.attacker,
            probability: 2,
            confidentiality: true,
            integrity: true,
            availability: true,
            status: THREAT_STATUSES.NEW,
            genericThreatId,
            projectId,
        };
    }

    it("numbers generic threats per project from 1", async () => {
        const first = await createGenericThreat();
        const second = await createGenericThreat();
        const otherProjectId = await createProject();
        const other = await createGenericThreat(otherProjectId);

        const rows = await db.select().from(genericThreats).where(eq(genericThreats.projectId, projectId));
        expect(rows.sort((left, right) => left.id - right.id).map((row) => [row.id, row.number])).toEqual([
            [first, 1],
            [second, 2],
        ]);
        const [otherRow] = await db.select().from(genericThreats).where(eq(genericThreats.id, other));
        expect(otherRow!.number).toBe(1);
    });

    it("numbers threats per generic threat", async () => {
        const firstGenericThreatId = await createGenericThreat();
        const secondGenericThreatId = await createGenericThreat();

        expect(await createThreatNumbers(firstGenericThreatId, 2)).toEqual([1, 2]);
        expect(await createThreatNumbers(secondGenericThreatId, 2)).toEqual([1, 2]);
    });

    it("never reuses a deleted threat number within its generic threat", async () => {
        const genericThreatId = await createGenericThreat();
        await createThreatNumbers(genericThreatId, 2);
        const [highest] = await db
            .select()
            .from(threats)
            .where(eq(threats.genericThreatId, genericThreatId))
            .orderBy(desc(threats.number));
        await authenticated(request(app).delete(`/api/projects/${projectId}/system/threats/${highest!.id}`));

        expect(await createThreatNumbers(genericThreatId, 1)).toEqual([3]);
    });

    it("never reuses a generic threat number", async () => {
        await createGenericThreat();
        const second = await createGenericThreat();
        await db.delete(genericThreats).where(eq(genericThreats.id, second));

        const third = await createGenericThreat();
        const [row] = await db.select().from(genericThreats).where(eq(genericThreats.id, third));
        expect(row!.number).toBe(3);
    });

    it("createThreats numbers each generic threat's block in payload order", async () => {
        const firstGenericThreatId = await createGenericThreat();
        const secondGenericThreatId = await createGenericThreat();

        const created = await db.transaction(async (transaction) =>
            createThreats(
                [
                    await buildThreatData(secondGenericThreatId, "A"),
                    await buildThreatData(firstGenericThreatId, "B"),
                    await buildThreatData(secondGenericThreatId, "C"),
                ],
                transaction
            )
        );

        expect(created.map((threat) => [threat.name, threat.genericThreatId, threat.number])).toEqual([
            ["A", secondGenericThreatId, 1],
            ["B", firstGenericThreatId, 1],
            ["C", secondGenericThreatId, 2],
        ]);
        expect(await createThreatNumbers(secondGenericThreatId, 1)).toEqual([3]);
    });

    it("concurrent threat creates on one generic threat get distinct numbers", async () => {
        const genericThreatId = await createGenericThreat();

        const created = await Promise.all([
            createThreatForGenericThreat(genericThreatId),
            createThreatForGenericThreat(genericThreatId),
        ]);

        expect(created.map((threat) => threat.number).sort()).toEqual([1, 2]);
    });

    it("waits for the project row before it locks the generic threat, like a project delete does", async () => {
        const genericThreatId = await createGenericThreat();
        let createdThreat: Promise<unknown> = Promise.resolve();

        await db.transaction(async (projectLockingTransaction) => {
            await projectLockingTransaction.select().from(projects).where(eq(projects.id, projectId)).for("update");
            createdThreat = createThreatForGenericThreat(genericThreatId);
            await waitUntilBlockedBy(projectLockingTransaction);

            const lockedGenericThreats = await projectLockingTransaction
                .select({ id: genericThreats.id })
                .from(genericThreats)
                .where(eq(genericThreats.id, genericThreatId))
                .for("update", { noWait: true });
            expect(lockedGenericThreats).toEqual([{ id: genericThreatId }]);
        });

        await expect(createdThreat).resolves.toMatchObject({ genericThreatId, number: 1 });
    });

    it("ignores client-sent number and nextThreatNumber on generic threat create", async () => {
        const genericThreatId = await createGenericThreat();
        const [existing] = await db.select().from(genericThreats).where(eq(genericThreats.id, genericThreatId));

        const created = await createGenericThreatRecord({
            pointOfAttackId: nanoid(),
            name: "Other",
            description: "d",
            pointOfAttack: existing!.pointOfAttack,
            attacker: existing!.attacker,
            catalogThreatId: existing!.catalogThreatId,
            projectId,
            number: 999,
            nextThreatNumber: 500,
        } as Parameters<typeof createGenericThreatRecord>[0]);

        expect([created.number, created.nextThreatNumber]).toEqual([2, 1]);
    });

    it("updateThreat ignores genericThreatId, projectId, pointOfAttackId, pointOfAttack, attacker and number", async () => {
        const genericThreatId = await createGenericThreat();
        const otherGenericThreatId = await createGenericThreat();
        const otherProjectId = await createProject();
        const created = await authenticated(request(app).post(threatUrl(genericThreatId))).send({});

        const updated = await authenticated(
            request(app).put(`/api/projects/${projectId}/system/threats/${created.body.id}`)
        ).send({
            name: "Renamed",
            description: "d",
            probability: 2,
            confidentiality: true,
            integrity: true,
            availability: true,
            status: THREAT_STATUSES.NEW,
            number: 99,
            genericThreatId: otherGenericThreatId,
            projectId: otherProjectId,
            pointOfAttackId: "other-point-of-attack",
            pointOfAttack: POINTS_OF_ATTACK.USER_INTERFACE,
            attacker: ATTACKERS.SYSTEM_USERS,
        });

        expect(updated.statusCode).toBe(200);
        const [stored] = await db.select().from(threats).where(eq(threats.id, created.body.id));
        expect([
            stored!.name,
            stored!.number,
            stored!.genericThreatId,
            stored!.projectId,
            stored!.pointOfAttackId,
            stored!.pointOfAttack,
            stored!.attacker,
        ]).toEqual([
            "Renamed",
            1,
            genericThreatId,
            projectId,
            created.body.pointOfAttackId,
            POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
            ATTACKERS.ADMINISTRATORS,
        ]);
    });

    it("throws not found when allocating threat numbers for an unknown generic threat", async () => {
        await expect(
            db.transaction((transaction) => allocateThreatNumbers(2_000_000_000, 1, transaction))
        ).rejects.toMatchObject({ statusCode: 404, message: "Generic threat not found" });
    });

    it("answers a conflict for a new threat when its generic threat has no threat references left", async () => {
        const genericThreatId = await createGenericThreat();
        await db
            .update(genericThreats)
            .set({ nextThreatNumber: MAX_DATABASE_ID })
            .where(eq(genericThreats.id, genericThreatId));

        const response = await authenticated(request(app).post(threatUrl(genericThreatId))).send({});

        expect(response.statusCode).toBe(409);
        expect(response.body.message).toBe("This project has no threat references left");
        expect(await db.select().from(threats).where(eq(threats.genericThreatId, genericThreatId))).toEqual([]);
    });

    it("rejects creating assets of different projects in one call", async () => {
        const otherProjectId = await createProject();

        await expect(
            createAssets([
                { ...VALID_ASSET, name: "A", projectId },
                { ...VALID_ASSET, name: "B", projectId: otherProjectId },
            ])
        ).rejects.toThrow("All rows must belong to the same project");
    });

    it("ignores counters sent in project create and update bodies", async () => {
        const seededProjectId = await createProject({ nextAssetNumber: 500 });
        expect((await createAsset("A", {}, seededProjectId)).body.number).toBe(1);
        await createAsset("B", {}, seededProjectId);

        const update = await authenticated(request(app).put(`/api/projects/${seededProjectId}`)).send({
            name: "Project",
            description: "d",
            confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
            lineOfToleranceGreen: 6,
            lineOfToleranceRed: 15,
            nextAssetNumber: 1,
        });
        expect(update.statusCode).toBe(200);

        expect((await createAsset("C", {}, seededProjectId)).body.number).toBe(3);
    });

    it("leaves the counters out of every project response", async () => {
        const projectUrl = `/api/projects/${projectId}`;
        const updateBody = {
            name: "Project",
            description: "d",
            confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
            lineOfToleranceGreen: 6,
            lineOfToleranceRed: 15,
        };
        const folder = await authenticated(request(app).post("/api/folders")).send({ name: "Folder" });
        const folderProjectUrl = `/api/folders/${folder.body.id}/projects/${projectId}`;

        const created = await authenticated(request(app).post("/api/projects")).send({
            name: "Project",
            description: "d",
            confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
            catalogId,
        });
        const listed = await authenticated(request(app).get("/api/projects"));
        const fetched = await authenticated(request(app).get(projectUrl));
        const updated = await authenticated(request(app).put(projectUrl)).send(updateBody);
        const tolerance = await authenticated(request(app).put(`${projectUrl}/lineOfTolerance`)).send({
            lineOfToleranceGreen: 6,
            lineOfToleranceRed: 15,
        });
        const filed = await authenticated(request(app).put(folderProjectUrl));
        const ungrouped = await authenticated(request(app).delete(folderProjectUrl));
        const report = await authenticated(request(app).get(`${projectUrl}/report`));

        const projectBodies = [
            created.body,
            ...listed.body,
            fetched.body,
            updated.body,
            tolerance.body,
            filed.body,
            ungrouped.body,
            report.body.project,
        ];
        for (const projectBody of projectBodies) {
            expect(projectBody.id).toEqual(expect.any(Number));
            expect(Object.keys(projectBody)).not.toEqual(
                expect.arrayContaining([expect.stringMatching(/^next\w*Number$/)])
            );
        }
    });

    it("returns no numbers for a count of 0", async () => {
        const numbers = await db.transaction((transaction) =>
            allocateReferenceNumbers(projectId, "asset", 0, transaction)
        );
        expect(numbers).toEqual([]);
        expect((await createAsset("A")).body.number).toBe(1);
    });

    it("throws not found for an unknown project", async () => {
        await expect(
            db.transaction((transaction) => allocateReferenceNumbers(2_000_000_000, "asset", 1, transaction))
        ).rejects.toMatchObject({ statusCode: 404, message: "Project not found" });
    });
});

describe("allocateNumbersForRows", () => {
    it("returns no numbers for no rows and leaves the counter alone", async () => {
        const numbers = await db.transaction((transaction) => allocateNumbersForRows([], "asset", transaction));

        expect(numbers).toEqual([]);
        const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
        expect(project!.nextAssetNumber).toBe(1);
    });

    it("numbers rows of one project in order", async () => {
        const numbers = await db.transaction((transaction) =>
            allocateNumbersForRows([{ projectId }, { projectId }], "measure", transaction)
        );

        expect(numbers).toEqual([1, 2]);
    });

    it("rejects rows of two projects", async () => {
        const otherProjectId = await createProject();

        await expect(
            db.transaction((transaction) =>
                allocateNumbersForRows([{ projectId }, { projectId: otherProjectId }], "asset", transaction)
            )
        ).rejects.toThrow("All rows must belong to the same project");
    });
});

describe("continueReferenceCountersAfterImport", () => {
    it("continues every counter after the highest imported number", async () => {
        const otherProjectId = await createProject();
        const importedAsset = { ...VALID_ASSET, projectId };
        await db.insert(assets).values([
            { ...importedAsset, number: 1 },
            { ...importedAsset, number: 3 },
        ]);
        const catalogThreat = await db
            .insert(catalogThreats)
            .values({
                name: "Catalog threat",
                description: "d",
                pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                attacker: ATTACKERS.ADMINISTRATORS,
                probability: 2,
                confidentiality: true,
                integrity: true,
                availability: true,
                catalogId,
            })
            .returning();
        const [importedGenericThreat] = await db
            .insert(genericThreats)
            .values({
                pointOfAttackId: nanoid(),
                name: "Imported",
                description: "d",
                pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
                attacker: ATTACKERS.ADMINISTRATORS,
                number: 5,
                catalogThreatId: catalogThreat[0]!.id,
                projectId,
            })
            .returning();
        const threatData = await buildThreatDataFor(importedGenericThreat!.id, "Imported threat");
        await db.insert(threats).values([
            { ...threatData, number: 1 },
            { ...threatData, number: 4 },
        ]);
        const component = (componentId: string, number: number) => ({ id: componentId, number }) as never;
        await db
            .update(systems)
            .set({
                data: {
                    connections: [],
                    components: [component("a", 2), component("b", 7)],
                    pointsOfAttack: [],
                    connectionPoints: [],
                    lastAutoSaveDate: "2025-01-01",
                },
            })
            .where(eq(systems.projectId, projectId));

        await db.transaction((transaction) => continueReferenceCountersAfterImport(projectId, transaction));

        expect((await createAsset("New")).body.number).toBe(4);
        const newGenericThreatId = await createGenericThreat();
        const [newGenericThreat] = await db
            .select()
            .from(genericThreats)
            .where(eq(genericThreats.id, newGenericThreatId));
        expect(newGenericThreat!.number).toBe(6);
        const threatResponse = await authenticated(
            request(app).post(`/api/projects/${projectId}/system/threats/${importedGenericThreat!.id}`)
        ).send({});
        expect(threatResponse.body.number).toBe(5);
        const [numbered] = await db.transaction((transaction) =>
            assignComponentNumbers([], [{ id: "c" } as never], projectId, transaction)
        );
        expect(numbered!.number).toBe(8);
        const [other] = await db.select().from(projects).where(eq(projects.id, otherProjectId));
        expect([other!.nextAssetNumber, other!.nextGenericThreatNumber, other!.nextComponentNumber]).toEqual([1, 1, 1]);
    });

    it("starts every counter at 1 for a project without rows or a system", async () => {
        await db.transaction((transaction) => continueReferenceCountersAfterImport(projectId, transaction));

        const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
        expect([
            project!.nextAssetNumber,
            project!.nextGenericThreatNumber,
            project!.nextMeasureNumber,
            project!.nextComponentNumber,
        ]).toEqual([1, 1, 1, 1]);
    });
});

async function buildThreatDataFor(genericThreatId: number, name: string) {
    const [genericThreat] = await db.select().from(genericThreats).where(eq(genericThreats.id, genericThreatId));
    return {
        pointOfAttackId: genericThreat!.pointOfAttackId,
        name,
        description: "d",
        pointOfAttack: genericThreat!.pointOfAttack,
        attacker: genericThreat!.attacker,
        probability: 2,
        confidentiality: true,
        integrity: true,
        availability: true,
        genericThreatId,
        projectId,
    };
}
