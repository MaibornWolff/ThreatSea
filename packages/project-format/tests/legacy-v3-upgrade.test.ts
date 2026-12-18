import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pointOfAttackTypesByDeletedTypeId } from "../src/deleted-component-type.js";
import { LegacyUpgradeError, upgradeLegacyV3 } from "../src/legacy/v3-upgrade.js";
import { toKey, toThreatKey } from "../src/keys.js";
import { parseProjectFile } from "../src/pipeline.js";
import { PROJECT_SCHEMA_ID } from "../src/project/v1.schema.js";
import { STANDARD_ICON_DATA_URLS } from "../src/standard-icons.js";
import {
    CUSTOM_UPLOAD_SYMBOL,
    LEGACY_SERVER_SYMBOL,
    LEGACY_USER_SYMBOL,
    legacyAnnotation,
    legacyAsset,
    legacyCommunicationInterface,
    legacyCatalogMeasure,
    legacyCatalogThreat,
    legacyComponent,
    legacyComponentType,
    legacyConnection,
    legacyFlatThreat,
    legacyMeasure,
    legacyMeasureImpact,
    legacyPointOfAttack,
    legacySystem,
    legacyV3Export,
} from "./builders/legacy-v3.js";

function upgraded(mutate?: (legacy: any) => void) {
    const legacy = legacyV3Export();
    mutate?.(legacy);
    return upgradeLegacyV3(legacy);
}

function expectUpgradeError(mutate: (legacy: any) => void, message: RegExp) {
    expect(() => upgraded(mutate)).toThrow(LegacyUpgradeError);
    expect(() => upgraded(mutate)).toThrow(message);
}

function upgradeFailure(mutate: (legacy: any) => void) {
    const legacy = legacyV3Export();
    mutate(legacy);
    return parseProjectFile(legacy);
}

function expectUpgradeIssue(mutate: (legacy: any) => void, pointer: string, message: string) {
    expect(upgradeFailure(mutate)).toEqual({
        ok: false,
        reason: "invalidFile",
        stage: "upgrade",
        issues: [{ pointer, message }],
        hasMoreIssues: false,
    });
}

const catalogWithThreats = {
    catalogThreats: [
        legacyCatalogThreat({
            id: 10,
            name: "Catalogue name",
            description: "Catalogue desc",
            pointOfAttack: "DATA_STORAGE_INFRASTRUCTURE",
            attacker: "SYSTEM_USERS",
        }),
    ],
};

function systemWithPointsOfAttack(...pointOfAttackIds: string[]) {
    return legacySystem({
        components: [legacyComponent()],
        connections: [],
        connectionPoints: [],
        pointsOfAttack: pointOfAttackIds.map((pointOfAttackId) =>
            legacyPointOfAttack({ id: pointOfAttackId, type: "DATA_STORAGE_INFRASTRUCTURE" })
        ),
    });
}

