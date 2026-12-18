/**
 * Rebuilding the stored system JSON from a Project File: everything the file leaves out is recreated so the editor
 * works exactly as with a system it created itself.
 */
import { readFileSync } from "node:fs";
import { STANDARD_ICON_DATA_URLS, type ProjectFileV1 } from "@repo/project-format";
import { buildSystemData } from "#services/project-file/build-system-data.service.js";

const PROJECT_ID = 77;
const NOW = new Date("2026-12-10T08:30:00.000Z");
const CUSTOM_TYPE_SYMBOL = "data:image/png;base64,VFlQRQ==";

function loadFullProjectFile(): ProjectFileV1 {
    return JSON.parse(
        readFileSync(
            new URL("../../../packages/project-format/tests/fixtures/v1/project-full.json", import.meta.url),
            "utf-8"
        )
    ) as ProjectFileV1;
}

const componentTypeIdByKey = new Map([["TYPE-1", 41]]);
const assetIdByKey = new Map([
    ["A-1", 501],
    ["A-2", 502],
]);

function build(file: ProjectFileV1 = loadFullProjectFile(), typeIds = componentTypeIdByKey) {
    return buildSystemData(file, PROJECT_ID, typeIds, assetIdByKey, NOW);
}

function componentOf(file: ProjectFileV1, componentId: string) {
    return build(file).components.find((component) => component.id === componentId)!;
}

