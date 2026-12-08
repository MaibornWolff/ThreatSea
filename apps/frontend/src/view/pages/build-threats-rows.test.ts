import type { GenericThreatWithExtendedThreats } from "#api/types/generic-threat.types.ts";
import { ATTACKERS } from "#api/types/attackers.types.ts";
import { POINTS_OF_ATTACK } from "#api/types/points-of-attack.types.ts";
import { THREAT_STATUSES } from "#api/types/threat-statuses.types.ts";
import type { ExtendedThreatWithMetrics } from "#application/hooks/use-generic-threats-list.hook.ts";
import { ALL_ROWS_PAGE_SIZE } from "#application/hooks/use-page-size-options.hook.ts";
import { createAsset, createThreat } from "#test-utils/builders.ts";
import { translationUtil } from "#utils/translations.ts";
import {
    buildThreatsRows,
    isThreatOnlySortField,
    type ThreatsPagination,
    type ThreatsSort,
} from "./build-threats-rows";

const englishT = translationUtil.getFixedT("en", "threatsPage");

const genericThreat = (id: number, name: string, number = id): GenericThreatWithExtendedThreats =>
    ({
        id,
        number,
        name,
        pointOfAttack: "USER_INTERFACE",
        attacker: "UNAUTHORISED_PARTIES",
        componentName: "Test Component",
        interfaceName: null,
        threats: [],
    }) as unknown as GenericThreatWithExtendedThreats;

const threat = (
    id: number,
    genericThreatId: number,
    overrides: Partial<ExtendedThreatWithMetrics> = {}
): ExtendedThreatWithMetrics => ({
    ...createThreat({ id, genericThreatId, genericThreatNumber: genericThreatId, number: id % 10 }),
    damage: 1,
    risk: 3,
    ...overrides,
});

// Spoofing (1) has two threats with its name; Tampering (2) has one renamed threat.
const genericThreats = [genericThreat(1, "Spoofing of identity"), genericThreat(2, "Tampering with data")];
const threatsByGenericThreatId = {
    1: [
        threat(11, 1, { name: "Spoofing of identity", status: THREAT_STATUSES.FINALIZED }),
        threat(12, 1, { name: "Spoofing of identity (duplicate)" }),
    ],
    2: [threat(21, 2, { name: "Checksum bypass" })],
};

const build = ({
    columnFilters = {},
    expanded = {},
    threats = threatsByGenericThreatId,
    generics = genericThreats,
    sort = { field: "name", direction: "asc" },
    page = { page: 0, pageSize: 100 },
}: {
    columnFilters?: Record<string, string>;
    expanded?: Record<number, boolean>;
    threats?: Record<number, ExtendedThreatWithMetrics[]>;
    generics?: GenericThreatWithExtendedThreats[];
    sort?: ThreatsSort;
    page?: ThreatsPagination;
} = {}) =>
    buildThreatsRows({
        genericThreats: generics,
        threatsByGenericThreatId: threats,
        expandedGenericThreatIds: expanded,
        columnFilters,
        sort,
        page,
        t: englishT,
    });

// A generic threat row reads "rowId (shown/total)".
const summarize = ({ rows }: ReturnType<typeof buildThreatsRows>) =>
    rows.map((row) =>
        row.rowType === "genericThreat" ? `${row.rowId} (${row.threatCount}/${row.totalThreatCount})` : row.rowId
    );

