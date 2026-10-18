import request from "supertest";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "#db/index.js";
import { catalogs, catalogThreats, genericThreats, usersCatalogs } from "#db/schema.js";
import { app } from "#server.js";
import { allocateReferenceNumbers } from "#services/project-references.service.js";
import { createThreats } from "#services/threats.service.js";
import { LANGUAGES } from "#types/languages.type.js";
import { USER_ROLES } from "#types/user-roles.types.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { ATTACKERS } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS } from "#types/confidentiality-levels.types.js";
import { THREAT_STATUSES } from "#types/threat-statuses.types.js";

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

async function createGenericThreat(): Promise<number> {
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
    const [genericThreat] = await db
        .insert(genericThreats)
        .values({
            pointOfAttackId: nanoid(),
            name: "Generic threat",
            description: "d",
            pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
            attacker: ATTACKERS.ADMINISTRATORS,
            catalogThreatId: catalogThreat!.id,
            projectId,
        })
        .returning();
    return genericThreat!.id;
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

    it("numbers threats created through the threat endpoint", async () => {
        const genericThreatId = await createGenericThreat();
        const url = `/api/projects/${projectId}/system/threats/${genericThreatId}`;
        const first = await authenticated(request(app).post(url)).send({ number: 999 });
        const second = await authenticated(request(app).post(url)).send({});

        expect([first.body.number, second.body.number]).toEqual([1, 2]);

        const updated = await authenticated(
            request(app).put(`/api/projects/${projectId}/system/threats/${second.body.id}`)
        ).send({
            name: "Renamed",
            description: "d",
            probability: 2,
            confidentiality: true,
            integrity: true,
            availability: true,
            status: THREAT_STATUSES.NEW,
            number: 999,
        });
        expect(updated.body.number).toBe(2);
    });

    it("allocates a block of consecutive numbers for createThreats", async () => {
        const genericThreatId = await createGenericThreat();
        const url = `/api/projects/${projectId}/system/threats/${genericThreatId}`;
        await authenticated(request(app).post(url)).send({});
        const [genericThreat] = await db.select().from(genericThreats).where(eq(genericThreats.id, genericThreatId));

        const threatData = (name: string) => ({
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
        });

        const created = await db.transaction((transaction) =>
            createThreats([threatData("A"), threatData("B"), threatData("C")], transaction)
        );
        expect(created.map((threat) => threat.number)).toEqual([2, 3, 4]);

        const next = await authenticated(request(app).post(url)).send({});
        expect(next.body.number).toBe(5);
    });

    it("rejects createThreats rows that span several projects", async () => {
        const genericThreatId = await createGenericThreat();
        const row = (rowProjectId: number) => ({
            pointOfAttackId: "poa",
            name: "T",
            description: "d",
            pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
            attacker: ATTACKERS.ADMINISTRATORS,
            probability: 2,
            confidentiality: true,
            integrity: true,
            availability: true,
            genericThreatId,
            projectId: rowProjectId,
        });

        await expect(createThreats([row(projectId), row(projectId + 1)])).rejects.toThrow();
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
        ).rejects.toThrow("Project not found");
    });
});
