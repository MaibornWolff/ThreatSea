import type { ProjectReport } from "#api/types/project.types.ts";
import type { MatrixColorKey } from "#view/colors/matrix.ts";
import { calcThreatNetRisk } from "#utils/calcRisk.ts";
import { THREAT_STATUSES } from "#api/types/threat-statuses.types.ts";
import { addThreatsToRiskMatrix } from "#utils/riskMatrix.ts";

export type ReportThreat = ProjectReport["threats"][number];
export type ReportMeasure = ProjectReport["measures"][number];

export interface RiskMatrixCell {
    color: MatrixColorKey;
    amount?: number;
}
export type RiskMatrix = RiskMatrixCell[][];

export interface RiskBarGraph {
    green: number;
    yellow: number;
    red: number;
}

export interface Milestone {
    measureSetId: number;
    measureSetName: string;
    measureSetPosition: number;
    matrix: RiskMatrix | null;
    barGraph: RiskBarGraph | null;
    measures?: ReportMeasure[];
    active?: boolean;
}

/**
 * True when the measure's set lies inside the [fromPosition, untilPosition] range of set positions
 * (inclusive). A measure without a set position is treated as out of range. A null bound means
 * "unbounded".
 */
const isMeasureWithinSetRange = (
    measure: { measureSetPosition?: number | null | undefined },
    fromPosition: number | null,
    untilPosition: number | null
): boolean => {
    const position = measure.measureSetPosition;
    if (typeof position !== "number") {
        return false;
    }
    if (fromPosition !== null && fromPosition > position) {
        return false;
    }
    if (untilPosition !== null && untilPosition < position) {
        return false;
    }
    return true;
};

export type OutOfScopeReason = "status" | "measure" | null;

/**
 * Why a threat carries no residual risk: because a user put it out of scope, or because one of
 * its measures does. Derived from the threat itself rather than from a net value of 0, since a
 * threat with no affected protection goal legitimately has a damage of 0.
 */
export const getOutOfScopeReason = (threat: {
    status: THREAT_STATUSES;
    measures: { setsOutOfScope: boolean }[];
}): OutOfScopeReason => {
    if (threat.status === THREAT_STATUSES.OUTOFSCOPE) {
        return "status";
    }
    if (threat.measures.some((measure) => measure.setsOutOfScope)) {
        return "measure";
    }
    return null;
};

/**
 * Keeps only the measures whose set lies inside the range on each threat and recomputes the
 * threat's net probability/damage/risk from the surviving measures, so the report reflects exactly
 * the measures shown for the selected sets. Returns the threats unchanged when no range is set.
 */
export const filterThreatsByMeasureSetRange = (
    threats: ReportThreat[],
    fromPosition: number | null,
    untilPosition: number | null
): ReportThreat[] => {
    if (fromPosition === null && untilPosition === null) {
        return threats;
    }
    return threats.map((threat) => {
        const filteredMeasures = threat.measures.filter((measure) =>
            isMeasureWithinSetRange(measure, fromPosition, untilPosition)
        );
        const { netProbability, netDamage, netRisk } = calcThreatNetRisk(threat, filteredMeasures);
        return {
            ...threat,
            measures: filteredMeasures,
            netProbability,
            netDamage,
            netRisk,
        };
    });
};

/**
 * Keeps only the measures whose set lies inside the range. Returns the measures unchanged when no
 * range is set.
 */
export const filterMeasuresByMeasureSetRange = (
    measures: ReportMeasure[],
    fromPosition: number | null,
    untilPosition: number | null
): ReportMeasure[] => {
    if (fromPosition === null && untilPosition === null) {
        return measures;
    }
    return measures.filter((measure) => isMeasureWithinSetRange(measure, fromPosition, untilPosition));
};

/**
 * Net risk of a threat when only the measures of the sets up to and including the given set
 * position are applied.
 */
export const calcActiveMeasureNetRisk = (threat: ReportThreat, measureSetPosition: number) => {
    const activeMeasures = threat.measures.filter(
        (measure) => typeof measure.measureSetPosition === "number" && measure.measureSetPosition <= measureSetPosition
    );
    return calcThreatNetRisk(threat, activeMeasures);
};

export const calcNetRiskMatrix = (
    threats: ReportThreat[] | null | undefined,
    matrix: RiskMatrix | null,
    measureSetPosition: number
): RiskMatrix | null => {
    if (!threats || !matrix) {
        return null;
    }
    return addThreatsToRiskMatrix(matrix, threats, (threat) => {
        const { netProbability, netDamage } = calcActiveMeasureNetRisk(threat, measureSetPosition);
        return { probability: netProbability, damage: netDamage };
    });
};

export const calcRiskBarGraph = (matrix: RiskMatrix | null): RiskBarGraph | null => {
    if (!matrix) {
        return null;
    }
    return matrix.reduce(
        (summary, row) => {
            row.forEach((cell) => {
                const { color, amount } = cell;
                if (typeof amount === "number" && (color === "green" || color === "yellow" || color === "red")) {
                    summary[color] += amount;
                }
            });
            return summary;
        },
        { green: 0, yellow: 0, red: 0 } as RiskBarGraph
    );
};