describe("buildThreatsRows", () => {
    it("lists every generic threat with its threat count while collapsed", () => {
        expect(summarize(build())).toEqual(["generic-1 (2/2)", "generic-2 (1/1)"]);
    });

    it("lists an expanded generic threat's threats under it", () => {
        expect(summarize(build({ expanded: { 1: true } }))).toEqual([
            "generic-1 (2/2)",
            "threat-11",
            "threat-12",
            "generic-2 (1/1)",
        ]);
    });

    it("shows the empty placeholder under an expanded generic threat without threats", () => {
        expect(summarize(build({ expanded: { 2: true }, threats: { ...threatsByGenericThreatId, 2: [] } }))).toEqual([
            "generic-1 (2/2)",
            "generic-2 (0/0)",
            "empty-2",
        ]);
    });

    it("hides a generic threat when neither it nor any of its threats matches a filter", () => {
        expect(summarize(build({ columnFilters: { name: "spoofing" } }))).toEqual(["generic-1 (2/2)"]);
    });

    it("keeps a generic threat for a matching threat and lists only the matching threats", () => {
        expect(summarize(build({ columnFilters: { name: "duplicate" }, expanded: { 1: true } }))).toEqual([
            "generic-1 (1/2)",
            "threat-12",
        ]);
    });

    it("never matches a generic threat itself on a threat-only filter", () => {
        expect(
            summarize(build({ columnFilters: { status: THREAT_STATUSES.FINALIZED }, expanded: { 1: true } }))
        ).toEqual(["generic-1 (1/2)", "threat-11"]);
    });

    it.each([
        { goal: "confidentiality", expected: ["generic-1 (1/2)", "threat-11", "generic-2 (1/1)", "threat-21"] },
        { goal: "integrity", expected: ["generic-1 (1/2)", "threat-12"] },
        { goal: "availability", expected: [] },
        { goal: "integrity,availability", expected: ["generic-1 (1/2)", "threat-12"] },
        {
            goal: "confidentiality,integrity",
            expected: ["generic-1 (2/2)", "threat-11", "threat-12", "generic-2 (1/1)", "threat-21"],
        },
    ])("lists only the threats with any of the protection goals '$goal'", ({ goal, expected }) => {
        const threatsWithGoals = {
            1: [
                threat(11, 1, { confidentiality: true, integrity: false, availability: false }),
                threat(12, 1, { confidentiality: false, integrity: true, availability: false }),
            ],
            2: [threat(21, 2, { confidentiality: true, integrity: false, availability: false })],
        };

        expect(
            summarize(
                build({
                    threats: threatsWithGoals,
                    columnFilters: { protectionGoals: goal },
                    expanded: { 1: true, 2: true },
                })
            )
        ).toEqual(expected);
    });

    it("hides a generic threat without threats under a protection goal filter", () => {
        expect(
            summarize(
                build({
                    threats: { ...threatsByGenericThreatId, 2: [] },
                    columnFilters: { protectionGoals: "confidentiality" },
                })
            )
        ).toEqual(["generic-1 (2/2)"]);
    });

    it("lists all threats of a generic threat matching the name filter, even renamed ones", () => {
        expect(summarize(build({ columnFilters: { name: "tampering" }, expanded: { 2: true } }))).toEqual([
            "generic-2 (1/1)",
            "threat-21",
        ]);
    });

    it("still applies threat-only filters to the threats of a generic threat matching the name filter", () => {
        expect(
            summarize(
                build({
                    columnFilters: { name: "spoofing", status: THREAT_STATUSES.FINALIZED },
                    expanded: { 1: true },
                })
            )
        ).toEqual(["generic-1 (1/2)", "threat-11"]);
        // Tampering matches the name, but its only threat is not finalized.
        expect(summarize(build({ columnFilters: { name: "tampering", status: THREAT_STATUSES.FINALIZED } }))).toEqual(
            []
        );
    });

    describe("point of attack and attacker filters", () => {
        const storageGenericThreat = {
            ...genericThreat(2, "Tampering with data"),
            pointOfAttack: POINTS_OF_ATTACK.DATA_STORAGE_INFRASTRUCTURE,
            attacker: ATTACKERS.ADMINISTRATORS,
        };
        const generics = [genericThreat(1, "Spoofing of identity"), storageGenericThreat];
        const threats = {
            ...threatsByGenericThreatId,
            2: [
                threat(21, 2, {
                    name: "Checksum bypass",
                    pointOfAttack: POINTS_OF_ATTACK.DATA_STORAGE_INFRASTRUCTURE,
                    attacker: ATTACKERS.ADMINISTRATORS,
                }),
            ],
        };

        it.each([
            { field: "pointOfAttack", filter: POINTS_OF_ATTACK.USER_INTERFACE, expected: ["generic-1 (2/2)"] },
            {
                field: "pointOfAttack",
                filter: POINTS_OF_ATTACK.DATA_STORAGE_INFRASTRUCTURE,
                expected: ["generic-2 (1/1)"],
            },
            {
                field: "pointOfAttack",
                filter: `${POINTS_OF_ATTACK.USER_INTERFACE},${POINTS_OF_ATTACK.DATA_STORAGE_INFRASTRUCTURE}`,
                expected: ["generic-1 (2/2)", "generic-2 (1/1)"],
            },
            { field: "pointOfAttack", filter: POINTS_OF_ATTACK.USER_BEHAVIOUR, expected: [] },
            { field: "attacker", filter: ATTACKERS.UNAUTHORISED_PARTIES, expected: ["generic-1 (2/2)"] },
            {
                field: "attacker",
                filter: `${ATTACKERS.SYSTEM_USERS},${ATTACKERS.ADMINISTRATORS}`,
                expected: ["generic-2 (1/1)"],
            },
            { field: "attacker", filter: ATTACKERS.APPLICATION_USERS, expected: [] },
        ])("lists the generic threats whose $field is one of '$filter'", ({ field, filter, expected }) => {
            expect(summarize(build({ generics, threats, columnFilters: { [field]: filter } }))).toEqual(expected);
        });

        it("matches the stored value, not part of its label", () => {
            const communicationGenericThreat = {
                ...genericThreat(3, "Eavesdropping"),
                pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INTERFACES,
            };

            expect(
                summarize(
                    build({
                        generics: [...generics, communicationGenericThreat],
                        threats,
                        columnFilters: { pointOfAttack: POINTS_OF_ATTACK.COMMUNICATION_INFRASTRUCTURE },
                    })
                )
            ).toEqual([]);
        });

        it("keeps a matching generic threat without threats", () => {
            expect(
                summarize(
                    build({
                        generics,
                        threats: { ...threats, 2: [] },
                        columnFilters: { attacker: ATTACKERS.ADMINISTRATORS },
                    })
                )
            ).toEqual(["generic-2 (0/0)"]);
        });

        it("lists all threats of a matching generic threat, still applying threat-only filters", () => {
            expect(
                summarize(
                    build({
                        generics,
                        threats,
                        columnFilters: {
                            pointOfAttack: POINTS_OF_ATTACK.USER_INTERFACE,
                            status: THREAT_STATUSES.FINALIZED,
                        },
                        expanded: { 1: true },
                    })
                )
            ).toEqual(["generic-1 (1/2)", "threat-11"]);
        });
    });

    describe("assets filter", () => {
        const credentials = createAsset({ id: 1, name: "User Credentials" });
        const backups = createAsset({ id: 2, name: "Database Backups" });
        const threatsWithAssets = {
            1: [threat(11, 1, { assets: [credentials, backups] }), threat(12, 1, { assets: [backups] })],
            2: [threat(21, 2, { assets: [] })],
        };
        const buildWithAssets = (assetsFilter: string) =>
            summarize(
                build({
                    threats: threatsWithAssets,
                    columnFilters: { assets: assetsFilter },
                    expanded: { 1: true, 2: true },
                })
            );

        it("lists the threats with an asset whose name contains the text, ignoring case", () => {
            expect(buildWithAssets("credential")).toEqual(["generic-1 (1/2)", "threat-11"]);
            expect(buildWithAssets("BACKUPS")).toEqual(["generic-1 (2/2)", "threat-11", "threat-12"]);
        });

        it("no longer matches the number of assets", () => {
            expect(buildWithAssets("2")).toEqual([]);
        });

        it("never matches a generic threat itself, even when its name contains the text", () => {
            expect(buildWithAssets("tampering")).toEqual([]);
        });
    });
});