describe("upgradeLegacyV3", () => {
    it("produces a Project File that passes the whole pipeline", () => {
        const result = parseProjectFile(legacyV3Export());
        expect(result).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
    });

    it("upgrades the full builder export to the expected Project File", () => {
        expect(upgraded()).toEqual({
            $schema: PROJECT_SCHEMA_ID,
            project: {
                name: "Legacy shop",
                description: "Exported from ThreatSea 1.6",
                confidentialityLevel: "CONFIDENTIAL",
                lineOfToleranceGreen: 4,
                lineOfToleranceRed: 20,
            },
            catalog: {
                name: "Legacy catalog",
                language: "EN",
                threats: [
                    {
                        key: "CAT-T-11",
                        name: "Credential stuffing",
                        description: "Attackers replay leaked credentials.",
                        pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                        attacker: "UNAUTHORISED_PARTIES",
                        probability: 3,
                        confidentiality: true,
                        integrity: false,
                        availability: false,
                    },
                    {
                        key: "CAT-T-12",
                        name: "Injection",
                        description: "Crafted input alters queries.",
                        pointOfAttack: "COMMUNICATION_INTERFACES",
                        attacker: "APPLICATION_USERS",
                        probability: 3,
                        confidentiality: true,
                        integrity: false,
                        availability: false,
                    },
                ],
                measures: [
                    {
                        key: "CAT-M-21",
                        name: "Multi-factor authentication",
                        description: "Require a second factor.",
                        pointOfAttack: "USER_INTERFACE",
                        attacker: "UNAUTHORISED_PARTIES",
                        probability: null,
                        confidentiality: true,
                        integrity: false,
                        availability: false,
                    },
                ],
            },
            componentTypes: [
                {
                    key: "TYPE-5",
                    name: "Message broker",
                    pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"],
                    symbol: CUSTOM_UPLOAD_SYMBOL,
                },
            ],
            components: [
                { key: "C-1", id: "comp-server", name: "Web server", type: "SERVER", x: 100, y: 200 },
                {
                    key: "C-2",
                    id: "comp-broker",
                    name: "Broker",
                    description: "Queues orders",
                    type: "TYPE-5",
                    x: 400,
                    y: 200,
                },
            ],
            communicationInterfaces: [
                { id: "iface-https", component: "C-1", name: "HTTPS", icon: "Http", assets: ["A-2"] },
            ],
            pointsOfAttack: [
                { id: "poa-server-processing", component: "C-1", type: "PROCESSING_INFRASTRUCTURE", assets: ["A-1"] },
                { id: "poa-broker-processing", component: "C-2", type: "PROCESSING_INFRASTRUCTURE", assets: [] },
            ],
            connections: [
                {
                    id: "conn-server-broker",
                    name: "Connection: Web server -> Broker",
                    from: { component: "C-1", anchor: "right", communicationInterface: "iface-https" },
                    to: { component: "C-2", anchor: "left" },
                    waypoints: [180, 240, 400, 240],
                    pinned: true,
                },
            ],
            annotations: [
                {
                    id: "note-rect",
                    type: "rect",
                    x: 10,
                    y: 20,
                    stroke: "#ff0000",
                    strokeWidth: 2,
                    width: 50,
                    height: 30,
                },
            ],
            assets: [
                {
                    key: "A-1",
                    name: "Customer data",
                    description: "Names and addresses",
                    confidentiality: 4,
                    integrity: 3,
                    availability: 2,
                    confidentialityJustification: "Personal data",
                    integrityJustification: "",
                    availabilityJustification: "",
                },
                {
                    key: "A-2",
                    name: "Session tokens",
                    description: "Names and addresses",
                    confidentiality: 4,
                    integrity: 3,
                    availability: 2,
                    confidentialityJustification: "Personal data",
                    integrityJustification: "",
                    availabilityJustification: "",
                },
            ],
            genericThreats: [
                {
                    key: "T-1",
                    catalogThreat: "CAT-T-11",
                    pointOfAttack: "poa-server-processing",
                    name: "Credential stuffing",
                    description: "Attackers replay leaked credentials.",
                    attacker: "UNAUTHORISED_PARTIES",
                },
                {
                    key: "T-2",
                    catalogThreat: "CAT-T-12",
                    pointOfAttack: "iface-https",
                    name: "Injection",
                    description: "Crafted input alters queries.",
                    attacker: "APPLICATION_USERS",
                },
            ],
            threats: [
                {
                    key: "T-1.1",
                    genericThreat: "T-1",
                    name: "Refined credential stuffing",
                    description: "Refined description",
                    probability: 3,
                    confidentiality: true,
                    integrity: false,
                    availability: false,
                    status: "new",
                },
                {
                    key: "T-1.2",
                    genericThreat: "T-1",
                    name: "Password spraying",
                    description: "Refined description",
                    probability: 3,
                    confidentiality: true,
                    integrity: false,
                    availability: false,
                    status: "finalized",
                },
                {
                    key: "T-2.1",
                    genericThreat: "T-2",
                    name: "SQL injection",
                    description: "Refined description",
                    probability: 3,
                    confidentiality: true,
                    integrity: false,
                    availability: false,
                    status: "new",
                },
            ],
            measures: [
                {
                    key: "M-1",
                    catalogMeasure: "CAT-M-21",
                    name: "Enable MFA",
                    description: "Roll out MFA for admins",
                    scheduledAt: "2025-04-01",
                },
            ],
            measureImpacts: [
                {
                    threat: "T-1.1",
                    measure: "M-1",
                    description: "Lowers likelihood",
                    setsOutOfScope: false,
                    impactsProbability: true,
                    impactsDamage: false,
                    probability: 2,
                    damage: null,
                },
            ],
        });
    });

    it("sets $schema and writes no generator", () => {
        const file = upgraded();
        expect(file.$schema).toBe(PROJECT_SCHEMA_ID);
        expect(file).not.toHaveProperty("generator");
    });

    it("does not mutate its input", () => {
        const legacy = legacyV3Export();
        const snapshot = structuredClone(legacy);
        upgradeLegacyV3(legacy);
        expect(legacy).toEqual(snapshot);
    });

    describe("input shape", () => {
        it("throws a LegacyUpgradeError when threats are missing", () => {
            expectUpgradeError((legacy) => delete legacy.threats, /threats/);
        });

        it.each([["text"], [null], [[]]])("throws a LegacyUpgradeError for the non-object %j", (input) => {
            expect(() => upgradeLegacyV3(input)).toThrow(LegacyUpgradeError);
        });

        it.each([
            ["project"],
            ["catalog"],
            ["system"],
            ["assets"],
            ["measures"],
            ["measureImpacts"],
            ["catalogThreats"],
        ])("throws a LegacyUpgradeError when %s is missing", (field) => {
            expectUpgradeError((legacy) => delete legacy[field], new RegExp(field));
        });

        it("treats missing componentTypes and catalogMeasures as empty", () => {
            const file = upgraded((legacy) => {
                delete legacy.componentTypes;
                delete legacy.catalogMeasures;
                legacy.measures[0].catalogMeasureId = null;
                legacy.system.data.components[1].type = "SERVER";
            });
            expect(file.componentTypes).toEqual([]);
            expect(file.catalog.measures).toEqual([]);
            expect(file.measures[0]?.catalogMeasure).toBeNull();
        });

        it("treats a system without data as an empty system", () => {
            const file = upgraded((legacy) => {
                legacy.system.data = null;
                legacy.threats = [];
                legacy.measureImpacts = [];
            });
            expect(file).toMatchObject({
                components: [],
                communicationInterfaces: [],
                pointsOfAttack: [],
                connections: [],
                annotations: [],
            });
        });

        it("throws a LegacyUpgradeError for a non-integer old id", () => {
            expectUpgradeError((legacy) => (legacy.assets[0].id = "30"), /id/);
        });

        it("throws a LegacyUpgradeError for duplicate old asset ids", () => {
            expectUpgradeError((legacy) => (legacy.assets[1].id = 30), /duplicate/);
        });

        it("reports a hole in a sparse record list as an issue, not a crash", () => {
            const withHole: unknown[] = [];
            withHole.length = 1;
            expectUpgradeIssue((legacy) => (legacy.assets = withHole), "/assets/0", "assets[0] must be an object");
        });
    });

    describe("project settings", () => {
        it("copies name, description and settings from the project", () => {
            expect(upgraded().project).toEqual({
                name: "Legacy shop",
                description: "Exported from ThreatSea 1.6",
                confidentialityLevel: "CONFIDENTIAL",
                lineOfToleranceGreen: 4,
                lineOfToleranceRed: 20,
            });
        });

        it("uses the defaults when a 1.x project has no settings", () => {
            const file = upgraded((legacy) => {
                delete legacy.project.confidentialityLevel;
                delete legacy.project.lineOfToleranceGreen;
                legacy.project.lineOfToleranceRed = null;
            });
            expect(file.project).toMatchObject({
                confidentialityLevel: "INTERNAL",
                lineOfToleranceGreen: 6,
                lineOfToleranceRed: 15,
            });
        });
    });

    describe("catalog", () => {
        it("keys catalog threats and measures by their old id and keeps name and language", () => {
            const file = upgraded((legacy) => {
                legacy.catalogThreats = [legacyCatalogThreat({ id: 9 }), legacyCatalogThreat({ id: 3 })];
                legacy.catalogMeasures = [legacyCatalogMeasure({ id: 44 })];
                legacy.threats = [];
                legacy.measureImpacts = [];
                legacy.measures = [];
            });
            expect(file.catalog.name).toBe("Legacy catalog");
            expect(file.catalog.language).toBe("EN");
            expect(file.catalog.threats.map((threat) => threat.key)).toEqual(["CAT-T-3", "CAT-T-9"]);
            expect(file.catalog.measures.map((measure) => measure.key)).toEqual(["CAT-M-44"]);
        });
    });

    // A project's threats can use catalog threats of another catalog; 1.6.4 exports only the project's own catalog.
    describe("catalog threat of another catalog", () => {
        const foreignThreats = (legacy: any) =>
            legacy.threats.push(
                legacyFlatThreat({
                    id: 107,
                    catalogThreatId: 76,
                    name: "Renamed later",
                    description: "Edited later",
                    probability: 5,
                    integrity: true,
                }),
                legacyFlatThreat({
                    id: 105,
                    catalogThreatId: 76,
                    name: "Physical access",
                    description: "Someone opens the rack",
                    pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                    attacker: "ADMINISTRATORS",
                    probability: 2,
                    confidentiality: false,
                    availability: true,
                })
            );

        it("is rebuilt in the catalog from the threat with the lowest old id", () => {
            const file = upgraded(foreignThreats);
            expect(file.catalog.threats.find((catalogThreat) => catalogThreat.key === "CAT-T-76")).toEqual({
                key: "CAT-T-76",
                name: "Physical access",
                description: "Someone opens the rack",
                pointOfAttack: "PROCESSING_INFRASTRUCTURE",
                attacker: "ADMINISTRATORS",
                probability: 2,
                confidentiality: false,
                integrity: false,
                availability: true,
            });
            expect(file.catalog.threats.map((catalogThreat) => catalogThreat.key)).toEqual([
                "CAT-T-11",
                "CAT-T-12",
                "CAT-T-76",
            ]);
        });

        it("keeps its threats under one generic threat named like the rebuilt catalog threat", () => {
            const file = upgraded(foreignThreats);
            const genericThreat = file.genericThreats.find((candidate) => candidate.catalogThreat === "CAT-T-76")!;
            expect(genericThreat).toMatchObject({ name: "Physical access", attacker: "ADMINISTRATORS" });
            expect(
                file.threats.filter((threat) => threat.genericThreat === genericThreat.key).map((threat) => threat.name)
            ).toEqual(["Physical access", "Renamed later"]);
        });

        it("upgrades such an export through the whole pipeline", () => {
            const legacy = legacyV3Export();
            foreignThreats(legacy);
            expect(parseProjectFile(legacy)).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
        });
    });

    describe("catalog of null", () => {
        it("takes name and language from the chosen catalog and keeps the file's catalog entries", () => {
            const legacy = legacyV3Export({ catalog: null });
            const file = upgradeLegacyV3(legacy, { legacyCatalog: { name: "Base", language: "DE" } });
            expect(file.catalog).toMatchObject({ name: "Base", language: "DE" });
            expect(file.catalog.threats.map((threat) => threat.key)).toEqual(["CAT-T-11", "CAT-T-12"]);
            expect(file.catalog.measures.map((measure) => measure.key)).toEqual(["CAT-M-21"]);
        });

        it("ignores the chosen catalog when the file has one", () => {
            const file = upgradeLegacyV3(legacyV3Export(), { legacyCatalog: { name: "Base", language: "DE" } });
            expect(file.catalog).toMatchObject({ name: "Legacy catalog", language: "EN" });
        });

        it("throws a LegacyUpgradeError at the catalog without a chosen catalog", () => {
            expect(() => upgradeLegacyV3(legacyV3Export({ catalog: null }))).toThrow(LegacyUpgradeError);
            try {
                upgradeLegacyV3(legacyV3Export({ catalog: null }));
            } catch (error) {
                expect((error as LegacyUpgradeError).pointer).toBe("/catalog");
            }
        });

        it.each([["text"], [[]], [7]])("still rejects the catalog %j", (catalog) => {
            expectUpgradeError((legacy) => (legacy.catalog = catalog), /catalog/);
        });
    });

    describe("component types", () => {
        it("keys component types by their old id", () => {
            const file = upgraded((legacy) =>
                legacy.componentTypes.push(legacyComponentType({ id: 2, name: "Queue" }))
            );
            expect(file.componentTypes.map((componentType) => componentType.key)).toEqual(["TYPE-2", "TYPE-5"]);
        });

        it("turns a legacy standard icon path into a standardIcon", () => {
            const file = upgraded((legacy) => (legacy.componentTypes[0].symbol = LEGACY_SERVER_SYMBOL));
            expect(file.componentTypes[0]).toEqual({
                key: "TYPE-5",
                name: "Message broker",
                pointsOfAttack: ["PROCESSING_INFRASTRUCTURE"],
                standardIcon: "SERVER",
            });
        });

        it("drops a standard icon symbol when standardIcon is already set", () => {
            const file = upgraded((legacy) => {
                legacy.componentTypes[0].symbol = LEGACY_USER_SYMBOL;
                legacy.componentTypes[0].standardIcon = "DATABASE";
            });
            expect(file.componentTypes[0]).not.toHaveProperty("symbol");
            expect(file.componentTypes[0]?.standardIcon).toBe("DATABASE");
        });

        it("keeps a custom upload and omits absent icons", () => {
            const file = upgraded((legacy) =>
                legacy.componentTypes.push(legacyComponentType({ id: 6, symbol: null, standardIcon: null }))
            );
            expect(file.componentTypes[0]?.symbol).toBe(CUSTOM_UPLOAD_SYMBOL);
            expect(file.componentTypes[1]).not.toHaveProperty("symbol");
            expect(file.componentTypes[1]).not.toHaveProperty("standardIcon");
        });

        it("drops COMMUNICATION_INTERFACES and duplicates from a custom type's points of attack", () => {
            const file = upgraded(
                (legacy) =>
                    (legacy.componentTypes[0].pointsOfAttack = [
                        "COMMUNICATION_INTERFACES",
                        "USER_INTERFACE",
                        "USER_INTERFACE",
                    ])
            );
            expect(file.componentTypes[0]?.pointsOfAttack).toEqual(["USER_INTERFACE"]);
        });

        it("falls back to processing infrastructure for a custom type with only communication interfaces", () => {
            const file = upgraded((legacy) => (legacy.componentTypes[0].pointsOfAttack = ["COMMUNICATION_INTERFACES"]));
            expect(file.componentTypes[0]?.pointsOfAttack).toEqual(["PROCESSING_INFRASTRUCTURE"]);
        });

        describe("a component whose custom type is missing", () => {
            function withDeletedType(legacy: any) {
                legacy.system.data.components[1].type = 777;
                legacy.system.data.pointsOfAttack.push(
                    legacyPointOfAttack({ id: "poa-broker-ui", type: "USER_INTERFACE", componentId: "comp-broker" }),
                    legacyPointOfAttack({
                        id: "iface-broker",
                        type: "COMMUNICATION_INTERFACES",
                        componentId: "comp-broker",
                    })
                );
            }

            it("gets a synthesized deleted component type, as the exporter writes it", () => {
                const file = upgraded(withDeletedType);
                expect(file.components[1]?.type).toBe("TYPE-777");
                expect(file.componentTypes).toContainEqual({
                    key: "TYPE-777",
                    name: "Deleted component type",
                    pointsOfAttack: ["PROCESSING_INFRASTRUCTURE", "USER_INTERFACE"],
                    symbol: CUSTOM_UPLOAD_SYMBOL,
                });
                expect(file.components[1]).not.toHaveProperty("symbol");
            });

            it("passes the whole pipeline", () => {
                const legacy = legacyV3Export();
                withDeletedType(legacy);
                expect(parseProjectFile(legacy)).toMatchObject({ ok: true });
            });

            it("collects point-of-attack types per deleted type in point-of-attack order without duplicates", () => {
                const typesByDeletedTypeId = pointOfAttackTypesByDeletedTypeId(
                    [
                        { id: "comp-a", typeId: 7 },
                        { id: "comp-b", typeId: 7 },
                        { id: "comp-c", typeId: 8 },
                        { id: "comp-kept", typeId: 5 },
                    ],
                    [
                        { componentId: "comp-b", type: "USER_INTERFACE" },
                        { componentId: "comp-kept", type: "FILE_SYSTEM" },
                        { componentId: "comp-a", type: "PROCESSING_INFRASTRUCTURE" },
                        { componentId: "comp-a", type: "USER_INTERFACE" },
                        { componentId: "comp-c", type: "COMMUNICATION_INTERFACES" },
                        { componentId: "comp-missing", type: "DATA_STORAGE_INFRASTRUCTURE" },
                        { componentId: "comp-c", type: null },
                    ],
                    new Set([7, 8])
                );
                expect(typesByDeletedTypeId).toEqual(
                    new Map([
                        [7, ["USER_INTERFACE", "PROCESSING_INFRASTRUCTURE"]],
                        [8, ["COMMUNICATION_INTERFACES"]],
                    ])
                );
            });

            it("rebuilds tens of thousands of missing types in time linear in the file size", { timeout: 5000 }, () => {
                const count = 30_000;
                const file = upgraded((legacy) => {
                    for (let index = 0; index < count; index++) {
                        legacy.system.data.components.push(
                            legacyComponent({ id: `comp-many-${index}`, type: 100_000 + index, symbol: null })
                        );
                        legacy.system.data.pointsOfAttack.push(
                            legacyPointOfAttack({
                                id: `poa-many-${index}`,
                                type: "USER_INTERFACE",
                                componentId: `comp-many-${index}`,
                            })
                        );
                    }
                });
                const deletedTypes = file.componentTypes.filter(
                    (componentType) => componentType.name === "Deleted component type"
                );
                expect(deletedTypes).toHaveLength(count);
                expect(deletedTypes[0]?.pointsOfAttack).toContain("USER_INTERFACE");
            });
        });

        it("keeps the communication infrastructure icon as a data URL symbol, as it is no standardIcon", () => {
            const file = upgraded(
                (legacy) => (legacy.componentTypes[0].symbol = "/static/media/communication-infrastructure.1a2b.png")
            );
            expect(file.componentTypes[0]?.symbol).toBe(STANDARD_ICON_DATA_URLS.COMMUNICATION_INFRASTRUCTURE);
            expect(file.componentTypes[0]).not.toHaveProperty("standardIcon");
        });
    });

    describe("components", () => {
        it("keys components in system order and keeps id, x and y", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.components.reverse();
            });
            expect(file.components.map(({ key, id, x, y }) => ({ key, id, x, y }))).toEqual([
                { key: "C-1", id: "comp-broker", x: 400, y: 200 },
                { key: "C-2", id: "comp-server", x: 100, y: 200 },
            ]);
        });

        it("maps a numeric type to its component type key", () => {
            expect(upgraded().components[1]?.type).toBe("TYPE-5");
        });

        it("replaces legacy standard icon paths and keeps other symbols", () => {
            const file = upgraded((legacy) => {
                legacy.system = legacySystem({
                    components: [
                        legacyComponent({ id: "legacy-user", type: "SERVER", symbol: LEGACY_USER_SYMBOL }),
                        legacyComponent({ id: "custom", symbol: CUSTOM_UPLOAD_SYMBOL }),
                        legacyComponent({ id: "none", symbol: null }),
                        legacyComponent({ id: "standard", symbol: LEGACY_SERVER_SYMBOL }),
                    ],
                    connections: [],
                    pointsOfAttack: [],
                    connectionPoints: [],
                });
                legacy.threats = [];
                legacy.measureImpacts = [];
            });
            expect(file.components.map((component) => component.symbol)).toEqual([
                STANDARD_ICON_DATA_URLS.USERS,
                CUSTOM_UPLOAD_SYMBOL,
                undefined,
                undefined,
            ]);
        });

        it("omits a symbol equal to its custom type's symbol", () => {
            expect(upgraded().components[1]).not.toHaveProperty("symbol");
        });

        it("omits a symbol equal to the standard icon of its custom type", () => {
            const file = upgraded((legacy) => {
                legacy.componentTypes[0].symbol = null;
                legacy.componentTypes[0].standardIcon = "DATABASE";
                legacy.system.data.components[1].symbol = "/static/media/database.2d2244.png";
            });
            expect(file.components[1]).not.toHaveProperty("symbol");
        });

        it("omits a symbol equal to its custom type's normalized legacy symbol", () => {
            const file = upgraded((legacy) => {
                legacy.componentTypes[0].symbol = "/static/media/user.1234.png";
                legacy.system.data.components[1].symbol = "https://host/assets/user-hjWurOPg.png";
            });
            expect(file.components[1]).not.toHaveProperty("symbol");
        });

        it("keeps a symbol that differs from its custom type's symbol", () => {
            const file = upgraded((legacy) => (legacy.system.data.components[1].symbol = LEGACY_SERVER_SYMBOL));
            expect(file.components[1]?.symbol).toBe(STANDARD_ICON_DATA_URLS.SERVER);
        });

        it("copies the description only when present", () => {
            const file = upgraded();
            expect(file.components[0]).not.toHaveProperty("description");
            expect(file.components[1]?.description).toBe("Queues orders");
        });
    });

    describe("communication interfaces", () => {
        it("builds one entity per id from the component and its point of attack", () => {
            const file = upgraded();
            expect(file.communicationInterfaces).toEqual([
                { id: "iface-https", component: "C-1", name: "HTTPS", icon: "Http", assets: ["A-2"] },
            ]);
            expect(file.pointsOfAttack.map((pointOfAttack) => pointOfAttack.id)).not.toContain("iface-https");
        });

        it("prefers the connection point name over the point of attack and communication interface names", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.connectionPoints[0].name = "From connection point";
                legacy.system.data.pointsOfAttack[1].name = "From point of attack";
                legacy.system.data.components[0].communicationInterfaces[0].name = "From interface";
            });
            expect(file.communicationInterfaces[0]?.name).toBe("From connection point");
        });

        it("falls back to the point of attack name without a connection point", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.connectionPoints = [];
                legacy.system.data.pointsOfAttack[1].name = "From point of attack";
                legacy.system.data.components[0].communicationInterfaces[0].name = "From interface";
            });
            expect(file.communicationInterfaces[0]?.name).toBe("From point of attack");
        });

        it("falls back to the communication interface name without a connection point or point of attack name", () => {
            const file = upgraded((legacy) => {
                delete legacy.system.data.connectionPoints;
                legacy.system.data.pointsOfAttack[1].name = null;
                legacy.system.data.components[0].communicationInterfaces[0].name = "From interface";
            });
            expect(file.communicationInterfaces[0]?.name).toBe("From interface");
        });

        it("lets an empty connection point name fall through to the point of attack name", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.connectionPoints[0].name = "";
                legacy.system.data.pointsOfAttack[1].name = "From point of attack";
                legacy.system.data.components[0].communicationInterfaces[0].name = "From interface";
            });
            expect(file.communicationInterfaces[0]?.name).toBe("From point of attack");
        });

        it("lets empty connection point and point of attack names fall through to the communication interface name", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.connectionPoints[0].name = "";
                legacy.system.data.pointsOfAttack[1].name = "";
                legacy.system.data.components[0].communicationInterfaces[0].name = "From interface";
            });
            expect(file.communicationInterfaces[0]?.name).toBe("From interface");
        });

        it("builds a communication interface from a point of attack alone, as 1.x builds lacked component communication interfaces", () => {
            const file = upgraded((legacy) => {
                delete legacy.system.data.components[0].communicationInterfaces;
            });
            expect(file.communicationInterfaces).toEqual([
                { id: "iface-https", component: "C-1", name: "HTTPS", icon: null, assets: ["A-2"] },
            ]);
        });

        it("builds a communication interface from a component entry alone with no assets", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.pointsOfAttack.splice(1, 1);
                legacy.system.data.connectionPoints = [];
                legacy.threats = legacy.threats.filter((threat: any) => threat.pointOfAttackId !== "iface-https");
            });
            expect(file.communicationInterfaces).toEqual([
                { id: "iface-https", component: "C-1", name: "HTTPS", icon: "Http", assets: [] },
            ]);
        });

        it("throws a LegacyUpgradeError for a communication interface point of attack without a resolvable component", () => {
            expectUpgradeError((legacy) => {
                delete legacy.system.data.components[0].communicationInterfaces;
                legacy.system.data.pointsOfAttack[1].componentId = "comp-missing";
            }, /communication interface "iface-https" belongs to no component in the file/);
        });

        it("points the error at the communication interface point of attack's component id", () => {
            try {
                upgraded((legacy) => {
                    delete legacy.system.data.components[0].communicationInterfaces;
                    legacy.system.data.pointsOfAttack[1].componentId = "comp-missing";
                });
                expect.unreachable();
            } catch (error) {
                expect(error).toBeInstanceOf(LegacyUpgradeError);
                expect((error as LegacyUpgradeError).pointer).toBe("/system/data/pointsOfAttack/1/componentId");
            }
        });

        it(
            "builds hundreds of thousands of communication interfaces in time linear in the file size",
            { timeout: 5000 },
            () => {
                const count = 400_000;
                const file = upgraded((legacy) => {
                    for (let index = 0; index < count; index++) {
                        legacy.system.data.pointsOfAttack.push(
                            legacyPointOfAttack({
                                id: `iface-many-${index}`,
                                type: "COMMUNICATION_INTERFACES",
                                name: "x",
                            })
                        );
                    }
                });
                expect(file.communicationInterfaces).toHaveLength(count + 1);
            }
        );
    });

    describe("points of attack", () => {
        it("keeps id and type and maps component and assets to keys", () => {
            const file = upgraded((legacy) => (legacy.system.data.pointsOfAttack[0].assets = [40, 30]));
            expect(file.pointsOfAttack[0]).toEqual({
                id: "poa-server-processing",
                component: "C-1",
                type: "PROCESSING_INFRASTRUCTURE",
                assets: ["A-2", "A-1"],
            });
        });

        it("drops asset ids that no longer exist", () => {
            const file = upgraded((legacy) => (legacy.system.data.pointsOfAttack[0].assets = [999, 30]));
            expect(file.pointsOfAttack[0]?.assets).toEqual(["A-1"]);
        });

        describe.each([
            ["missing", undefined],
            ["a string", "30"],
            ["an object", {}],
            ["a list with a non-integer entry", [30, "30"]],
        ])("with an asset list that is %s", (_description, assets) => {
            it("rejects a component point of attack, naming it", () => {
                expectUpgradeError((legacy) => {
                    if (assets === undefined) {
                        delete legacy.system.data.pointsOfAttack[0].assets;
                    } else {
                        legacy.system.data.pointsOfAttack[0].assets = assets;
                    }
                }, /poa-server-processing.*asset/);
            });

            it("rejects a communication interface point of attack, naming it", () => {
                expectUpgradeError((legacy) => {
                    if (assets === undefined) {
                        delete legacy.system.data.pointsOfAttack[1].assets;
                    } else {
                        legacy.system.data.pointsOfAttack[1].assets = assets;
                    }
                }, /iface-https.*asset/);
            });
        });

        it("does not read the asset list of a dropped connection point of attack", () => {
            const file = upgraded((legacy) =>
                legacy.system.data.pointsOfAttack.push(
                    legacyPointOfAttack({
                        id: "poa-connection",
                        type: "COMMUNICATION_INFRASTRUCTURE",
                        componentId: null,
                        connectionId: "conn-missing",
                        assets: "30",
                    })
                )
            );
            expect(file).toEqual(upgraded());
        });

        it("throws a LegacyUpgradeError for a point of attack without a resolvable component", () => {
            expectUpgradeError(
                (legacy) => (legacy.system.data.pointsOfAttack[2].componentId = "comp-missing"),
                /poa-broker-processing/
            );
        });

        // Systems made before 1.0 kept points of attack on connections, including a communication interface at each end
        // with a connection point owned by the connection; 1.6.4 still stores and exports them.
        describe("on a connection", () => {
            const connectionPointOfAttack = (overrides: Record<string, unknown> = {}) =>
                legacyPointOfAttack({
                    id: "poa-connection",
                    type: "COMMUNICATION_INFRASTRUCTURE",
                    componentId: null,
                    connectionId: "conn-server-broker",
                    assets: [40],
                    ...overrides,
                });
            const withThreat = (legacy: any) =>
                legacy.threats.push(legacyFlatThreat({ id: 103, pointOfAttackId: "poa-connection" }));
            const interfaceOnConnection = { type: "COMMUNICATION_INTERFACES", connectionPointId: "cp-connection" };
            const addToSystem = (legacy: any, pointOfAttack = connectionPointOfAttack()) => {
                legacy.system.data.pointsOfAttack.push(pointOfAttack);
                legacy.system.data.connectionPoints.push({
                    id: "cp-connection",
                    name: "Communication Interface: Web server",
                    projectId: 1,
                    componentId: null,
                    connectionId: "conn-server-broker",
                    componentName: null,
                });
            };

            it.each([
                ["without threats", (_legacy: any) => undefined],
                ["with threats", withThreat],
            ])("keeps a communication infrastructure one on a connection in the file %s", (_case, addThreats) => {
                const legacy = legacyV3Export();
                addToSystem(legacy);
                addThreats(legacy);
                const result = parseProjectFile(legacy);
                expect(result).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
                const file = result.ok ? result.file : undefined;
                expect(file?.pointsOfAttackOnConnections).toEqual([
                    { id: "poa-connection", connection: "conn-server-broker", assets: ["A-2"] },
                ]);
                expect(file?.pointsOfAttack.map((pointOfAttack) => pointOfAttack.id)).not.toContain("poa-connection");
            });

            it("leaves the field out when there is none", () => {
                expect(upgraded()).not.toHaveProperty("pointsOfAttackOnConnections");
            });

            it.each([
                ["a communication infrastructure one whose connection is gone", { connectionId: "conn-missing" }],
                ["a communication interface one", interfaceOnConnection],
            ])("drops %s without threats", (_case, overrides) => {
                const file = upgraded((legacy) => addToSystem(legacy, connectionPointOfAttack(overrides)));
                expect(file).toEqual(upgraded());
            });

            it("upgrades an export with a dropped one through the whole pipeline", () => {
                const legacy = legacyV3Export();
                addToSystem(legacy, connectionPointOfAttack(interfaceOnConnection));
                expect(parseProjectFile(legacy)).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
            });

            it.each([
                ["a communication infrastructure one whose connection is gone", { connectionId: "conn-missing" }],
                ["a communication interface one", interfaceOnConnection],
            ])("rejects %s with threats instead of losing them", (_case, overrides) => {
                const connectionId = (overrides as { connectionId?: string }).connectionId ?? "conn-server-broker";
                expectUpgradeIssue(
                    (legacy) => {
                        addToSystem(legacy, connectionPointOfAttack(overrides));
                        withThreat(legacy);
                    },
                    "/system/data/pointsOfAttack/3/connectionId",
                    `point of attack "poa-connection" belongs to connection "${connectionId}" and has threats; ` +
                        "on a connection, only a communication infrastructure point of attack whose connection is in the file can be kept"
                );
            });
        });
    });

    describe("connections", () => {
        it("maps endpoints to component keys and the communication interface id", () => {
            expect(upgraded().connections[0]).toEqual({
                id: "conn-server-broker",
                name: "Connection: Web server -> Broker",
                from: { component: "C-1", anchor: "right", communicationInterface: "iface-https" },
                to: { component: "C-2", anchor: "left" },
                waypoints: [180, 240, 400, 240],
                pinned: true,
            });
        });

        it("defaults waypoints and pinned, and omits an absent communication interface", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.connections = [
                    legacyConnection({
                        from: { id: "comp-server", anchor: "top", type: "SERVER", communicationInterfaceId: null },
                        waypoints: undefined,
                        pinned: undefined,
                    }),
                ];
            });
            expect(file.connections[0]).toEqual({
                id: "conn-server-broker",
                name: "Connection: Web server -> Broker",
                from: { component: "C-1", anchor: "top" },
                to: { component: "C-2", anchor: "left" },
                waypoints: [],
                pinned: false,
            });
        });

        it.each([["Verbindung: Web server -> Broker"], ["Payment feed"], [""]])(
            "keeps the stored name %j, whatever its language or rename",
            (name) => {
                const file = upgraded((legacy) => (legacy.system.data.connections[0].name = name));
                expect(file.connections[0]!.name).toBe(name);
            }
        );

        it("names a connection without a stored name as the editor would, in English", () => {
            const file = upgraded((legacy) => delete legacy.system.data.connections[0].name);
            expect(file.connections[0]!.name).toBe("Connection: Web server -> Broker");
        });

        it("maps the communication interface id of the target endpoint", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.components[1].communicationInterfaces = [
                    legacyCommunicationInterface({ id: "iface-amqp", name: "AMQP", componentId: "comp-broker" }),
                ];
                legacy.system.data.connections[0].to.communicationInterfaceId = "iface-amqp";
            });
            expect(file.connections[0]?.to).toEqual({
                component: "C-2",
                anchor: "left",
                communicationInterface: "iface-amqp",
            });
            expect(parseProjectFile(file).ok).toBe(true);
        });

        it("reads the communication interface id stored on the connection itself", () => {
            const file = upgraded((legacy) => {
                delete legacy.system.data.connections[0].from.communicationInterfaceId;
                legacy.system.data.connections[0].communicationInterfaceId = "iface-https";
            });
            expect(file.connections[0]?.from.communicationInterface).toBe("iface-https");
        });

        it("throws a LegacyUpgradeError for an endpoint without a resolvable component", () => {
            expectUpgradeError(
                (legacy) => (legacy.system.data.connections[0].to.id = "comp-missing"),
                /"conn-server-broker" to belongs to no component in the file/
            );
        });

        describe("an endpoint naming a communication interface its component does not have", () => {
            function withSecondConnection(legacy: any) {
                legacy.system.data.connections.push(
                    legacyConnection({
                        id: "conn-broker-server",
                        name: "Callback",
                        from: { id: "comp-broker", anchor: "bottom", type: 5 },
                        to: { id: "comp-server", anchor: "bottom", type: "SERVER" },
                    })
                );
            }

            it.each<[string, (connection: any) => void]>([
                ["a deleted target interface", (connection) => (connection.to.communicationInterfaceId = "iface-gone")],
                [
                    "a target interface of the other component",
                    (connection) => (connection.to.communicationInterfaceId = "iface-https"),
                ],
                [
                    "a deleted source interface",
                    (connection) => (connection.from.communicationInterfaceId = "iface-gone"),
                ],
                [
                    "a deleted interface stored on the connection itself",
                    (connection) => {
                        delete connection.from.communicationInterfaceId;
                        connection.communicationInterfaceId = "iface-gone";
                    },
                ],
            ])("drops the connection for %s and keeps everything else", (_case, breakConnection) => {
                const intact = upgraded(withSecondConnection);
                const legacy: any = legacyV3Export();
                withSecondConnection(legacy);
                breakConnection(legacy.system.data.connections[0]);

                const file = upgradeLegacyV3(legacy);
                expect(file.connections).toEqual([intact.connections[1]]);
                expect(file.pointsOfAttack).toEqual(intact.pointsOfAttack);
                expect(file.communicationInterfaces).toEqual(intact.communicationInterfaces);
                expect(file.genericThreats).toEqual(intact.genericThreats);
                expect(file.threats).toEqual(intact.threats);
                expect(parseProjectFile(legacy)).toMatchObject({ ok: true });
            });
        });

        it("assigns the interface stored on the connection itself to the target when the target's component owns it", () => {
            const file = upgraded((legacy) => {
                legacy.system.data.components[1].communicationInterfaces = [
                    legacyCommunicationInterface({ id: "iface-amqp", name: "AMQP", componentId: "comp-broker" }),
                ];
                delete legacy.system.data.connections[0].to.communicationInterfaceId;
                legacy.system.data.connections[0].communicationInterfaceId = "iface-amqp";
            });
            expect(file.connections.map((connection) => connection.id)).toEqual(["conn-server-broker"]);
            expect(file.connections[0]?.from).toEqual({
                component: "C-1",
                anchor: "right",
                communicationInterface: "iface-https",
            });
            expect(file.connections[0]?.to).toEqual({
                component: "C-2",
                anchor: "left",
                communicationInterface: "iface-amqp",
            });
            expect(parseProjectFile(file).ok).toBe(true);
        });

        it("ignores a deleted interface stored on the connection itself when the source names its own", () => {
            const file = upgraded(
                (legacy) => (legacy.system.data.connections[0].communicationInterfaceId = "iface-gone")
            );
            expect(file.connections.map((connection) => connection.id)).toEqual(["conn-server-broker"]);
            expect(file.connections[0]?.from).toEqual({
                component: "C-1",
                anchor: "right",
                communicationInterface: "iface-https",
            });
            expect(file.connections[0]?.to).toEqual({ component: "C-2", anchor: "left" });
            expect(parseProjectFile(file).ok).toBe(true);
        });

        describe("a field of the wrong type", () => {
            it.each([["180,240"], [null], [{ x: 1 }]])("rejects waypoints of %j", (waypoints) => {
                expectUpgradeIssue(
                    (legacy) => (legacy.system.data.connections[0].waypoints = waypoints),
                    "/system/data/connections/0/waypoints",
                    'connection "conn-server-broker" waypoints must be a list of numbers'
                );
            });

            it.each([
                ["from", 7],
                ["to", { id: "iface-https" }],
                ["from", true],
            ])("rejects a %s communicationInterfaceId of %j", (field, communicationInterfaceId) => {
                expectUpgradeIssue(
                    (legacy) =>
                        (legacy.system.data.connections[0][field].communicationInterfaceId = communicationInterfaceId),
                    `/system/data/connections/0/${field}/communicationInterfaceId`,
                    `connection "conn-server-broker" ${field} communicationInterfaceId must be a string`
                );
            });

            it("rejects a communicationInterfaceId on the connection itself that is not a string", () => {
                expectUpgradeIssue(
                    (legacy) => (legacy.system.data.connections[0].communicationInterfaceId = 42),
                    "/system/data/connections/0/communicationInterfaceId",
                    'connection "conn-server-broker" communicationInterfaceId must be a string'
                );
            });
        });
    });

    describe("annotations", () => {
        it("copies annotations without projectId", () => {
            const text = legacyAnnotation({ id: "note-text", type: "text", text: "Hello", bold: true });
            const file = upgraded((legacy) => legacy.system.data.annotations.push(text));
            const { projectId: _projectId, ...expected } = text;
            expect(file.annotations[1]).toEqual(expected);
            expect(file.annotations[0]).not.toHaveProperty("projectId");
        });

        it("drops properties Format Version 1 does not know and a fill of null", () => {
            const legacy: any = legacyV3Export();
            legacy.system.data.annotations = [
                legacyAnnotation({ selected: true, fill: null }),
                legacyAnnotation({ id: "note-circle", type: "circle", radius: 4, width: 9, draggable: true }),
            ];
            const file = upgradeLegacyV3(legacy);
            expect(file.annotations[0]).not.toHaveProperty("selected");
            expect(file.annotations[0]).not.toHaveProperty("fill");
            expect(file.annotations[1]).toEqual({
                id: "note-circle",
                type: "circle",
                x: 10,
                y: 20,
                stroke: "#ff0000",
                strokeWidth: 2,
                radius: 4,
            });
            expect(parseProjectFile(legacy)).toMatchObject({ ok: true });
        });

        it("treats a rotation of null as missing", () => {
            const legacy: any = legacyV3Export();
            legacy.system.data.annotations = [legacyAnnotation({ rotation: null })];
            expect(upgradeLegacyV3(legacy).annotations[0]).not.toHaveProperty("rotation");
            expect(parseProjectFile(legacy)).toMatchObject({ ok: true });
        });

        it("keeps a rotation that is set", () => {
            const file = upgraded((legacy) => (legacy.system.data.annotations[0].rotation = 45));
            expect(file.annotations[0]?.rotation).toBe(45);
        });

        it("keeps a fill that is set", () => {
            const file = upgraded((legacy) => (legacy.system.data.annotations[0].fill = "#00ff00"));
            expect(file.annotations[0]?.fill).toBe("#00ff00");
        });

        it("treats missing annotations as empty", () => {
            const file = upgraded((legacy) => delete legacy.system.data.annotations);
            expect(file.annotations).toEqual([]);
        });
    });

    describe("assets", () => {
        it("numbers assets in old id order", () => {
            const file = upgraded((legacy) => legacy.assets.reverse());
            expect(file.assets.map(({ key, name }) => ({ key, name }))).toEqual([
                { key: "A-1", name: "Customer data" },
                { key: "A-2", name: "Session tokens" },
            ]);
        });

        it("defaults missing justifications to empty strings", () => {
            const file = upgraded((legacy) => {
                legacy.assets = [
                    legacyAsset({ confidentialityJustification: null, integrityJustification: undefined }),
                ];
                legacy.system.data.pointsOfAttack[1].assets = [];
            });
            expect(file.assets[0]).toMatchObject({ confidentialityJustification: "", integrityJustification: "" });
        });
    });

    describe("measures", () => {
        it("numbers measures in old id order and cuts scheduledAt to a date", () => {
            const file = upgraded((legacy) => {
                legacy.measures = [
                    legacyMeasure({ id: 60, name: "Later", scheduledAt: "2025-06-01T00:00:00.000Z" }),
                    legacyMeasure(),
                ];
            });
            expect(file.measures.map(({ key, name, scheduledAt }) => ({ key, name, scheduledAt }))).toEqual([
                { key: "M-1", name: "Enable MFA", scheduledAt: "2025-04-01" },
                { key: "M-2", name: "Later", scheduledAt: "2025-06-01" },
            ]);
        });

        it("maps a catalog measure id of null to null", () => {
            const file = upgraded((legacy) => (legacy.measures[0].catalogMeasureId = null));
            expect(file.measures[0]?.catalogMeasure).toBeNull();
        });

        it("maps a catalog measure id to its catalog measure key", () => {
            expect(upgraded().measures[0]?.catalogMeasure).toBe("CAT-M-21");
        });

        it.each([["21"], [true], [{}]])("rejects a catalogMeasureId of %j", (catalogMeasureId) => {
            expectUpgradeIssue(
                (legacy) => (legacy.measures[0].catalogMeasureId = catalogMeasureId),
                "/measures/0/catalogMeasureId",
                "measure 50 catalogMeasureId must be a number"
            );
        });

        it("rejects a catalogMeasureId that names no catalog measure of the file, pointing into the file", () => {
            expectUpgradeIssue(
                (legacy) => (legacy.measures = [legacyMeasure({ id: 60, catalogMeasureId: 999 }), legacyMeasure()]),
                "/measures/0/catalogMeasureId",
                "catalog measure 999 is not part of the export"
            );
        });
    });

    describe("generic threats and threats", () => {
        it("splits a v3 flat export into deduped generic threats and threats", () => {
            const file = upgraded((legacy) => {
                Object.assign(legacy, catalogWithThreats);
                legacy.system = systemWithPointsOfAttack("poa-a", "poa-b");
                legacy.threats = [
                    legacyFlatThreat({
                        id: 1,
                        pointOfAttackId: "poa-a",
                        catalogThreatId: 10,
                        name: "Refined A",
                        doneEditing: true,
                        probability: 3,
                    }),
                    legacyFlatThreat({ id: 2, pointOfAttackId: "poa-a", catalogThreatId: 10, name: "Refined B" }),
                    legacyFlatThreat({ id: 3, pointOfAttackId: "poa-b", catalogThreatId: 10, name: "Refined C" }),
                ];
                legacy.measureImpacts = [legacyMeasureImpact({ threatId: 2 })];
            });

            expect(file.genericThreats).toEqual([
                {
                    key: "T-1",
                    catalogThreat: "CAT-T-10",
                    pointOfAttack: "poa-a",
                    name: "Catalogue name",
                    description: "Catalogue desc",
                    attacker: "SYSTEM_USERS",
                },
                {
                    key: "T-2",
                    catalogThreat: "CAT-T-10",
                    pointOfAttack: "poa-b",
                    name: "Catalogue name",
                    description: "Catalogue desc",
                    attacker: "SYSTEM_USERS",
                },
            ]);
            expect(
                file.threats.map(({ key, genericThreat, name, status }) => ({ key, genericThreat, name, status }))
            ).toEqual([
                { key: "T-1.1", genericThreat: "T-1", name: "Refined A", status: "finalized" },
                { key: "T-1.2", genericThreat: "T-1", name: "Refined B", status: "new" },
                { key: "T-2.1", genericThreat: "T-2", name: "Refined C", status: "new" },
            ]);
            expect(file.threats[0]).not.toHaveProperty("doneEditing");
            expect(file.threats[0]).not.toHaveProperty("catalogThreatId");
            expect(file.measureImpacts.map((impact) => impact.threat)).toEqual(["T-1.2"]);
        });

        it("orders generic threats by their lowest old threat id and threats by old id", () => {
            const file = upgraded((legacy) => {
                Object.assign(legacy, catalogWithThreats);
                legacy.system = systemWithPointsOfAttack("poa-a", "poa-b");
                legacy.threats = [
                    legacyFlatThreat({ id: 9, pointOfAttackId: "poa-a", catalogThreatId: 10, name: "a-9" }),
                    legacyFlatThreat({ id: 4, pointOfAttackId: "poa-b", catalogThreatId: 10, name: "b-4" }),
                    legacyFlatThreat({ id: 2, pointOfAttackId: "poa-a", catalogThreatId: 10, name: "a-2" }),
                    legacyFlatThreat({ id: 7, pointOfAttackId: "poa-b", catalogThreatId: 10, name: "b-7" }),
                ];
                legacy.measureImpacts = [];
            });
            expect(file.genericThreats.map(({ key, pointOfAttack }) => ({ key, pointOfAttack }))).toEqual([
                { key: "T-1", pointOfAttack: "poa-a" },
                { key: "T-2", pointOfAttack: "poa-b" },
            ]);
            expect(file.threats.map(({ key, name }) => ({ key, name }))).toEqual([
                { key: "T-1.1", name: "a-2" },
                { key: "T-1.2", name: "a-9" },
                { key: "T-2.1", name: "b-4" },
                { key: "T-2.2", name: "b-7" },
            ]);
        });

        it("defaults a missing threat description to an empty string", () => {
            const file = upgraded((legacy) => (legacy.threats[0].description = null));
            expect(file.threats[0]?.description).toBe("");
        });

        it("throws a LegacyUpgradeError for a threat whose catalog threat id is not an integer", () => {
            expectUpgradeError((legacy) => (legacy.threats[0].catalogThreatId = "11"), /catalogThreatId/);
        });

        describe("status", () => {
            function statusOf(
                threatOverrides: Record<string, unknown>,
                measureImpactOverrides?: Record<string, unknown>
            ) {
                const file = upgraded((legacy) => {
                    legacy.threats = [legacyFlatThreat({ id: 1, ...threatOverrides })];
                    legacy.measureImpacts = measureImpactOverrides
                        ? [legacyMeasureImpact({ threatId: 1, ...measureImpactOverrides })]
                        : [];
                });
                return file.threats[0]?.status;
            }
            const noProtectionGoal = { confidentiality: false, integrity: false, availability: false };

            it.each([
                ["confidentiality", { ...noProtectionGoal, confidentiality: true }],
                ["integrity", { ...noProtectionGoal, integrity: true }],
                ["availability", { ...noProtectionGoal, availability: true }],
            ])("finalizes a done-editing threat impacting %s", (_goal, goals) => {
                expect(statusOf({ doneEditing: true, ...goals })).toBe("finalized");
            });

            it("maps a done-editing threat with no impacted protection goal to new", () => {
                expect(statusOf({ doneEditing: true, ...noProtectionGoal })).toBe("new");
            });

            it("finalizes a done-editing threat with no protection goal but an out-of-scope measure", () => {
                expect(statusOf({ doneEditing: true, ...noProtectionGoal }, { setsOutOfScope: true })).toBe(
                    "finalized"
                );
            });

            it("ignores a measure impact that does not set the threat out of scope", () => {
                expect(statusOf({ doneEditing: true, ...noProtectionGoal }, { setsOutOfScope: false })).toBe("new");
            });

            it("ignores an out-of-scope measure impact of another threat", () => {
                const file = upgraded((legacy) => {
                    legacy.threats = [
                        legacyFlatThreat({ id: 1, doneEditing: true, ...noProtectionGoal }),
                        legacyFlatThreat({ id: 2 }),
                    ];
                    legacy.measureImpacts = [legacyMeasureImpact({ threatId: 2, setsOutOfScope: true })];
                });
                expect(file.threats[0]?.status).toBe("new");
            });

            it("keeps a threat that is not done editing new even with an out-of-scope measure", () => {
                expect(statusOf({ doneEditing: false }, { setsOutOfScope: true })).toBe("new");
            });
        });
    });

    describe("measure impacts", () => {
        it("maps threat and measure ids to keys and copies the impact", () => {
            expect(upgraded().measureImpacts).toEqual([
                {
                    threat: "T-1.1",
                    measure: "M-1",
                    description: "Lowers likelihood",
                    setsOutOfScope: false,
                    impactsProbability: true,
                    impactsDamage: false,
                    probability: 2,
                    damage: null,
                },
            ]);
        });

        it("throws a LegacyUpgradeError for an impact on an unknown threat", () => {
            expectUpgradeError((legacy) => (legacy.measureImpacts[0].threatId = 999), /999/);
        });

        it("throws a LegacyUpgradeError for an impact of an unknown measure", () => {
            expectUpgradeError((legacy) => (legacy.measureImpacts[0].measureId = 999), /999/);
        });

        it.each<[string, (impact: any) => void, string, string]>([
            [
                "without a threat",
                (impact) => delete impact.threatId,
                "/measureImpacts/0/threatId",
                "measureImpacts[0] has no threat",
            ],
            [
                "with a measure of null",
                (impact) => (impact.measureId = null),
                "/measureImpacts/0/measureId",
                "measureImpacts[0] has no measure",
            ],
            [
                "with a threat id that is not a number",
                (impact) => (impact.threatId = "x".repeat(1000)),
                "/measureImpacts/0/threatId",
                "measureImpacts[0] threatId must be a number",
            ],
            [
                "with a measure id that is not a number",
                (impact) => (impact.measureId = "50"),
                "/measureImpacts/0/measureId",
                "measureImpacts[0] measureId must be a number",
            ],
            [
                "on an unknown threat",
                (impact) => (impact.threatId = 999),
                "/measureImpacts/0/threatId",
                'measureImpacts[0] references unknown threat "999"',
            ],
            [
                "of an unknown measure",
                (impact) => (impact.measureId = 999),
                "/measureImpacts/0/measureId",
                'measureImpacts[0] references unknown measure "999"',
            ],
        ])("rejects an impact %s, saying what is wrong", (_case, breakImpact, pointer, message) => {
            expectUpgradeIssue((legacy) => breakImpact(legacy.measureImpacts[0]), pointer, message);
        });
    });
});

