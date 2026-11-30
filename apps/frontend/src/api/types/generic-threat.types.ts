import type { ATTACKERS } from "#api/types/attackers.types.ts";
import type { POINTS_OF_ATTACK } from "#api/types/points-of-attack.types.ts";
import type { ExtendedThreat } from "#api/types/threat.types.ts";

export interface GenericThreat {
    id: number;
    number: number;
    projectId: number;
    catalogThreatId: number;
    pointOfAttackId: string;
    name: string;
    description: string;
    pointOfAttack: POINTS_OF_ATTACK;
    attacker: ATTACKERS;
    createdAt: string;
    updatedAt: string;
}

export interface GenericThreatWithExtendedThreats extends GenericThreat {
    componentName: string | null;
    componentType: number | null;
    interfaceName: string | null;
    threats: ExtendedThreat[];
}