// Database ids and reference numbers swapped: id 41 is T-2 and id 2 is T-41.
const swappedNumbers = {
    generics: [genericThreat(2, "Tampering with data", 41), genericThreat(41, "Spoofing of identity", 2)],
    threats: {
        2: [threat(21, 2, { genericThreatNumber: 41 })],
        41: [threat(411, 41, { genericThreatNumber: 2 })],
    },
};

describe("buildThreatsRows — reference filter", () => {
    const expandAll = { 1: true, 2: true, 41: true };

    it.each(["T-2", "t-2", "2"])("lists every threat of the generic threat with the reference %s", (filterValue) => {
        expect(summarize(build({ columnFilters: { reference: filterValue }, expanded: expandAll }))).toEqual([
            "generic-2 (1/1)",
            "threat-21",
        ]);
    });

    it.each(["T-1.2", "1.2"])("lists only the threat with the reference %s", (filterValue) => {
        expect(summarize(build({ columnFilters: { reference: filterValue }, expanded: expandAll }))).toEqual([
            "generic-1 (1/2)",
            "threat-12",
        ]);
    });

    it("matches whole references only, so T-1 does not find T-11", () => {
        const generics = [genericThreat(1, "Spoofing of identity"), genericThreat(11, "Elevation")];
        expect(summarize(build({ generics, threats: {}, columnFilters: { reference: "T-1" } }))).toEqual([
            "generic-1 (0/0)",
        ]);
    });

    it.each(["T-2", "T-2.1"])("matches %s on the reference number, not the database id", (filterValue) => {
        expect(
            summarize(build({ ...swappedNumbers, columnFilters: { reference: filterValue }, expanded: expandAll }))
        ).toEqual(["generic-41 (1/1)", "threat-411"]);
    });
});