describe("a Legacy Export with wrong-typed or null fields", () => {
    const component = "/system/data/components/0";
    const connection = "/system/data/connections/0";
    const interfaceRecord = `${component}/communicationInterfaces/0`;

    it.each<[string, (legacy: any) => void, string, string]>([
        [
            "threat doneEditing of a string",
            (legacy) => (legacy.threats[0].doneEditing = "true"),
            "/threats/0/doneEditing",
            "threat 100 doneEditing must be true or false",
        ],
        [
            "threat doneEditing of a number",
            (legacy) => (legacy.threats[0].doneEditing = 1),
            "/threats/0/doneEditing",
            "threat 100 doneEditing must be true or false",
        ],
        [
            "connection pinned of a string",
            (legacy) => (legacy.system.data.connections[0].pinned = "yes"),
            `${connection}/pinned`,
            'connection "conn-server-broker" pinned must be true or false',
        ],
        [
            "connection name of a number",
            (legacy) => (legacy.system.data.connections[0].name = 5),
            `${connection}/name`,
            'connection "conn-server-broker" name must be text',
        ],
        [
            "component description of a number",
            (legacy) => (legacy.system.data.components[0].description = 5),
            `${component}/description`,
            'component "comp-server" description must be text',
        ],
        [
            "component symbol of a number",
            (legacy) => (legacy.system.data.components[0].symbol = 5),
            `${component}/symbol`,
            'component "comp-server" symbol must be text',
        ],
        [
            "component name that cannot be turned into text",
            (legacy) => {
                legacy.system.data.components[0].name = { toString: 1 };
                delete legacy.system.data.connections[0].name;
            },
            `${component}/name`,
            'component "comp-server" name must be text',
        ],
        [
            "waypoint that is not a number",
            (legacy) => (legacy.system.data.connections[0].waypoints = [180, "240"]),
            `${connection}/waypoints`,
            'connection "conn-server-broker" waypoints must be a list of numbers',
        ],
        [
            "interface id repeated in the components' interface lists",
            (legacy) =>
                (legacy.system.data.components[1].communicationInterfaces = [
                    legacyCommunicationInterface({ name: "Copy" }),
                ]),
            "/system/data/components/1/communicationInterfaces/0/id",
            'communication interface "iface-https" appears twice',
        ],
        [
            "interface id repeated among the COMMUNICATION_INTERFACES points of attack",
            (legacy) =>
                legacy.system.data.pointsOfAttack.push(
                    legacyPointOfAttack({ id: "iface-https", type: "COMMUNICATION_INTERFACES", assets: [] })
                ),
            "/system/data/pointsOfAttack/3/id",
            'communication interface "iface-https" appears twice',
        ],
        [
            "interface icon of a number",
            (legacy) => (legacy.system.data.components[0].communicationInterfaces[0].icon = 5),
            `${interfaceRecord}/icon`,
            'communication interface "iface-https" icon must be text',
        ],
        [
            "component type point of attack that is unknown",
            (legacy) => (legacy.componentTypes[0].pointsOfAttack = ["BOGUS"]),
            "/componentTypes/0/pointsOfAttack/0",
            'componentTypes[0] has an unknown point of attack type "BOGUS"',
        ],
        [
            "component type point of attack that cannot be converted to text",
            (legacy) => (legacy.componentTypes[0].pointsOfAttack = [{ toString: 1 }]),
            "/componentTypes/0/pointsOfAttack/0",
            "componentTypes[0] has a point of attack type that is not text",
        ],
    ])("rejects a %s with a pointer into the uploaded file", (_case, breakField, pointer, message) => {
        expectUpgradeIssue(breakField, pointer, message);
    });

    it("treats null as missing", () => {
        const legacy: any = legacyV3Export();
        legacy.threats[0].doneEditing = null;
        legacy.system.data.connections[0].pinned = null;
        legacy.system.data.connections[0].name = null;
        legacy.system.data.components[0].description = null;
        legacy.system.data.components[0].symbol = null;
        legacy.system.data.components[0].communicationInterfaces[0].icon = null;
        const result = parseProjectFile(legacy);
        expect(result).toMatchObject({ ok: true });
        const file = result.ok ? result.file : undefined;
        expect(file?.threats[0]?.status).toBe("new");
        expect(file?.connections[0]?.pinned).toBe(false);
        expect(file?.connections[0]?.name).toBe("Connection: Web server -> Broker");
        expect(file?.components[0]).not.toHaveProperty("description");
        expect(file?.components[0]).not.toHaveProperty("symbol");
        expect(file?.communicationInterfaces[0]?.icon).toBeNull();
    });

    it("drops a null asset id and keeps the existing asset", () => {
        const file = upgraded((legacy) => (legacy.system.data.pointsOfAttack[0].assets = [30, null]));
        expect(file.pointsOfAttack[0]?.assets).toEqual(["A-1"]);
    });

    it("still rejects an asset id that is text", () => {
        expectUpgradeIssue(
            (legacy) => (legacy.system.data.pointsOfAttack[0].assets = ["x"]),
            "/system/data/pointsOfAttack/0/assets",
            'point of attack "poa-server-processing" has an asset list that cannot be read'
        );
    });

    it("accepts a component type symbol that is a data:image/jpg URL as image/jpeg", () => {
        const legacy: any = legacyV3Export();
        legacy.componentTypes[0].symbol = "data:image/jpg;base64,/9j/4AAQ";
        legacy.system.data.components[1].symbol = "data:image/jpg;base64,/9j/4AAQ";
        const result = parseProjectFile(legacy);
        expect(result).toMatchObject({ ok: true });
        expect(result.ok && result.file.componentTypes[0]?.symbol).toBe("data:image/jpeg;base64,/9j/4AAQ");
        expect(result.ok && result.file.components[1]).not.toHaveProperty("symbol");
    });

    it("keeps a component symbol that is a data:image/jpg URL as image/jpeg", () => {
        const file = upgraded((legacy) => (legacy.system.data.components[0].symbol = "data:image/jpg;base64,/9j/4AAQ"));
        expect(file.components[0]?.symbol).toBe("data:image/jpeg;base64,/9j/4AAQ");
    });

    it("forgives a fontSize and a bold of null on an annotation, like a fill of null", () => {
        const legacy: any = legacyV3Export();
        legacy.system.data.annotations = [
            legacyAnnotation({ id: "note-text", type: "text", text: "Hello", fontSize: null, bold: null }),
        ];
        const result = parseProjectFile(legacy);
        expect(result).toMatchObject({ ok: true });
        expect(result.ok && result.file.annotations[0]).not.toHaveProperty("fontSize");
        expect(result.ok && result.file.annotations[0]).not.toHaveProperty("bold");
    });

    it("drops a rooted symbol path that is no standard icon", () => {
        const file = upgraded((legacy) => (legacy.system.data.components[0].symbol = "/../../x.png"));
        expect(file.components[0]).not.toHaveProperty("symbol");
    });

    it("still normalizes a standard icon path", () => {
        const file = upgraded((legacy) => (legacy.system.data.components[0].symbol = LEGACY_USER_SYMBOL));
        expect(file.components[0]?.symbol).toBe(STANDARD_ICON_DATA_URLS.USERS);
    });
});