describe("buildSystemData", () => {
    it("derives the grid position from the pixel position", () => {
        const server = componentOf(loadFullProjectFile(), "comp-server-1");

        expect(server.x).toBe(100);
        expect(server.y).toBe(200);
        expect(server.gridX).toBe(20);
        expect(server.gridY).toBe(40);
    });

    it("restores the editor state of a placed component", () => {
        const server = componentOf(loadFullProjectFile(), "comp-server-1");

        expect(server).toMatchObject({
            width: 80,
            height: 80,
            selected: false,
            projectId: PROJECT_ID,
            name: "Web server",
            description: "Serves the app",
        });
    });

    it("leaves out the description when the file has none", () => {
        const broker = componentOf(loadFullProjectFile(), "comp-broker-2");

        expect(broker).not.toHaveProperty("description");
    });

    it("takes the component number from its key", () => {
        const file = JSON.parse(JSON.stringify(loadFullProjectFile()).replaceAll('"C-3"', '"C-17"')) as ProjectFileV1;

        expect(build(file).components.map((component) => component.number)).toEqual([1, 2, 17]);
    });

    it("restores the standard symbol of a component of a standard type", () => {
        expect(componentOf(loadFullProjectFile(), "comp-server-1").symbol).toBe(STANDARD_ICON_DATA_URLS.SERVER);
        expect(componentOf(loadFullProjectFile(), "comp-network-3").symbol).toBe(
            STANDARD_ICON_DATA_URLS.COMMUNICATION_INFRASTRUCTURE
        );
    });

    it("keeps a symbol the component overrides", () => {
        expect(componentOf(loadFullProjectFile(), "comp-broker-2").symbol).toBe("data:image/png;base64,iVBORw0KGgo=");
    });

    it("restores the symbol of a custom type from its uploaded image", () => {
        const file = loadFullProjectFile();
        file.componentTypes[0] = { ...file.componentTypes[0]!, symbol: CUSTOM_TYPE_SYMBOL };
        delete file.componentTypes[0].standardIcon;
        delete file.components[1]!.symbol;

        expect(componentOf(file, "comp-broker-2").symbol).toBe(CUSTOM_TYPE_SYMBOL);
    });

    it("restores the symbol of a custom type from its standard icon", () => {
        const file = loadFullProjectFile();
        delete file.components[1]!.symbol;

        expect(componentOf(file, "comp-broker-2").symbol).toBe(STANDARD_ICON_DATA_URLS.SERVER);
    });

    it("stores no symbol for a custom type without an image", () => {
        const file = loadFullProjectFile();
        delete file.componentTypes[0]!.standardIcon;
        delete file.components[1]!.symbol;

        expect(componentOf(file, "comp-broker-2").symbol).toBeNull();
    });

    it("remaps a custom component type to the id of the new component type row", () => {
        const system = build(loadFullProjectFile(), new Map([["TYPE-1", 4242]]));

        expect(system.components.map((component) => component.type)).toEqual([
            "SERVER",
            4242,
            "COMMUNICATION_INFRASTRUCTURE",
        ]);
        const [toBroker, networkToBroker] = system.connections;
        expect(toBroker!.from.type).toBe("SERVER");
        expect(toBroker!.to.type).toBe(4242);
        expect(networkToBroker!.from.type).toBe("COMMUNICATION_INFRASTRUCTURE");
        expect(networkToBroker!.to.type).toBe(4242);
    });

    it("stores a communication interface on its component, as point of attack and as connection point under one id", () => {
        const system = build();

        const server = system.components.find((component) => component.id === "comp-server-1")!;
        expect(server.communicationInterfaces).toEqual([
            {
                id: "iface-rest-1",
                name: "REST API",
                icon: "DeviceHub",
                type: "COMMUNICATION_INTERFACES",
                projectId: PROJECT_ID,
                componentId: "comp-server-1",
                componentName: "Web server",
            },
        ]);
        expect(system.pointsOfAttack.find((pointOfAttack) => pointOfAttack.id === "iface-rest-1")).toEqual({
            id: "iface-rest-1",
            name: "REST API",
            type: "COMMUNICATION_INTERFACES",
            componentId: "comp-server-1",
            componentName: "Web server",
            connectionId: null,
            connectionPointId: null,
            projectId: PROJECT_ID,
            assets: [501],
        });
        expect(system.connectionPoints.find((connectionPoint) => connectionPoint.id === "iface-rest-1")).toEqual({
            id: "iface-rest-1",
            name: "REST API",
            connectionId: "",
            projectId: PROJECT_ID,
            componentId: "comp-server-1",
            componentName: "Web server",
        });
    });

    it("gives a component without communication interfaces an empty communication interface list", () => {
        expect(componentOf(loadFullProjectFile(), "comp-network-3").communicationInterfaces).toEqual([]);
    });

    it("stores a point of attack of a component with its asset ids", () => {
        expect(build().pointsOfAttack.find((pointOfAttack) => pointOfAttack.id === "poa-processing-1")).toEqual({
            id: "poa-processing-1",
            name: null,
            type: "PROCESSING_INFRASTRUCTURE",
            componentId: "comp-server-1",
            componentName: null,
            connectionId: null,
            connectionPointId: null,
            projectId: PROJECT_ID,
            assets: [501, 502],
        });
    });

    it("stores the communication infrastructure point of attack on its component", () => {
        expect(build().pointsOfAttack.find((pointOfAttack) => pointOfAttack.id === "poa-network-3")).toMatchObject({
            componentId: "comp-network-3",
            connectionId: null,
            type: "COMMUNICATION_INFRASTRUCTURE",
            assets: [502],
        });
    });

    it("stores connections with their name and waypoints and without recalculation", () => {
        const [toBroker] = build().connections;

        expect(toBroker).toEqual({
            id: "conn-1",
            name: "Verbindung: Web server -> Broker",
            from: { id: "comp-server-1", anchor: "right", type: "SERVER", communicationInterfaceId: "iface-rest-1" },
            to: { id: "comp-broker-2", anchor: "left", type: 41, communicationInterfaceId: null },
            connectionPoints: [],
            connectionPointsMeta: [],
            waypoints: [250, 200, 300, 240],
            recalculate: false,
            pinned: false,
            projectId: PROJECT_ID,
            communicationInterfaceId: "iface-rest-1",
            communicationInterface: null,
        });
    });

    it("keeps the communication interface of the to endpoint on its connection endpoint only", () => {
        const networkToBroker = build().connections[1]!;

        expect(networkToBroker.to.communicationInterfaceId).toBe("iface-amqp-2");
        expect(networkToBroker.from.communicationInterfaceId).toBeNull();
        expect(networkToBroker.communicationInterfaceId).toBeNull();
    });

    it("keeps a pinned connection pinned", () => {
        const file = loadFullProjectFile();
        file.connections[0]!.pinned = true;

        expect(build(file).connections[0]!.pinned).toBe(true);
    });

    it("stores annotations with the project id", () => {
        const annotations = build().annotations!;

        expect(annotations).toHaveLength(6);
        expect(annotations[0]).toEqual({
            id: "ann-rect",
            type: "rect",
            x: 10,
            y: 10,
            rotation: 15,
            stroke: "#000000",
            strokeWidth: 2,
            fill: "#ffffff",
            width: 100,
            height: 50,
            projectId: PROJECT_ID,
        });
        expect(annotations.every((annotation) => annotation.projectId === PROJECT_ID)).toBe(true);
    });

    it("stamps the system with the import time in the format the editor saves", () => {
        const lastAutoSaveDate = build().lastAutoSaveDate;

        expect(lastAutoSaveDate).toMatch(/^\d{1,2}\/\d{1,2}\/2026, \d{1,2}:\d{2}:\d{2}\s[AP]M$/);
        expect(lastAutoSaveDate).toBe(NOW.toLocaleString("en"));
    });

    it("builds an empty system from a file without system entities", () => {
        const file = loadFullProjectFile();
        file.components = [];
        file.communicationInterfaces = [];
        file.pointsOfAttack = [];
        file.connections = [];
        file.annotations = [];

        expect(build(file)).toEqual({
            components: [],
            pointsOfAttack: [],
            connections: [],
            connectionPoints: [],
            annotations: [],
            lastAutoSaveDate: NOW.toLocaleString("en"),
        });
    });

    it("does not change the file it reads", () => {
        const file = loadFullProjectFile();
        const original = structuredClone(file);

        build(file);

        expect(file).toEqual(original);
    });
});