describe("buildThreatsRows — sorting", () => {
    const expandAll = { 1: true, 2: true, 41: true };
    // Risk 4/12 under Spoofing, 20 under Tampering; statuses finalized/new and in progress.
    const ranked = {
        1: [
            threat(11, 1, { name: "Spoofing of identity", risk: 4, status: THREAT_STATUSES.FINALIZED }),
            threat(12, 1, { name: "Spoofing of identity (duplicate)", risk: 12, status: THREAT_STATUSES.NEW }),
        ],
        2: [threat(21, 2, { name: "Checksum bypass", risk: 20, status: THREAT_STATUSES.IN_PROGRESS })],
    };

    it("sorts generic threats by name descending, with their threats in the same direction", () => {
        expect(summarize(build({ sort: { field: "name", direction: "desc" }, expanded: expandAll }))).toEqual([
            "generic-2 (1/1)",
            "threat-21",
            "generic-1 (2/2)",
            "threat-12",
            "threat-11",
        ]);
    });

    it("sorts generic threats by their own component, keeping their threats in name order", () => {
        const generics = [
            { ...genericThreat(1, "Spoofing of identity"), componentName: "Alpha server" },
            { ...genericThreat(2, "Tampering with data"), componentName: "Zulu gateway" },
        ] as GenericThreatWithExtendedThreats[];
        expect(
            summarize(build({ generics, sort: { field: "componentName", direction: "desc" }, expanded: expandAll }))
        ).toEqual(["generic-2 (1/1)", "threat-21", "generic-1 (2/2)", "threat-11", "threat-12"]);
    });

    it("ranks generic threats by their riskiest threat for risk descending", () => {
        expect(
            summarize(build({ threats: ranked, sort: { field: "risk", direction: "desc" }, expanded: expandAll }))
        ).toEqual(["generic-2 (1/1)", "threat-21", "generic-1 (2/2)", "threat-12", "threat-11"]);
    });

    it("ranks generic threats by their least risky threat for risk ascending", () => {
        expect(
            summarize(build({ threats: ranked, sort: { field: "risk", direction: "asc" }, expanded: expandAll }))
        ).toEqual(["generic-1 (2/2)", "threat-11", "threat-12", "generic-2 (1/1)", "threat-21"]);
    });

    it("sorts generic threats and their threats by reference number, not as text", () => {
        const generics = [genericThreat(10, "Alpha"), genericThreat(9, "Beta")];
        const threats = {
            9: [threat(92, 9), threat(91, 9)],
            10: [threat(101, 10)],
        };
        expect(
            summarize(
                build({
                    generics,
                    threats,
                    sort: { field: "reference", direction: "asc" },
                    expanded: { 9: true, 10: true },
                })
            )
        ).toEqual(["generic-9 (2/2)", "threat-91", "threat-92", "generic-10 (1/1)", "threat-101"]);
    });

    it("sorts generic threats by their reference number, not their database id", () => {
        expect(
            summarize(build({ ...swappedNumbers, sort: { field: "reference", direction: "asc" }, expanded: expandAll }))
        ).toEqual(["generic-41 (1/1)", "threat-411", "generic-2 (1/1)", "threat-21"]);
    });

    it("sorts the status in workflow order, not alphabetically", () => {
        // new < in progress < finalized: Spoofing's new threat ranks it before Tampering's in-progress one.
        expect(
            summarize(build({ threats: ranked, sort: { field: "status", direction: "asc" }, expanded: expandAll }))
        ).toEqual(["generic-1 (2/2)", "threat-12", "threat-11", "generic-2 (1/1)", "threat-21"]);
    });

    it("lists a generic threat without threats last when sorting by a threat-only column", () => {
        const threats = { 1: ranked[1], 2: [] };
        for (const direction of ["asc", "desc"] as const) {
            expect(summarize(build({ threats, sort: { field: "risk", direction } }))).toEqual([
                "generic-1 (2/2)",
                "generic-2 (0/0)",
            ]);
        }
    });
});

