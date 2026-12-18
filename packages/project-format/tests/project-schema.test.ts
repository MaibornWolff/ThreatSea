import { IMAGE_DATA_URL_PATTERN, SYSTEM_COMPONENT_SYMBOL_PATTERN } from "../src/constraints.js";
import type { CatalogFileV1 } from "../src/catalog/v1.schema.js";
import {
    compileProjectFileV1,
    PROJECT_SCHEMA_ID,
    toPattern,
    type ProjectFileV1,
    type ProjectFileV1ComponentType,
    type ProjectFileV1PointOfAttack,
    type ProjectFileV1Threat,
} from "../src/project/v1.schema.js";
import fullProject from "./fixtures/v1/project-full.json" with { type: "json" };
import minimalProject from "./fixtures/v1/project-minimal.json" with { type: "json" };

const validator = compileProjectFileV1();

function mutated(mutate: (project: any) => void): unknown {
    const project = structuredClone(fullProject);
    mutate(project);
    return project;
}

describe("ProjectFileV1Schema", () => {
    it("identifies itself with the project schema id", () => {
        expect(PROJECT_SCHEMA_ID).toBe("https://threatsea.invalid/schemas/project/1.json");
    });

    it.each([
        ["minimal", minimalProject],
        ["full", fullProject],
    ])("accepts the %s fixture", (_name, fixture) => {
        expect(validator.Check(fixture)).toBe(true);
    });

    it("rejects a key longer than 32 characters", () => {
        const errors = [...validator.Errors(mutated((project) => (project.components[0].key = `C-${"1".repeat(40)}`)))];
        expect(errors.map((error) => error.instancePath)).toContain("/components/0/key");
    });

    describe("points of attack on connections", () => {
        const onConnection = { id: "poa-on-conn-1", connection: "conn-1", assets: ["A-1"] };

        it("accepts a list of them", () => {
            expect(validator.Check(mutated((project) => (project.pointsOfAttackOnConnections = [onConnection])))).toBe(
                true
            );
        });

        it.each([
            ["an empty list", []],
            ["one with a type", [{ ...onConnection, type: "COMMUNICATION_INFRASTRUCTURE" }]],
            ["one without a connection", [{ id: "poa-on-conn-1", assets: [] }]],
        ])("rejects %s", (_case, pointsOfAttackOnConnections) => {
            expect(
                validator.Check(
                    mutated((project) => (project.pointsOfAttackOnConnections = pointsOfAttackOnConnections))
                )
            ).toBe(false);
        });
    });

    it("accepts a project without generator", () => {
        expect(validator.Check(mutated((project) => delete project.generator))).toBe(true);
    });

    it("accepts waypoints of any length (shape only)", () => {
        expect(validator.Check(mutated((project) => (project.connections[0].waypoints = [1, 2, 3])))).toBe(true);
    });

    it("accepts a component position that is not a whole number", () => {
        expect(
            validator.Check(
                mutated((project) => {
                    project.components[0].x = 1.5;
                    project.components[0].y = -7.25;
                })
            )
        ).toBe(true);
    });

    it("rejects a system id longer than 255 characters", () => {
        expect(validator.Check(mutated((project) => (project.components[0].id = "x".repeat(255))))).toBe(true);
        expect(validator.Check(mutated((project) => (project.components[0].id = "x".repeat(256))))).toBe(false);
    });

    it("validates the embedded catalog", () => {
        const errors = validator.Errors(mutated((project) => (project.catalog.threats = [{ key: "bad" }])));
        expect(errors.some((error) => error.instancePath.startsWith("/catalog/threats/0"))).toBe(true);
    });

    it.each([
        [
            "communication interface as point of attack type",
            (project: any) => (project.pointsOfAttack[0].type = "COMMUNICATION_INTERFACES"),
            "/pointsOfAttack/0/type",
        ],
        [
            "component type with wrong key prefix",
            (project: any) => (project.components[0].type = "TYPE-x"),
            "/components/0/type",
        ],
        [
            "measure scheduledAt as date-time",
            (project: any) => (project.measures[0].scheduledAt = "2026-12-08T00:00:00Z"),
            "/measures/0/scheduledAt",
        ],
        ["unknown threat status", (project: any) => (project.threats[0].status = "done"), "/threats/0/status"],
        [
            "$schema of project format 2",
            (project: any) => (project.$schema = "https://threatsea.invalid/schemas/project/2.json"),
            "/$schema",
        ],
        ["unknown property in an annotation", (project: any) => (project.annotations[0].extra = 1), "/annotations/0"],
        [
            "both-case data URL with a script MIME type",
            (project: any) => (project.components[1].symbol = "data:text/html;base64,AAAA"),
            "/components/1/symbol",
        ],
        [
            "a rooted path as a component symbol",
            (project: any) => (project.components[1].symbol = "/x.png"),
            "/components/1/symbol",
        ],
        ["unknown anchor", (project: any) => (project.connections[0].to.anchor = "middle"), "/connections/0/to/anchor"],
        ["unknown property at root", (project: any) => (project.extra = 1), ""],
    ])("rejects %s", (_description, mutate, expectedPointer) => {
        const errors = [...validator.Errors(mutated(mutate))];
        expect(errors.some((error) => error.instancePath === expectedPointer)).toBe(true);
    });

    it.each([
        ["project", (project: any) => (project.project.name = ""), "/project/name"],
        ["catalog", (project: any) => (project.catalog.name = ""), "/catalog/name"],
        ["asset", (project: any) => (project.assets[0].name = ""), "/assets/0/name"],
        ["catalog threat", (project: any) => (project.catalog.threats[0].name = ""), "/catalog/threats/0/name"],
        ["catalog measure", (project: any) => (project.catalog.measures[0].name = ""), "/catalog/measures/0/name"],
        ["generic threat", (project: any) => (project.genericThreats[0].name = ""), "/genericThreats/0/name"],
        ["threat", (project: any) => (project.threats[0].name = ""), "/threats/0/name"],
        ["measure", (project: any) => (project.measures[0].name = ""), "/measures/0/name"],
    ])("rejects an empty %s name", (_description, mutate, expectedPointer) => {
        const errors = [...validator.Errors(mutated(mutate))];
        expect(errors.some((error) => error.instancePath === expectedPointer)).toBe(true);
    });

    it.each([
        ["component type", (project: any) => (project.componentTypes[0].name = "")],
        ["component", (project: any) => (project.components[0].name = "")],
        ["communication interface", (project: any) => (project.communicationInterfaces[0].name = "")],
    ])("accepts an empty %s name, which the database allows", (_description, mutate) => {
        expect(validator.Check(mutated(mutate))).toBe(true);
    });

    it.each([
        ["component name", (project: any) => (project.components[0].name = "a\u0000b"), "/components/0/name"],
        [
            "threat description",
            (project: any) => (project.threats[0].description = "a\u0000b"),
            "/threats/0/description",
        ],
        ["annotation text", (project: any) => (project.annotations[5].text = "a\u0000b"), "/annotations/5/text"],
        [
            "catalog threat name",
            (project: any) => (project.catalog.threats[0].name = "a\u0000b"),
            "/catalog/threats/0/name",
        ],
        ["system id", (project: any) => (project.components[0].id = "a\u0000b"), "/components/0/id"],
        [
            "measure scheduledAt in year 0000",
            (project: any) => (project.measures[0].scheduledAt = "0000-01-01"),
            "/measures/0/scheduledAt",
        ],
        [
            "exportedAt with an offset",
            (project: any) => (project.generator.exportedAt = "2026-12-15T10:00:00+02:00"),
            "/generator/exportedAt",
        ],
    ])("rejects %s the database refuses", (_description, mutate, expectedPointer) => {
        const errors = [...validator.Errors(mutated(mutate))];
        expect(errors.some((error) => error.instancePath === expectedPointer)).toBe(true);
    });

    it("accepts an exportedAt in UTC", () => {
        expect(validator.Check(mutated((project) => (project.generator.exportedAt = "2026-12-15T10:00:00.000Z")))).toBe(
            true
        );
    });

    it.each([
        ["symbol data URL", (project: any) => (project.components[1].symbol = "data:image/png;base64,AA\u0000A")],
        ["key", (project: any) => (project.components[0].key = "C-1\u0000")],
    ])("rejects a NUL in a %s through its own pattern", (_description, mutate) => {
        expect(validator.Check(mutated(mutate))).toBe(false);
    });

    it("accepts a point of attack only on a component", () => {
        expect(validator.Check(fullProject)).toBe(true);
    });

    it.each([
        [
            "a connection instead of a component",
            (pointOfAttack: any) => {
                delete pointOfAttack.component;
                pointOfAttack.connection = "conn-1";
            },
        ],
        ["both a component and a connection", (pointOfAttack: any) => (pointOfAttack.connection = "conn-1")],
        ["no component", (pointOfAttack: any) => delete pointOfAttack.component],
    ])("rejects a point of attack with %s", (_description, mutate) => {
        expect(validator.Check(mutated((project) => mutate(project.pointsOfAttack[0])))).toBe(false);
    });

    it("accepts a communication interface on the target endpoint of a connection", () => {
        expect(fullProject.connections[1]?.to).toHaveProperty("communicationInterface", "iface-amqp-2");
        expect(validator.Check(fullProject)).toBe(true);
    });

    it("rejects a target communication interface id longer than the database column of point-of-attack ids", () => {
        const errors = [
            ...validator.Errors(
                mutated((project) => (project.connections[1].to.communicationInterface = "x".repeat(22)))
            ),
        ];
        expect(errors.some((error) => error.instancePath === "/connections/1/to/communicationInterface")).toBe(true);
    });

    describe("system ids", () => {
        // Ids that live only in the stored system JSON: the editor has written nanoids and 32-digit hex ids.
        it.each([
            [
                "component",
                (project: any, systemId: string) => (project.components[0].id = systemId),
                "/components/0/id",
            ],
            [
                "connection",
                (project: any, systemId: string) => (project.connections[0].id = systemId),
                "/connections/0/id",
            ],
            [
                "annotation",
                (project: any, systemId: string) => (project.annotations[0].id = systemId),
                "/annotations/0/id",
            ],
        ])("accepts any non-empty %s id up to 255 characters", (_kind, setId, expectedPointer) => {
            for (const systemId of ["0b63a949567c401ca1fe4542e1790dbd", "a.b c/../x", "x".repeat(255)]) {
                expect(validator.Check(mutated((project) => setId(project, systemId))), systemId).toBe(true);
            }
            const errors = [...validator.Errors(mutated((project) => setId(project, "")))];
            expect(errors.some((error) => error.instancePath === expectedPointer)).toBe(true);
        });

        // Point-of-attack and communication interface ids end up in generic_threats/threats.pointOfAttackId, a varchar(21).
        it.each([
            [
                "point of attack",
                (project: any, systemId: string) => (project.pointsOfAttack[0].id = systemId),
                "/pointsOfAttack/0/id",
            ],
            [
                "communication interface",
                (project: any, systemId: string) => (project.communicationInterfaces[0].id = systemId),
                "/communicationInterfaces/0/id",
            ],
            [
                "generic threat point of attack",
                (project: any, systemId: string) => (project.genericThreats[0].pointOfAttack = systemId),
                "/genericThreats/0/pointOfAttack",
            ],
        ])("accepts a %s id of up to 21 characters of any kind", (_kind, setId, expectedPointer) => {
            for (const systemId of ["V1StGXR8_Z5jdHi6B-myT", "a.b c/../x", "x"]) {
                expect(validator.Check(mutated((project) => setId(project, systemId))), systemId).toBe(true);
            }
            for (const systemId of ["", "x".repeat(22)]) {
                const errors = [...validator.Errors(mutated((project) => setId(project, systemId)))];
                expect(errors.some((error) => error.instancePath === expectedPointer)).toBe(true);
            }
        });
    });

    // Free text that lives only in the stored system JSON has no length limit there, so the file imposes none.
    it.each([
        ["component name", (project: any, text: string) => (project.components[0].name = text)],
        ["component description", (project: any, text: string) => (project.components[0].description = text)],
        [
            "communication interface name",
            (project: any, text: string) => (project.communicationInterfaces[0].name = text),
        ],
        [
            "communication interface icon",
            (project: any, text: string) => (project.communicationInterfaces[0].icon = text),
        ],
        ["annotation stroke", (project: any, text: string) => (project.annotations[0].stroke = text)],
        ["annotation fill", (project: any, text: string) => (project.annotations[0].fill = text)],
        ["annotation text", (project: any, text: string) => (project.annotations[5].text = text)],
    ])("accepts the %s at any length", (_field, setText) => {
        expect(validator.Check(mutated((project) => setText(project, "x".repeat(70_000))))).toBe(true);
    });

    // Text backed by a database column keeps that column's limit.
    it.each([
        ["project name", (project: any) => (project.project.name = "x".repeat(256)), "/project/name"],
        [
            "component type name",
            (project: any) => (project.componentTypes[0].name = "x".repeat(256)),
            "/componentTypes/0/name",
        ],
        ["asset name", (project: any) => (project.assets[0].name = "x".repeat(256)), "/assets/0/name"],
        [
            "threat description",
            (project: any) => (project.threats[0].description = "x".repeat(65_536)),
            "/threats/0/description",
        ],
    ])("rejects a %s longer than its database column", (_field, mutate, expectedPointer) => {
        const errors = [...validator.Errors(mutated(mutate))];
        expect(errors.some((error) => error.instancePath === expectedPointer)).toBe(true);
    });

    it("accepts an upper-case data URL symbol", () => {
        expect(
            validator.Check(mutated((project) => (project.components[1].symbol = "DATA:IMAGE/PNG;BASE64,AAAA")))
        ).toBe(true);
    });

    it.each([
        ["a duplicate point-of-attack type", ["USER_INTERFACE", "USER_INTERFACE"]],
        ["COMMUNICATION_INTERFACES", ["COMMUNICATION_INTERFACES"]],
        ["no point-of-attack type", []],
    ])("rejects a component type with %s", (_description, pointsOfAttack) => {
        const errors = [
            ...validator.Errors(mutated((project) => (project.componentTypes[0].pointsOfAttack = pointsOfAttack))),
        ];
        expect(errors.some((error) => error.instancePath.startsWith("/componentTypes/0/pointsOfAttack"))).toBe(true);
    });
});

