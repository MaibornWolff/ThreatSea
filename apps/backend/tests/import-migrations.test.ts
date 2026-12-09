/**
 * Unit tests for the upgrade of old exports to the current data model applied on import.
 *
 * The v3 (flat threats) step mirrors the 0010 database migration, so these assert the same split:
 * catalogue-derived generic threats + flat-derived threats. The v4 (scheduled measures) step mirrors
 * the 0012 database migration: a default measure set plus one set per scheduled day.
 */
import { describe, expect, it } from "vitest";
import {
    FLAT_THREAT_DATAMODEL_VERSION,
    SCHEDULED_MEASURE_DATAMODEL_VERSION,
    upgradeImportBodyToCurrent,
} from "#controllers/import-migrations.js";
import { DATAMODEL_VERSION } from "#dataModelVersion.js";

const flatThreat = (over: Record<string, unknown>) => ({
    id: 0,
    pointOfAttackId: "poa-instance",
    name: "Flat",
    description: "flat desc",
    pointOfAttack: "DATA_STORAGE_INFRASTRUCTURE",
    attacker: "SYSTEM_USERS",
    probability: 1,
    confidentiality: true,
    integrity: false,
    availability: false,
    doneEditing: false,
    catalogThreatId: 10,
    projectId: 5,
    ...over,
});

describe("upgradeImportBodyToCurrent", () => {
    it("splits a v3 flat export into deduped generic threats + threats (mirrors 0010)", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = {
            datamodelVersion: FLAT_THREAT_DATAMODEL_VERSION,
            catalogThreats: [
                {
                    id: 10,
                    name: "Catalogue name",
                    description: "Catalogue desc",
                    pointOfAttack: "DATA_STORAGE_INFRASTRUCTURE",
                    attacker: "SYSTEM_USERS",
                },
            ],
            threats: [
                flatThreat({ id: 1, pointOfAttackId: "poa-a", name: "Refined A", doneEditing: true, probability: 3 }),
                flatThreat({ id: 2, pointOfAttackId: "poa-a", name: "Refined B" }),
                flatThreat({ id: 3, pointOfAttackId: "poa-b", name: "Refined C" }),
            ],
            measureImpacts: [{ id: 1, threatId: 2, measureId: 1 }],
        };

        upgradeImportBodyToCurrent(body);

        expect(body.datamodelVersion).toBe(DATAMODEL_VERSION);

        // Two flat threats share (catalogThreatId, pointOfAttackId) -> one generic; the third -> another.
        expect(body.genericThreats).toHaveLength(2);
        // Generic identity comes from the catalogue threat, not the (refined) flat threat.
        const genericA = body.genericThreats.find(
            (genericThreat: { pointOfAttackId: string }) => genericThreat.pointOfAttackId === "poa-a"
        );
        expect(genericA.name).toBe("Catalogue name");
        expect(genericA.description).toBe("Catalogue desc");
        expect(genericA.catalogThreatId).toBe(10);
        expect(genericA).not.toHaveProperty("status");

        // One threat per flat threat, ids preserved, generic linkage by group.
        expect(body.threats).toHaveLength(3);
        expect(body.threats.map((threat: { id: number }) => threat.id)).toEqual([1, 2, 3]);
        const [c1, c2, c3] = body.threats;
        expect(c1.genericThreatId).toBe(c2.genericThreatId);
        expect(c3.genericThreatId).not.toBe(c1.genericThreatId);
        // finalized only when done editing AND a protection goal is impacted; threat keeps its own
        // (refined) name; drops catalog/doneEditing.
        expect(c1.status).toBe("finalized");
        expect(c2.status).toBe("new");
        expect(c1.name).toBe("Refined A");
        expect(c1).not.toHaveProperty("catalogThreatId");
        expect(c1).not.toHaveProperty("doneEditing");

        // Measure impacts are untouched (their threatId still points at the preserved threat id).
        expect(body.measureImpacts).toEqual([{ id: 1, threatId: 2, measureId: 1 }]);
    });

    it("maps a done-editing threat with no impacted protection goal to new", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = {
            datamodelVersion: FLAT_THREAT_DATAMODEL_VERSION,
            catalogThreats: [
                {
                    id: 10,
                    name: "Catalogue name",
                    description: "Catalogue desc",
                    pointOfAttack: "DATA_STORAGE_INFRASTRUCTURE",
                    attacker: "SYSTEM_USERS",
                },
            ],
            threats: [
                flatThreat({
                    id: 1,
                    doneEditing: true,
                    confidentiality: false,
                    integrity: false,
                    availability: false,
                }),
            ],
        };

        upgradeImportBodyToCurrent(body);

        expect(body.threats[0].status).toBe("new");
    });

    it("finalizes a done-editing threat with no protection goal but an out-of-scope measure", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = {
            datamodelVersion: FLAT_THREAT_DATAMODEL_VERSION,
            catalogThreats: [
                {
                    id: 10,
                    name: "Catalogue name",
                    description: "Catalogue desc",
                    pointOfAttack: "DATA_STORAGE_INFRASTRUCTURE",
                    attacker: "SYSTEM_USERS",
                },
            ],
            threats: [
                flatThreat({
                    id: 1,
                    doneEditing: true,
                    confidentiality: false,
                    integrity: false,
                    availability: false,
                }),
            ],
            measureImpacts: [{ id: 1, threatId: 1, setsOutOfScope: true }],
        };

        upgradeImportBodyToCurrent(body);

        expect(body.threats[0].status).toBe("finalized");
    });

    it("leaves a current-version body untouched", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = {
            datamodelVersion: DATAMODEL_VERSION,
            genericThreats: [{ id: 1 }],
            threats: [{ id: 1, genericThreatId: 1, status: "new" }],
            measureSets: [{ id: 1, name: "Default", position: 0, isDefault: true }],
            measures: [{ id: 1, measureSetId: 1 }],
        };
        const snapshot = structuredClone(body);
        upgradeImportBodyToCurrent(body);
        expect(body).toEqual(snapshot);
    });
});