describe("buildThreatsRows — pagination", () => {
    it("pages by generic threat, keeping an expanded generic threat's threats on its page", () => {
        const expanded = { 1: true, 2: true };

        const firstPage = build({ expanded, page: { page: 0, pageSize: 1 } });
        expect(summarize(firstPage)).toEqual(["generic-1 (2/2)", "threat-11", "threat-12"]);
        expect(firstPage.genericThreatCount).toBe(2);

        expect(summarize(build({ expanded, page: { page: 1, pageSize: 1 } }))).toEqual([
            "generic-2 (1/1)",
            "threat-21",
        ]);
    });

    it("pages after sorting, so the first page holds the top-ranked generic threats", () => {
        expect(
            summarize(build({ sort: { field: "name", direction: "desc" }, page: { page: 0, pageSize: 1 } }))
        ).toEqual(["generic-2 (1/1)"]);
    });

    it("puts every generic threat on one page for the 'All' page size", () => {
        const result = build({ expanded: { 1: true, 2: true }, page: { page: 0, pageSize: ALL_ROWS_PAGE_SIZE } });
        expect(summarize(result)).toEqual([
            "generic-1 (2/2)",
            "threat-11",
            "threat-12",
            "generic-2 (1/1)",
            "threat-21",
        ]);
        expect(result.genericThreatCount).toBe(2);
    });

    it("ignores a leftover page index for the 'All' page size", () => {
        expect(summarize(build({ page: { page: 1, pageSize: ALL_ROWS_PAGE_SIZE } }))).toEqual([
            "generic-1 (2/2)",
            "generic-2 (1/1)",
        ]);
    });

    it("counts the generic threats matching the filters across all pages", () => {
        const result = build({ columnFilters: { name: "spoofing" }, page: { page: 0, pageSize: 1 } });
        expect(result.genericThreatCount).toBe(1);
    });
});

describe("isThreatOnlySortField", () => {
    it("tells the columns only threat rows have values for from the generic threat's own columns", () => {
        expect(["description", "assets", "probability", "damage", "risk", "status"].every(isThreatOnlySortField)).toBe(
            true
        );
        expect(["reference", "name", "componentName", "pointOfAttack", "attacker"].some(isThreatOnlySortField)).toBe(
            false
        );
    });
});