describe("ProjectFileV1 static types", () => {
    it("keeps literal unions instead of collapsing them to never", () => {
        expectTypeOf<ProjectFileV1Threat["status"]>().toEqualTypeOf<
            "new" | "in progress" | "finalized" | "out of scope"
        >();
        expectTypeOf<ProjectFileV1ComponentType["standardIcon"]>().toEqualTypeOf<
            "USERS" | "CLIENT" | "SERVER" | "DATABASE" | undefined
        >();
        expectTypeOf<ProjectFileV1PointOfAttack["type"]>().toEqualTypeOf<
            | "COMMUNICATION_INFRASTRUCTURE"
            | "DATA_STORAGE_INFRASTRUCTURE"
            | "PROCESSING_INFRASTRUCTURE"
            | "USER_BEHAVIOUR"
            | "USER_INTERFACE"
        >();
        expectTypeOf<ProjectFileV1["project"]["lineOfToleranceGreen"]>().toEqualTypeOf<number>();
        expectTypeOf<CatalogFileV1["language"]>().toEqualTypeOf<"EN" | "DE">();
    });
});

describe("toPattern", () => {
    const samples = [
        "/path.png",
        "/Path/Icon.PNG",
        "/a/b.JpEg",
        "/x.gif",
        "data:image/png;base64,AAAA",
        "DATA:IMAGE/SVG+XML;BASE64,AAAA",
        "data:text/html;base64,AAAA",
        "data:image/png;base64,",
        "javascript:alert(1)",
    ];

    it.each([
        ["SYSTEM_COMPONENT_SYMBOL_PATTERN", SYSTEM_COMPONENT_SYMBOL_PATTERN],
        ["IMAGE_DATA_URL_PATTERN", IMAGE_DATA_URL_PATTERN],
    ])("matches the same samples as %s", (_name, expression) => {
        const expanded = new RegExp(toPattern(expression), "u");
        for (const sample of samples) {
            expect(expanded.test(sample), sample).toBe(expression.test(sample));
        }
    });
});