describe("legacy v3 fixtures", () => {
    // Example projects exported from a ThreatSea 1.6.4 production instance; every JSON file in the folder is picked up.
    const fixtureDirectory = path.resolve(import.meta.dirname, "fixtures/legacy-v3");
    const files = readdirSync(fixtureDirectory).filter((fileName) => fileName.endsWith(".json"));
    const readFixture = (fileName: string): any =>
        JSON.parse(readFileSync(path.join(fixtureDirectory, fileName), "utf8"));
    const canonical = (values: unknown[]): string[] => values.map((value) => JSON.stringify(value)).sort();
    const isCommunicationInterface = (pointOfAttack: { type: string }) =>
        pointOfAttack.type === "COMMUNICATION_INTERFACES";

    it("finds the example project exports", () => {
        expect(files).toEqual(
            expect.arrayContaining(["Small Example Project_export.json", "Large Example Project_export.json"])
        );
    });

    describe.each(files)("%s", (fileName) => {
        const legacy = readFixture(fileName);
        const system = legacy.system.data;
        const file = upgradeLegacyV3(legacy);

        it("passes the whole pipeline", () => {
            expect(parseProjectFile(legacy)).toMatchObject({ ok: true, upgradedFrom: "legacy-v3" });
        });

        it("keeps the project settings and the catalog", () => {
            const { name, description, confidentialityLevel, lineOfToleranceGreen, lineOfToleranceRed } =
                legacy.project;
            expect(file.project).toEqual({
                name,
                description,
                confidentialityLevel,
                lineOfToleranceGreen,
                lineOfToleranceRed,
            });
            expect(file.catalog).toMatchObject({ name: legacy.catalog.name, language: legacy.catalog.language });
            expect(file.catalog.threats).toHaveLength(legacy.catalogThreats.length);
            expect(file.catalog.measures).toHaveLength(legacy.catalogMeasures.length);
        });

        it("keeps every entity", () => {
            expect({
                componentTypes: file.componentTypes.length,
                components: file.components.length,
                communicationInterfaces: file.communicationInterfaces.length,
                pointsOfAttack: file.pointsOfAttack.length,
                connections: file.connections.length,
                annotations: file.annotations.length,
                assets: file.assets.length,
                threats: file.threats.length,
                measures: file.measures.length,
                measureImpacts: file.measureImpacts.length,
            }).toEqual({
                componentTypes: legacy.componentTypes.length,
                components: system.components.length,
                communicationInterfaces: system.pointsOfAttack.filter(isCommunicationInterface).length,
                pointsOfAttack: system.pointsOfAttack.filter((poa: { type: string }) => !isCommunicationInterface(poa))
                    .length,
                connections: system.connections.length,
                annotations: (system.annotations ?? []).length,
                assets: legacy.assets.length,
                threats: legacy.threats.length,
                measures: legacy.measures.length,
                measureImpacts: legacy.measureImpacts.length,
            });
        });

        it("keeps the system: components, communication interfaces and how connections link them", () => {
            expect(canonical(file.components.map(({ id, name, type, x, y }) => ({ id, name, type, x, y })))).toEqual(
                canonical(system.components.map(({ id, name, type, x, y }: any) => ({ id, name, type, x, y })))
            );
            const componentIdOf = new Map(file.components.map((component) => [component.key, component.id]));
            expect(
                canonical(
                    file.communicationInterfaces.map(({ id, name, component }) => ({
                        id,
                        name,
                        component: componentIdOf.get(component),
                    }))
                )
            ).toEqual(
                canonical(
                    system.connectionPoints.map(({ id, name, componentId }: any) => ({
                        id,
                        name,
                        component: componentId,
                    }))
                )
            );
            expect(
                canonical(
                    file.connections.map(({ id, name, from, to }) => ({
                        id,
                        name,
                        from: componentIdOf.get(from.component),
                        to: componentIdOf.get(to.component),
                        communicationInterface: from.communicationInterface ?? to.communicationInterface ?? null,
                    }))
                )
            ).toEqual(
                canonical(
                    system.connections.map(({ id, name, from, to }: any) => ({
                        id,
                        name,
                        from: from.id,
                        to: to.id,
                        communicationInterface: from.communicationInterfaceId ?? to.communicationInterfaceId ?? null,
                    }))
                )
            );
        });

        it("keeps assets, threats, measures and measure impacts", () => {
            const assetFields = ({ name, description, confidentiality, integrity, availability }: any) => ({
                name,
                description,
                confidentiality,
                integrity,
                availability,
            });
            expect(canonical(file.assets.map(assetFields))).toEqual(canonical(legacy.assets.map(assetFields)));

            const threatFields = ({ name, probability, confidentiality, integrity, availability }: any) => ({
                name,
                probability,
                confidentiality,
                integrity,
                availability,
            });
            expect(canonical(file.threats.map(threatFields))).toEqual(canonical(legacy.threats.map(threatFields)));

            expect(canonical(file.measures.map(({ name, scheduledAt }) => ({ name, scheduledAt })))).toEqual(
                canonical(
                    legacy.measures.map(({ name, scheduledAt }: any) => ({
                        name,
                        scheduledAt: scheduledAt.slice(0, 10),
                    }))
                )
            );

            // The keys follow the documented numbering, so an impact must point at the very threat and measure, not
            // at another one of the same name: measures are numbered in old-id order; threats are grouped by catalog
            // threat and point of attack in old-id order, and numbered within their group.
            const byOldId = (records: any[]) => [...records].sort((first, second) => first.id - second.id);
            const measureKeyOfOldId = new Map(
                byOldId(legacy.measures).map((measure, index) => [measure.id, toKey("M", index + 1)])
            );
            const threatGroups = new Map<string, number[]>();
            for (const threat of byOldId(legacy.threats)) {
                const group = JSON.stringify([threat.catalogThreatId, threat.pointOfAttackId]);
                threatGroups.set(group, [...(threatGroups.get(group) ?? []), threat.id]);
            }
            const threatKeyOfOldId = new Map(
                [...threatGroups.values()].flatMap((oldIds, groupIndex) =>
                    oldIds.map((oldId, index) => [oldId, toThreatKey(groupIndex + 1, index + 1)] as const)
                )
            );
            const impactFields = (threat: unknown, measure: unknown, impact: any) => ({
                threat,
                measure,
                setsOutOfScope: impact.setsOutOfScope,
                impactsProbability: impact.impactsProbability,
                impactsDamage: impact.impactsDamage,
                probability: impact.probability,
                damage: impact.damage,
            });
            expect(
                canonical(file.measureImpacts.map((impact) => impactFields(impact.threat, impact.measure, impact)))
            ).toEqual(
                canonical(
                    legacy.measureImpacts.map((impact: any) =>
                        impactFields(
                            threatKeyOfOldId.get(impact.threatId),
                            measureKeyOfOldId.get(impact.measureId),
                            impact
                        )
                    )
                )
            );
        });
    });
});

describe("upgrade errors", () => {
    it("point at the failing catalogThreatId", () => {
        const legacy = legacyV3Export();
        (legacy as any).threats[0].catalogThreatId = 11.5;
        const result = parseProjectFile(legacy);
        expect(result.ok === false && result.issues[0]!.pointer).toBe("/threats/0/catalogThreatId");
    });

    it("point at the failing measureImpacts threatId", () => {
        const legacy = legacyV3Export();
        (legacy as any).measureImpacts[0].threatId = 9999;
        const result = parseProjectFile(legacy);
        expect(result.ok === false && result.issues[0]!.pointer).toBe("/measureImpacts/0/threatId");
    });

    it("point into the uploaded file", () => {
        const legacy = legacyV3Export();
        (legacy as any).system.data.components[0].type = true;
        const result = parseProjectFile(legacy);
        expect(result).toMatchObject({ ok: false, stage: "upgrade" });
        if (!result.ok) {
            expect(result.issues[0]!.pointer).toBe("/system/data/components/0/type");
        }
    });
});
