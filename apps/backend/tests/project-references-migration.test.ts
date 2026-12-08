import { databaseConfig } from "#config/config.js";
import { Client } from "pg";
import * as fs from "node:fs/promises";
import * as path from "node:path";

const MIGRATION_DATABASE = "threatsea_migration_test";
const DRIZZLE_DIRECTORY = path.resolve(import.meta.dirname, "../drizzle");
const REFERENCES_MIGRATION = "0012_project-local-references";

let administrationClient: Client;
let client: Client;

async function runMigrationFile(tag: string) {
    await client.query(await fs.readFile(path.join(DRIZZLE_DIRECTORY, `${tag}.sql`), "utf-8"));
}

beforeAll(async () => {
    administrationClient = new Client({ ...databaseConfig, database: "postgres" });
    await administrationClient.connect();
    await administrationClient.query(`DROP DATABASE IF EXISTS "${MIGRATION_DATABASE}"`);
    await administrationClient.query(`CREATE DATABASE "${MIGRATION_DATABASE}"`);

    client = new Client({ ...databaseConfig, database: MIGRATION_DATABASE });
    await client.connect();

    const journal = JSON.parse(await fs.readFile(path.join(DRIZZLE_DIRECTORY, "meta/_journal.json"), "utf-8")) as {
        entries: { idx: number; tag: string }[];
    };
    const referencesEntry = journal.entries.find((entry) => entry.tag === REFERENCES_MIGRATION);
    if (!referencesEntry) {
        throw new Error(`${REFERENCES_MIGRATION} is missing from the migration journal`);
    }
    for (const entry of journal.entries.filter((candidate) => candidate.idx < referencesEntry.idx)) {
        await runMigrationFile(entry.tag);
    }

    await client.query(
        `INSERT INTO "catalogs" ("id", "name", "language") OVERRIDING SYSTEM VALUE VALUES (1, 'Catalog', 'EN')`
    );
    await client.query(
        `INSERT INTO "catalog_threats" ("id", "name", "description", "pointOfAttack", "attacker", "probability", "confidentiality", "integrity", "availability", "catalogId")
         OVERRIDING SYSTEM VALUE
         VALUES (1, 'Catalog threat', 'd', 'COMMUNICATION_INTERFACES', 'ADMINISTRATORS', 2, true, true, true, 1)`
    );
    for (const projectId of [1, 2, 3, 4, 5, 6]) {
        await client.query(
            `INSERT INTO "projects" ("id", "name", "description", "catalogId") OVERRIDING SYSTEM VALUE VALUES ($1, 'Project', 'd', 1)`,
            [projectId]
        );
    }

    const insertAsset = (assetId: number, projectId: number) =>
        client.query(
            `INSERT INTO "assets" ("id", "name", "description", "confidentiality", "integrity", "availability", "confidentialityJustification", "integrityJustification", "availabilityJustification", "projectId")
             OVERRIDING SYSTEM VALUE VALUES ($1, $2, 'd', 1, 1, 1, '', '', '', $3)`,
            [assetId, `Asset ${assetId}`, projectId]
        );
    for (const assetId of [30, 10, 20]) {
        await insertAsset(assetId, 1);
    }
    await insertAsset(40, 2);

    for (const measureId of [7, 5]) {
        await client.query(
            `INSERT INTO "measures" ("id", "name", "description", "scheduledAt", "projectId")
             OVERRIDING SYSTEM VALUE VALUES ($1, $2, 'd', '2025-01-01', 1)`,
            [measureId, `Measure ${measureId}`]
        );
    }

    const insertGenericThreat = (genericThreatId: number, projectId: number) =>
        client.query(
            `INSERT INTO "generic_threats" ("id", "pointOfAttackId", "name", "description", "pointOfAttack", "attacker", "catalogThreatId", "projectId")
             OVERRIDING SYSTEM VALUE VALUES ($1, $2, 'Generic', 'd', 'COMMUNICATION_INTERFACES', 'ADMINISTRATORS', 1, $3)`,
            [genericThreatId, `poa-${genericThreatId}`, projectId]
        );
    for (const [genericThreatId, projectId] of [
        [1, 1],
        [2, 1],
        [3, 2],
        [4, 1],
    ] as const) {
        await insertGenericThreat(genericThreatId, projectId);
    }
    for (const [threatId, genericThreatId, projectId] of [
        [11, 1, 1],
        [10, 1, 1],
        [12, 2, 1],
        [13, 3, 2],
    ] as const) {
        await client.query(
            `INSERT INTO "threats" ("id", "pointOfAttackId", "name", "description", "pointOfAttack", "attacker", "probability", "confidentiality", "integrity", "availability", "genericThreatId", "projectId")
             OVERRIDING SYSTEM VALUE
             VALUES ($1, $2, $3, 'd', 'COMMUNICATION_INTERFACES', 'ADMINISTRATORS', 2, true, true, true, $4, $5)`,
            [threatId, `poa-${genericThreatId}`, `Threat ${threatId}`, genericThreatId, projectId]
        );
    }

    const insertSystem = (projectId: number, data: object | null) =>
        client.query(`INSERT INTO "systems" ("projectId", "data") VALUES ($1, $2::jsonb)`, [
            projectId,
            data === null ? null : JSON.stringify(data),
        ]);
    await insertSystem(1, {
        components: [
            { id: "x", name: "X" },
            { id: "y", name: "Y" },
        ],
        connections: [],
    });
    await insertSystem(2, null);
    await insertSystem(3, { components: [] });
    await insertSystem(4, { connections: [] });
    await insertSystem(5, { components: [null, { id: "z", name: "Z" }, "text"] });
    await insertSystem(6, { components: null });

    await runMigrationFile(REFERENCES_MIGRATION);
});

