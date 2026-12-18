// Small, realistic exports of ThreatSea 1.x (datamodelVersion 3), modeled on the v1.6.4 export controller and database schema.

type LegacyRecord = Record<string, any>;

const PROJECT_ID = 7;
const TIMESTAMP = "2025-03-20T14:00:11.000Z";

export const LEGACY_SERVER_SYMBOL = "/static/media/server.2d2244a820a2ad07de7f.png";
export const LEGACY_USER_SYMBOL = "/static/media/user.58bb26216e266dcea65f.png";
export const CUSTOM_UPLOAD_SYMBOL = "data:image/png;base64,iVBORw0KGgo=";

export function legacyCatalogThreat(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 11,
        name: "Credential stuffing",
        description: "Attackers replay leaked credentials.",
        pointOfAttack: "PROCESSING_INFRASTRUCTURE",
        attacker: "UNAUTHORISED_PARTIES",
        probability: 3,
        confidentiality: true,
        integrity: false,
        availability: false,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        catalogId: 3,
        ...overrides,
    };
}

export function legacyCatalogMeasure(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 21,
        name: "Multi-factor authentication",
        description: "Require a second factor.",
        pointOfAttack: "USER_INTERFACE",
        attacker: "UNAUTHORISED_PARTIES",
        probability: null,
        confidentiality: true,
        integrity: false,
        availability: false,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        catalogId: 3,
        ...overrides,
    };
}

export function legacyComponentType(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 5,
        name: "Message broker",
        pointsOfAttack: ["COMMUNICATION_INTERFACES", "PROCESSING_INFRASTRUCTURE"],
        symbol: CUSTOM_UPLOAD_SYMBOL,
        standardIcon: null,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        projectId: PROJECT_ID,
        ...overrides,
    };
}

export function legacyComponent(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: "comp-server",
        name: "Web server",
        type: "SERVER",
        x: 100,
        y: 200,
        gridX: 20,
        gridY: 40,
        width: 80,
        height: 80,
        selected: false,
        projectId: PROJECT_ID,
        symbol: LEGACY_SERVER_SYMBOL,
        ...overrides,
    };
}

export function legacyCommunicationInterface(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: "iface-https",
        name: "HTTPS",
        icon: "Http",
        type: "COMMUNICATION_INTERFACES",
        projectId: PROJECT_ID,
        componentId: "comp-server",
        componentName: "Web server",
        ...overrides,
    };
}

export function legacyPointOfAttack(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: "poa-server-processing",
        name: null,
        type: "PROCESSING_INFRASTRUCTURE",
        componentId: "comp-server",
        connectionId: null,
        connectionPointId: null,
        projectId: PROJECT_ID,
        assets: [],
        ...overrides,
    };
}

export function legacyConnectionPoint(overrides: LegacyRecord = {}): LegacyRecord {
    return { id: "iface-https", name: "HTTPS", connectionId: "", projectId: PROJECT_ID, ...overrides };
}

export function legacyConnection(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: "conn-server-broker",
        name: "Connection: Web server -> Broker",
        from: { id: "comp-server", anchor: "right", type: "SERVER", communicationInterfaceId: "iface-https" },
        to: { id: "comp-broker", anchor: "left", type: 5 },
        connectionPoints: [],
        connectionPointsMeta: [],
        waypoints: [180, 240, 400, 240],
        recalculate: false,
        projectId: PROJECT_ID,
        pinned: true,
        ...overrides,
    };
}

export function legacyAnnotation(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: "note-rect",
        type: "rect",
        projectId: PROJECT_ID,
        x: 10,
        y: 20,
        stroke: "#ff0000",
        strokeWidth: 2,
        width: 50,
        height: 30,
        ...overrides,
    };
}

export function legacyAsset(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 30,
        name: "Customer data",
        description: "Names and addresses",
        confidentiality: 4,
        integrity: 3,
        availability: 2,
        confidentialityJustification: "Personal data",
        integrityJustification: "",
        availabilityJustification: "",
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        projectId: PROJECT_ID,
        ...overrides,
    };
}

