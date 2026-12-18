import { checkProjectFileIntegrity } from "../src/integrity.js";
import type { ProjectFileV1 } from "../src/project/v1.schema.js";
import fullProject from "./fixtures/v1/project-full.json" with { type: "json" };

function check(mutate?: (project: any) => void) {
    const project = structuredClone(fullProject) as any;
    mutate?.(project);
    return checkProjectFileIntegrity(project as ProjectFileV1).issues;
}

function pointers(mutate: (project: any) => void): string[] {
    return check(mutate).map((issue) => issue.pointer);
}

describe("checkProjectFileIntegrity", () => {
    it("stops collecting at the cap", () => {
        const project = structuredClone(fullProject) as any;
        project.assets = Array.from({ length: 60 }, () => ({ ...project.assets[0], key: "A-1" }));
        const result = checkProjectFileIntegrity(project as ProjectFileV1);
        expect(result.issues).toHaveLength(50);
        expect(result.hasMoreIssues).toBe(true);
    });

    it("stays bounded for hundreds of thousands of issues", () => {
        const project = structuredClone(fullProject) as any;
        project.assets = Array.from({ length: 200_000 }, () => ({ ...project.assets[0], key: "A-1" }));
        const result = checkProjectFileIntegrity(project as ProjectFileV1);
        expect(result.issues).toHaveLength(50);
    });

    it("reports no more issues when the file has fewer than the cap", () => {
        const project = structuredClone(fullProject) as any;
        project.assets[1].key = "A-1";
        const result = checkProjectFileIntegrity(project as ProjectFileV1);
        expect(result.hasMoreIssues).toBe(false);
    });

    it("quotes at most 64 characters of a value", () => {
        const project = structuredClone(fullProject) as any;
        const hugeKey = "A".repeat(1_000_000);
        project.assets = Array.from({ length: 40 }, () => ({ ...project.assets[0], key: hugeKey }));
        const issues = checkProjectFileIntegrity(project as ProjectFileV1).issues;
        expect(issues.length).toBeGreaterThan(0);
        for (const issue of issues) {
            expect(issue.message.length).toBeLessThan(200);
        }
    });

    it("rejects a lone surrogate with its pointer", () => {
        expect(check((project) => (project.components[0].name = "bad \ud800 name"))).toContainEqual({
            pointer: "/components/0/name",
            message: "contains an invalid Unicode character",
        });
        expect(check((project) => (project.assets[0].name = "bad \udc00 name"))).toContainEqual({
            pointer: "/assets/0/name",
            message: "contains an invalid Unicode character",
        });
    });

    it("rejects a lone surrogate in an object key at the key's pointer", () => {
        expect(check((project) => (project.components[0]["bad\ud800"] = 1))).toContainEqual({
            pointer: "/components/0/bad\ud800",
            message: "contains an invalid Unicode character",
        });
    });

    it("accepts a valid surrogate pair", () => {
        expect(check((project) => (project.components[0].name = "ok \ud83d\ude00"))).toEqual([]);
    });

    it("accepts the full fixture", () => {
        expect(check()).toEqual([]);
    });

    describe("rule 1: uniqueness", () => {
        it("reports a duplicate asset key", () => {
            expect(pointers((projectFile) => (projectFile.assets[1].key = "A-1"))).toContain("/assets/1/key");
        });

        it("reports duplicate keys in the other collections", () => {
            expect(pointers((projectFile) => (projectFile.components[1].key = "C-1"))).toContain("/components/1/key");
            expect(
                pointers((projectFile) => projectFile.componentTypes.push({ ...projectFile.componentTypes[0] }))
            ).toEqual(["/componentTypes/1/key"]);
            expect(pointers((projectFile) => (projectFile.genericThreats[1].key = "T-1"))).toContain(
                "/genericThreats/1/key"
            );
            expect(pointers((projectFile) => (projectFile.threats[1].key = "T-1.1"))).toContain("/threats/1/key");
            expect(pointers((projectFile) => (projectFile.measures[1].key = "M-1"))).toContain("/measures/1/key");
        });

        it("reports a system id shared across entity kinds", () => {
            expect(
                pointers((projectFile) => {
                    projectFile.connections[0].id = "comp-server-1";
                    projectFile.pointsOfAttack[1].connection = "comp-server-1";
                })
            ).toEqual(["/connections/0/id"]);
        });

        it("reports a system id shared with an annotation", () => {
            expect(
                pointers((projectFile) =>
                    projectFile.annotations.push({
                        id: "conn-1",
                        type: "circle",
                        x: 0,
                        y: 0,
                        stroke: "#000",
                        strokeWidth: 1,
                        radius: 5,
                    })
                )
            ).toContain(`/annotations/${fullProject.annotations.length}/id`);
        });
    });

    describe("catalog keys", () => {
        it("reports duplicate catalog threat and measure keys", () => {
            expect(pointers((projectFile) => (projectFile.catalog.threats[1].key = "CAT-T-1"))).toContain(
                "/catalog/threats/1/key"
            );
            expect(
                pointers((projectFile) => projectFile.catalog.measures.push({ ...projectFile.catalog.measures[0] }))
            ).toContain("/catalog/measures/1/key");
        });
    });

    describe("reference number bound", () => {
        it("accepts the largest integer and rejects one above", () => {
            expect(
                check((projectFile) => {
                    projectFile.assets[1].key = "A-2147483646";
                    projectFile.pointsOfAttack[0].assets[1] = "A-2147483646";
                    projectFile.pointsOfAttack[1].assets[0] = "A-2147483646";
                })
            ).toEqual([]);
            expect(pointers((projectFile) => (projectFile.assets[1].key = "A-2147483647"))).toContain("/assets/1/key");
        });

        it("reports the new maximum in the message", () => {
            const issues = check((projectFile) => (projectFile.assets[1].key = "A-2147483647"));
            expect(issues.map((issue) => issue.message).join()).toContain("has a number above 2147483646");
        });

        it("checks the second number of a threat key", () => {
            expect(pointers((projectFile) => (projectFile.threats[1].key = "T-1.2147483647"))).toContain(
                "/threats/1/key"
            );
        });

        it("rejects overflowing keys of every kind", () => {
            expect(pointers((projectFile) => (projectFile.components[1].key = "C-2147483648"))).toContain(
                "/components/1/key"
            );
            expect(pointers((projectFile) => (projectFile.genericThreats[1].key = "T-2147483648"))).toContain(
                "/genericThreats/1/key"
            );
            expect(pointers((projectFile) => (projectFile.measures[1].key = "M-2147483648"))).toContain(
                "/measures/1/key"
            );
        });

        it("rejects an overflowing threat number beyond 2^53", () => {
            expect(pointers((projectFile) => (projectFile.threats[1].key = "T-1.99999999999999999999"))).toContain(
                "/threats/1/key"
            );
        });

        it("rejects an overflowing generic threat part of a threat key", () => {
            expect(pointers((projectFile) => (projectFile.threats[1].key = "T-99999999999.1"))).toContain(
                "/threats/1/key"
            );
        });
    });

    describe("rule 2: references", () => {
        it("reports an unknown component of a communication interface", () => {
            expect(pointers((projectFile) => (projectFile.communicationInterfaces[0].component = "C-9"))).toContain(
                "/communicationInterfaces/0/component"
            );
        });

        it("reports an unknown component of a point of attack", () => {
            expect(pointers((projectFile) => (projectFile.pointsOfAttack[0].component = "C-9"))).toEqual([
                "/pointsOfAttack/0/component",
            ]);
        });

        it("reports an unknown asset", () => {
            expect(pointers((projectFile) => (projectFile.pointsOfAttack[0].assets[1] = "A-9"))).toEqual([
                "/pointsOfAttack/0/assets/1",
            ]);
            expect(pointers((projectFile) => (projectFile.communicationInterfaces[0].assets[0] = "A-9"))).toEqual([
                "/communicationInterfaces/0/assets/0",
            ]);
        });

        it("reports unknown connection components", () => {
            expect(pointers((projectFile) => (projectFile.connections[0].from.component = "C-9"))).toContain(
                "/connections/0/from/component"
            );
            expect(pointers((projectFile) => (projectFile.connections[0].to.component = "C-9"))).toEqual([
                "/connections/0/to/component",
            ]);
        });

        it("reports an unknown connection communication interface", () => {
            expect(
                pointers((projectFile) => (projectFile.connections[0].from.communicationInterface = "nope"))
            ).toEqual(["/connections/0/from/communicationInterface"]);
        });

        it("reports a communication interface that belongs to another component", () => {
            expect(pointers((projectFile) => (projectFile.communicationInterfaces[0].component = "C-2"))).toEqual([
                "/connections/0/from/communicationInterface",
            ]);
        });

        it("reports an unknown communication interface on the target endpoint", () => {
            expect(pointers((projectFile) => (projectFile.connections[1].to.communicationInterface = "nope"))).toEqual([
                "/connections/1/to/communicationInterface",
            ]);
        });

        it("reports a target communication interface that belongs to another component", () => {
            expect(pointers((projectFile) => (projectFile.communicationInterfaces[1].component = "C-1"))).toEqual([
                "/connections/1/to/communicationInterface",
            ]);
        });

        it("reports an unknown component type", () => {
            expect(pointers((projectFile) => (projectFile.components[1].type = "TYPE-9"))).toEqual([
                "/components/1/type",
            ]);
        });

        it("reports unknown catalog and point of attack references of a generic threat", () => {
            expect(pointers((projectFile) => (projectFile.genericThreats[0].catalogThreat = "CAT-T-9"))).toEqual([
                "/genericThreats/0/catalogThreat",
            ]);
            expect(pointers((projectFile) => (projectFile.genericThreats[0].pointOfAttack = "nope"))).toEqual([
                "/genericThreats/0/pointOfAttack",
            ]);
        });

        it("reports an unknown generic threat of a threat", () => {
            expect(pointers((projectFile) => (projectFile.threats[0].genericThreat = "T-9"))).toContain(
                "/threats/0/genericThreat"
            );
        });

        it("reports an unknown catalog measure", () => {
            expect(pointers((projectFile) => (projectFile.measures[0].catalogMeasure = "CAT-M-9"))).toEqual([
                "/measures/0/catalogMeasure",
            ]);
        });

        it("reports unknown impact references", () => {
            expect(pointers((projectFile) => (projectFile.measureImpacts[0].threat = "T-9.1"))).toEqual([
                "/measureImpacts/0/threat",
            ]);
            expect(pointers((projectFile) => (projectFile.measureImpacts[0].measure = "M-9"))).toEqual([
                "/measureImpacts/0/measure",
            ]);
        });
    });

    describe("rule 3: threat key prefix", () => {
        it("reports a threat whose key does not belong to its generic threat", () => {
            expect(pointers((projectFile) => (projectFile.threats[1].key = "T-2.5"))).toEqual(["/threats/1/key"]);
        });
    });

    describe("rule 4: one generic threat per catalog threat and point of attack", () => {
        it("reports the later duplicate", () => {
            expect(
                pointers((projectFile) => {
                    projectFile.genericThreats[1].catalogThreat = "CAT-T-1";
                    projectFile.genericThreats[1].pointOfAttack = "poa-processing-1";
                })
            ).toContain("/genericThreats/1");
        });
    });

    describe("catalog threat point of attack", () => {
        it("accepts a type that differs from the referenced point of attack", () => {
            expect(check((projectFile) => (projectFile.catalog.threats[0].pointOfAttack = "USER_INTERFACE"))).toEqual(
                []
            );
            expect(check((projectFile) => (projectFile.catalog.threats[1].pointOfAttack = "USER_INTERFACE"))).toEqual(
                []
            );
        });
    });

    describe("rule 6: one impact per threat and measure", () => {
        it("reports the later duplicate", () => {
            expect(
                pointers((projectFile) => projectFile.measureImpacts.push({ ...projectFile.measureImpacts[0] }))
            ).toEqual(["/measureImpacts/2"]);
        });
    });

    describe("rule 7: impact values", () => {
        it("requires probability when impactsProbability", () => {
            expect(pointers((projectFile) => (projectFile.measureImpacts[0].probability = null))).toEqual([
                "/measureImpacts/0/probability",
            ]);
        });

        it("requires damage when impactsDamage", () => {
            expect(pointers((projectFile) => (projectFile.measureImpacts[0].impactsDamage = true))).toEqual([
                "/measureImpacts/0/damage",
            ]);
        });
    });

    describe("rule 8: component type icon", () => {
        it("rejects both symbol and standardIcon", () => {
            expect(
                pointers((projectFile) => (projectFile.componentTypes[0].symbol = "data:image/png;base64,AAAA"))
            ).toEqual(["/componentTypes/0"]);
        });
    });

    describe("rule 9: assets per list", () => {
        it("reports a repeated asset in one list", () => {
            expect(pointers((projectFile) => (projectFile.pointsOfAttack[0].assets = ["A-1", "A-1"]))).toEqual([
                "/pointsOfAttack/0/assets/1",
            ]);
        });
    });

    describe("rule 10: one point of attack per type and component", () => {
        it("reports a second point of attack of the same type on one component", () => {
            const issues = check((projectFile) =>
                projectFile.pointsOfAttack.push({
                    id: "poa-processing-dup",
                    component: "C-1",
                    type: "PROCESSING_INFRASTRUCTURE",
                    assets: [],
                })
            );
            expect(issues.map((issue) => issue.pointer)).toEqual(["/pointsOfAttack/2"]);
            expect(issues[0]?.message).toContain("PROCESSING_INFRASTRUCTURE");
        });

        it("accepts the same type on different components", () => {
            expect(
                pointers((projectFile) =>
                    projectFile.pointsOfAttack.push({
                        id: "poa-network-1",
                        component: "C-1",
                        type: "COMMUNICATION_INFRASTRUCTURE",
                        assets: [],
                    })
                )
            ).toEqual([]);
        });
    });

    describe("point of attack types per component", () => {
        it("accepts a point of attack of a type the component type does not list", () => {
            expect(
                pointers((projectFile) =>
                    projectFile.pointsOfAttack.push({
                        id: "poa-storage-2",
                        component: "C-2",
                        type: "DATA_STORAGE_INFRASTRUCTURE",
                        assets: [],
                    })
                )
            ).toEqual([]);
        });
    });

    describe("connections", () => {
        it("reports a connection from a component to itself", () => {
            const issues = check((projectFile) => {
                projectFile.connections[1].to = { component: "C-3", anchor: "bottom" };
            });
            expect(issues).toEqual([
                { pointer: "/connections/1/from/component", message: 'connects component "C-3" to itself' },
            ]);
        });

        it("reports an odd number of waypoint values", () => {
            const issues = check((projectFile) => (projectFile.connections[0].waypoints = [250, 200, 300]));
            expect(issues).toEqual([
                {
                    pointer: "/connections/0/waypoints",
                    message: "has an odd number of values: every waypoint needs an x and a y",
                },
            ]);
        });

        it("accepts a connection without waypoints", () => {
            expect(pointers((projectFile) => (projectFile.connections[0].waypoints = []))).toEqual([]);
        });
    });

    describe("points of attack on connections", () => {
        const onConnection = (overrides: Record<string, unknown> = {}) => ({
            id: "poa-on-conn-1",
            connection: "conn-1",
            assets: ["A-1"],
            ...overrides,
        });

        it("accepts one on an existing connection that a generic threat uses", () => {
            expect(
                pointers((projectFile) => {
                    projectFile.pointsOfAttackOnConnections = [onConnection()];
                    projectFile.genericThreats[0].pointOfAttack = "poa-on-conn-1";
                })
            ).toEqual([]);
        });

        it("reports an unknown connection", () => {
            const issues = check(
                (projectFile) => (projectFile.pointsOfAttackOnConnections = [onConnection({ connection: "conn-x" })])
            );
            expect(issues).toEqual([
                {
                    pointer: "/pointsOfAttackOnConnections/0/connection",
                    message: 'references unknown connection "conn-x"',
                },
            ]);
        });

        it("reports an unknown or repeated asset", () => {
            expect(
                pointers(
                    (projectFile) =>
                        (projectFile.pointsOfAttackOnConnections = [onConnection({ assets: ["A-9", "A-1", "A-1"] })])
                )
            ).toEqual(["/pointsOfAttackOnConnections/0/assets/0", "/pointsOfAttackOnConnections/0/assets/2"]);
        });

        it("reports an id that another point of attack already uses", () => {
            const issues = check(
                (projectFile) => (projectFile.pointsOfAttackOnConnections = [onConnection({ id: "poa-processing-1" })])
            );
            expect(issues).toEqual([
                { pointer: "/pointsOfAttackOnConnections/0/id", message: 'duplicate system id "poa-processing-1"' },
            ]);
        });
    });

    describe("rule 11: line of tolerance order", () => {
        it("reports a green line above the red line", () => {
            const issues = check((projectFile) => {
                projectFile.project.lineOfToleranceGreen = 20;
                projectFile.project.lineOfToleranceRed = 10;
            });
            expect(issues.map((issue) => issue.pointer)).toEqual(["/project/lineOfToleranceGreen"]);
            expect(issues[0]?.message).toContain("lineOfToleranceRed");
        });

        it("accepts equal lines", () => {
            expect(
                pointers((projectFile) => {
                    projectFile.project.lineOfToleranceGreen = 10;
                    projectFile.project.lineOfToleranceRed = 10;
                })
            ).toEqual([]);
        });
    });

    it("checks a reference with many digits without converting it", () => {
        const start = performance.now();
        const issues = check((projectFile) => (projectFile.assets[1].key = `A-${"9".repeat(1_000_000)}`));
        const elapsed = performance.now() - start;
        expect(issues.map((issue) => issue.pointer)).toContain("/assets/1/key");
        expect(elapsed).toBeLessThan(1000);
    });
});