afterAll(async () => {
    await client?.end();
    await administrationClient?.query(`DROP DATABASE IF EXISTS "${MIGRATION_DATABASE}"`);
    await administrationClient?.end();
});

describe("project-local references migration", () => {
    it("numbers assets and measures per project in order of database id", async () => {
        const assetRows = await client.query(`SELECT "id", "number" FROM "assets" ORDER BY "id"`);
        expect(assetRows.rows).toEqual([
            { id: 10, number: 1 },
            { id: 20, number: 2 },
            { id: 30, number: 3 },
            { id: 40, number: 1 },
        ]);

        const measureRows = await client.query(`SELECT "id", "number" FROM "measures" ORDER BY "id"`);
        expect(measureRows.rows).toEqual([
            { id: 5, number: 1 },
            { id: 7, number: 2 },
        ]);
    });

    it("numbers generic threats per project in order of database id", async () => {
        const rows = await client.query(`SELECT "id", "number" FROM "generic_threats" ORDER BY "id"`);
        expect(rows.rows).toEqual([
            { id: 1, number: 1 },
            { id: 2, number: 2 },
            { id: 3, number: 1 },
            { id: 4, number: 3 },
        ]);
    });

    it("numbers threats per generic threat in order of database id", async () => {
        const rows = await client.query(`SELECT "id", "number" FROM "threats" ORDER BY "id"`);
        expect(rows.rows).toEqual([
            { id: 10, number: 1 },
            { id: 11, number: 2 },
            { id: 12, number: 1 },
            { id: 13, number: 1 },
        ]);
    });

    it("sets each generic threat's threat counter to its highest threat number plus one", async () => {
        const rows = await client.query(`SELECT "id", "next_threat_number" FROM "generic_threats" ORDER BY "id"`);
        expect(rows.rows).toEqual([
            { id: 1, next_threat_number: 3 },
            { id: 2, next_threat_number: 2 },
            { id: 3, next_threat_number: 2 },
            { id: 4, next_threat_number: 1 },
        ]);
    });

    it("numbers components in stored system order", async () => {
        const system = await client.query(`SELECT "data" FROM "systems" WHERE "projectId" = 1`);
        expect(
            system.rows[0].data.components.map((component: { id: string; number: number }) => [
                component.id,
                component.number,
            ])
        ).toEqual([
            ["x", 1],
            ["y", 2],
        ]);
    });

    it("leaves systems without components untouched", async () => {
        const systems = await client.query(
            `SELECT "projectId", "data" FROM "systems" WHERE "projectId" IN (2, 3, 4, 6) ORDER BY "projectId"`
        );
        expect(systems.rows).toEqual([
            { projectId: 2, data: null },
            { projectId: 3, data: { components: [] } },
            { projectId: 4, data: { connections: [] } },
            { projectId: 6, data: { components: null } },
        ]);
    });

    it("numbers a component by its position and keeps entries that are not objects as they are", async () => {
        const system = await client.query(`SELECT "data" FROM "systems" WHERE "projectId" = 5`);
        expect(system.rows[0].data.components).toEqual([null, { id: "z", name: "Z", number: 2 }, "text"]);
    });

    it("sets each counter to the highest assigned number plus one, or 1 when the project has none", async () => {
        const projects = await client.query(
            `SELECT "id", "next_asset_number", "next_generic_threat_number", "next_measure_number", "next_component_number" FROM "projects" ORDER BY "id"`
        );
        expect(projects.rows).toEqual([
            {
                id: 1,
                next_asset_number: 4,
                next_generic_threat_number: 4,
                next_measure_number: 3,
                next_component_number: 3,
            },
            {
                id: 2,
                next_asset_number: 2,
                next_generic_threat_number: 2,
                next_measure_number: 1,
                next_component_number: 1,
            },
            {
                id: 3,
                next_asset_number: 1,
                next_generic_threat_number: 1,
                next_measure_number: 1,
                next_component_number: 1,
            },
            {
                id: 4,
                next_asset_number: 1,
                next_generic_threat_number: 1,
                next_measure_number: 1,
                next_component_number: 1,
            },
            {
                id: 5,
                next_asset_number: 1,
                next_generic_threat_number: 1,
                next_measure_number: 1,
                next_component_number: 4,
            },
            {
                id: 6,
                next_asset_number: 1,
                next_generic_threat_number: 1,
                next_measure_number: 1,
                next_component_number: 1,
            },
        ]);
    });

    it("rejects a second asset with the same number in one project", async () => {
        await expect(
            client.query(
                `INSERT INTO "assets" ("name", "description", "confidentiality", "integrity", "availability", "confidentialityJustification", "integrityJustification", "availabilityJustification", "projectId", "number")
                 VALUES ('Duplicate', 'd', 1, 1, 1, '', '', '', 1, 1)`
            )
        ).rejects.toThrow(/assets_project_id_number_unique/);
    });
});