export function legacyMeasure(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 50,
        name: "Enable MFA",
        description: "Roll out MFA for admins",
        scheduledAt: "2025-04-01",
        catalogMeasureId: 21,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        projectId: PROJECT_ID,
        ...overrides,
    };
}

export function legacyFlatThreat(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 100,
        pointOfAttackId: "poa-server-processing",
        name: "Refined credential stuffing",
        description: "Refined description",
        pointOfAttack: "PROCESSING_INFRASTRUCTURE",
        attacker: "UNAUTHORISED_PARTIES",
        probability: 3,
        confidentiality: true,
        integrity: false,
        availability: false,
        doneEditing: false,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        catalogThreatId: 11,
        projectId: PROJECT_ID,
        componentName: "Web server",
        componentType: "SERVER",
        ...overrides,
    };
}

export function legacyMeasureImpact(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 70,
        description: "Lowers likelihood",
        setsOutOfScope: false,
        impactsProbability: true,
        impactsDamage: false,
        probability: 2,
        damage: null,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        threatId: 100,
        measureId: 50,
        ...overrides,
    };
}

export function legacySystem(dataOverrides: LegacyRecord = {}): LegacyRecord {
    return {
        id: 1,
        projectId: PROJECT_ID,
        image: CUSTOM_UPLOAD_SYMBOL,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        data: {
            components: [
                legacyComponent({ communicationInterfaces: [legacyCommunicationInterface()] }),
                legacyComponent({
                    id: "comp-broker",
                    name: "Broker",
                    description: "Queues orders",
                    type: 5,
                    x: 400,
                    y: 200,
                    symbol: CUSTOM_UPLOAD_SYMBOL,
                }),
            ],
            connections: [legacyConnection()],
            pointsOfAttack: [
                legacyPointOfAttack({ assets: [30] }),
                legacyPointOfAttack({
                    id: "iface-https",
                    name: "HTTPS",
                    type: "COMMUNICATION_INTERFACES",
                    assets: [40],
                }),
                legacyPointOfAttack({ id: "poa-broker-processing", componentId: "comp-broker" }),
            ],
            connectionPoints: [legacyConnectionPoint()],
            annotations: [legacyAnnotation()],
            lastAutoSaveDate: "3/20/2025, 3:00:34 PM",
            ...dataOverrides,
        },
    };
}

/** A complete export containing every entity kind, consistent enough to upgrade into a valid Project File. */
export function legacyV3Export(overrides: LegacyRecord = {}): LegacyRecord {
    return {
        datamodelVersion: 3,
        project: {
            id: PROJECT_ID,
            name: "Legacy shop",
            description: "Exported from ThreatSea 1.6",
            confidentialityLevel: "CONFIDENTIAL",
            lineOfToleranceGreen: 4,
            lineOfToleranceRed: 20,
            createdAt: TIMESTAMP,
            updatedAt: TIMESTAMP,
            catalogId: 3,
            role: "OWNER",
        },
        assets: [legacyAsset(), legacyAsset({ id: 40, name: "Session tokens" })],
        system: legacySystem(),
        catalog: { id: 3, name: "Legacy catalog", language: "EN", createdAt: TIMESTAMP, updatedAt: TIMESTAMP },
        catalogThreats: [
            legacyCatalogThreat(),
            legacyCatalogThreat({
                id: 12,
                name: "Injection",
                description: "Crafted input alters queries.",
                pointOfAttack: "COMMUNICATION_INTERFACES",
                attacker: "APPLICATION_USERS",
            }),
        ],
        catalogMeasures: [legacyCatalogMeasure()],
        componentTypes: [legacyComponentType()],
        measures: [legacyMeasure()],
        threats: [
            legacyFlatThreat(),
            legacyFlatThreat({ id: 101, pointOfAttackId: "iface-https", catalogThreatId: 12, name: "SQL injection" }),
            legacyFlatThreat({ id: 102, name: "Password spraying", doneEditing: true }),
        ],
        measureImpacts: [legacyMeasureImpact()],
        ...overrides,
    };
}