const scheduledMeasure = (overrides: Record<string, unknown>) => ({
    id: 0,
    name: "Measure",
    description: "measure desc",
    scheduledAt: "2025-03-01T00:00:00.000Z",
    projectId: 5,
    ...overrides,
});

const v4Body = (overrides: Record<string, unknown> = {}) => ({
    datamodelVersion: SCHEDULED_MEASURE_DATAMODEL_VERSION,
    project: { id: 5 },
    catalog: { language: "EN" },
    measures: [],
    ...overrides,
});

describe("upgradeImportBodyToCurrent (v4 scheduled measures -> measure sets, mirrors 0012)", () => {
    it("creates one set per distinct scheduled day in chronological order after a default set", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = v4Body({
            measures: [
                scheduledMeasure({ id: 1, scheduledAt: "2025-06-15T10:00:00.000Z" }),
                scheduledMeasure({ id: 2, scheduledAt: "2025-03-01T00:00:00.000Z" }),
                scheduledMeasure({ id: 3, scheduledAt: "2025-09-30T23:59:59.000Z" }),
            ],
        });

        upgradeImportBodyToCurrent(body);

        expect(body.datamodelVersion).toBe(DATAMODEL_VERSION);
        expect(body.measureSets).toEqual([
            { id: 1, name: "Default", position: 0, isDefault: true, projectId: 5 },
            { id: 2, name: "2025-03-01", position: 1, isDefault: false, projectId: 5 },
            { id: 3, name: "2025-06-15", position: 2, isDefault: false, projectId: 5 },
            { id: 4, name: "2025-09-30", position: 3, isDefault: false, projectId: 5 },
        ]);
    });

    it("moves each measure into the set of its day and drops scheduledAt", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = v4Body({
            measures: [
                scheduledMeasure({ id: 1, scheduledAt: "2025-06-15T10:00:00.000Z" }),
                scheduledMeasure({ id: 2, scheduledAt: "2025-03-01T00:00:00.000Z" }),
            ],
        });

        upgradeImportBodyToCurrent(body);

        expect(body.measures).toEqual([
            { id: 1, name: "Measure", description: "measure desc", projectId: 5, measureSetId: 3 },
            { id: 2, name: "Measure", description: "measure desc", projectId: 5, measureSetId: 2 },
        ]);
        for (const measure of body.measures) {
            expect(measure).not.toHaveProperty("scheduledAt");
        }
    });

    it("collapses measures scheduled on the same day into one set", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = v4Body({
            measures: [
                scheduledMeasure({ id: 1, scheduledAt: "2025-03-01T00:00:00.000Z" }),
                scheduledMeasure({ id: 2, scheduledAt: "2025-03-01T18:30:00.000Z" }),
            ],
        });

        upgradeImportBodyToCurrent(body);

        expect(body.measureSets).toHaveLength(2);
        expect(body.measures[0].measureSetId).toBe(2);
        expect(body.measures[1].measureSetId).toBe(2);
    });

    it("names the default set after the catalog language", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const german: any = v4Body({ catalog: { language: "DE" } });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const english: any = v4Body({ catalog: { language: "EN" } });

        upgradeImportBodyToCurrent(german);
        upgradeImportBodyToCurrent(english);

        expect(german.measureSets[0].name).toBe("Standard");
        expect(english.measureSets[0].name).toBe("Default");
    });

    it("still creates a default set when the export has no measures", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = v4Body();

        upgradeImportBodyToCurrent(body);

        expect(body.datamodelVersion).toBe(DATAMODEL_VERSION);
        expect(body.measureSets).toEqual([{ id: 1, name: "Default", position: 0, isDefault: true, projectId: 5 }]);
        expect(body.measures).toEqual([]);
    });

    it("upgrades a v3 export all the way to the current version", () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: any = {
            datamodelVersion: FLAT_THREAT_DATAMODEL_VERSION,
            project: { id: 5 },
            catalog: { language: "EN" },
            catalogThreats: [
                {
                    id: 10,
                    name: "Catalogue name",
                    description: "Catalogue desc",
                    pointOfAttack: "DATA_STORAGE_INFRASTRUCTURE",
                    attacker: "SYSTEM_USERS",
                },
            ],
            threats: [flatThreat({ id: 1 })],
            measures: [scheduledMeasure({ id: 1, scheduledAt: "2025-03-01T00:00:00.000Z" })],
        };

        upgradeImportBodyToCurrent(body);

        expect(body.datamodelVersion).toBe(DATAMODEL_VERSION);
        expect(body.genericThreats).toHaveLength(1);
        expect(body.threats[0]).toHaveProperty("genericThreatId");
        expect(body.measureSets.map((measureSet: { name: string }) => measureSet.name)).toEqual([
            "Default",
            "2025-03-01",
        ]);
        expect(body.measures[0].measureSetId).toBe(2);
        expect(body.measures[0]).not.toHaveProperty("scheduledAt");
    });
});
