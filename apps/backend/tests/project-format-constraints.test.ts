import {
    ANCHOR_ORIENTATIONS,
    ATTACKERS,
    CONFIDENTIALITY_LEVELS,
    LANGUAGES,
    POINT_OF_ATTACK_TYPES,
    STANDARD_COMPONENT_TYPES,
    STANDARD_ICONS,
    THREAT_STATUSES,
} from "@repo/project-format";
import { ATTACKERS as AttackerEnum } from "#types/attackers.types.js";
import { CONFIDENTIALITY_LEVELS as ConfidentialityLevelEnum } from "#types/confidentiality-levels.types.js";
import { LANGUAGES as LanguageEnum } from "#types/languages.type.js";
import { POINTS_OF_ATTACK } from "#types/points-of-attack.types.js";
import { STANDARD_ICONS as StandardIconEnum } from "#types/standard-icons.types.js";
import { AnchorOrientation, ComponentType } from "#types/system.types.js";
import { THREAT_STATUSES as ThreatStatusEnum } from "#types/threat-statuses.types.js";

const sortedValues = (enumeration: object) => Object.values(enumeration).sort();

describe("project-format constraints", () => {
    it.each([
        ["POINT_OF_ATTACK_TYPES", POINT_OF_ATTACK_TYPES, POINTS_OF_ATTACK],
        ["ATTACKERS", ATTACKERS, AttackerEnum],
        ["CONFIDENTIALITY_LEVELS", CONFIDENTIALITY_LEVELS, ConfidentialityLevelEnum],
        ["LANGUAGES", LANGUAGES, LanguageEnum],
        ["STANDARD_ICONS", STANDARD_ICONS, StandardIconEnum],
        ["THREAT_STATUSES", THREAT_STATUSES, ThreatStatusEnum],
        ["STANDARD_COMPONENT_TYPES", STANDARD_COMPONENT_TYPES, ComponentType],
        ["ANCHOR_ORIENTATIONS", ANCHOR_ORIENTATIONS, AnchorOrientation],
    ])("%s matches the backend enum", (_name, packageValues, backendEnum) => {
        expect([...packageValues].sort()).toEqual(sortedValues(backendEnum));
    });
});
