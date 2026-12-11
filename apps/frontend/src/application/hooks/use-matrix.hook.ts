import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ExtendedThreat } from "#api/types/threat.types.ts";
import type { MeasureImpact } from "#api/types/measure-impact.types.ts";
import { calcThreatNetRisk } from "#utils/calcRisk.ts";
import { createRiskMatrixDesign, addThreatsToRiskMatrix } from "#utils/riskMatrix.ts";
import { useCatalogMeasures } from "./use-catalog-measures.hook.ts";
import { useThreats } from "./use-threats.hook.ts";
import { useMeasureImpacts } from "./use-measureImpacts.hook.ts";
import { useMeasures } from "./use-measures.hook.ts";
import { useMeasureSets } from "./use-measure-sets.hook.ts";
import { useAppDispatch, useAppSelector } from "./use-app-redux.hook.ts";
import { projectsSelectors } from "#application/selectors/projects.selectors.ts";
import { ProjectsActions } from "#application/actions/projects.actions.ts";
import type { SortDirection } from "#application/actions/list.actions.ts";
import type { MatrixColorKey } from "#view/colors/matrix.ts";
import { calcDamage } from "#utils/helpers.ts";

export interface ThreatMeasure {
    measureId: number;
    active: boolean;
    catalogMeasureId: number | null;
    name: string;
    description: string;
    measureSetId: number;
    measureSetName: string;
    measureSetPosition: number;
    measureImpact: MeasureImpact | undefined;
}

export type ThreatWithMetrics = ExtendedThreat & {
    risk: number;
    damage: number;
    measures: ThreatMeasure[];
    newProbability: number;
    newDamage: number;
    newRisk: number;
    activeMeasures: number;
    measuresDone: boolean;
};

interface MatrixCell {
    color: MatrixColorKey;
    amount?: number;
    selected?: boolean;
}

export type MatrixGrid = MatrixCell[][];

interface TimelineMark {
    value: number;
    tooltipText: string;
    /** The measure set the mark stands for, or `null` for the Start mark. */
    measureSetId: number | null;
}

export interface TimelineData {
    marks: TimelineMark[];
    minValue: number;
    maxValue: number;
    /** The mark the slider rests on: `-1` is Start, `k` is the measure set at index `k`. */
    sliderIndex: number;
}

/** One checkbox of the measure set toggles, shown below the mark of its set on the timeline slider. */
export interface MeasureSetToggle {
    id: number;
    name: string;
    description: string;
    measureCount: number;
    enabled: boolean;
}

export interface SelectedMatrixCell {
    probability: number;
    damage: number;
}

interface UseMatrixArgs {
    projectId: number;
    catalogId: number;
    language: string;
}

const searchableThreatFields: (keyof Pick<ThreatWithMetrics, "name" | "description" | "componentName">)[] = [
    "name",
    "description",
    "componentName",
];

const START_INDEX = -1;

export const useMatrix = ({ projectId, catalogId }: UseMatrixArgs) => {
    const { t } = useTranslation("common");
    const dispatch = useAppDispatch();
    const project = useAppSelector((state) => projectsSelectors.selectById(state, projectId));
    const lineOfToleranceDraft = useAppSelector((state) => state.projects.lineOfToleranceDraft);
    const projectDraft = lineOfToleranceDraft?.projectId === projectId ? lineOfToleranceDraft : undefined;
    const currentGreenValue = projectDraft?.lineOfToleranceGreen ?? project?.lineOfToleranceGreen ?? 6;
    const currentRedValue = projectDraft?.lineOfToleranceRed ?? project?.lineOfToleranceRed ?? 15;

    const { items: threatsRaw, loadThreats } = useThreats({ projectId });
    const { loadCatalogMeasures } = useCatalogMeasures({ catalogId });
    const { items: measureImpacts, loadMeasureImpacts, deleteMeasureImpact } = useMeasureImpacts({ projectId });
    const { items: measures, measureCountByMeasureSetId, loadMeasures, deleteMeasure } = useMeasures({ projectId });
    const { items: measureSets } = useMeasureSets({ projectId });

    const [selectedCell, setSelectedCell] = useState<SelectedMatrixCell | null>(null);
    const [requestedSliderIndex, setRequestedSliderIndex] = useState<number>(START_INDEX);
    const [requestedMeasureSetIds, setRequestedMeasureSetIds] = useState<ReadonlySet<number>>(new Set());
    const [isMeasureSetTogglesExpanded, setIsMeasureSetTogglesExpanded] = useState<boolean>(false);
    const [threatSearchValue, setThreatSearchValue] = useState<string>("");
    const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
    const [sortBy, setSortBy] = useState<"name" | "newProbability" | "newRisk" | "componentName">("name");

    // Measure sets can be deleted elsewhere, so the stored selection is clamped to the sets that still exist.
    const sliderIndex = Math.max(START_INDEX, Math.min(requestedSliderIndex, measureSets.length - 1));
    const enabledMeasureSetIds = useMemo(() => {
        const existingIds = new Set(measureSets.map((measureSet) => measureSet.id));
        return new Set([...requestedMeasureSetIds].filter((measureSetId) => existingIds.has(measureSetId)));
    }, [measureSets, requestedMeasureSetIds]);

    const threats: ThreatWithMetrics[] = useMemo(
        () =>
            threatsRaw
                .map((threat) => {
                    const damage = calcDamage(threat);
                    const risk = threat.probability * damage;
                    return {
                        ...threat,
                        risk,
                        damage,
                    };
                })
                .map((threat) => {
                    return {
                        ...threat,
                        measures: measures
                            .filter((measure) => {
                                return measureImpacts.some((measureImpact) => {
                                    return measureImpact.measureId == measure.id && measureImpact.threatId == threat.id;
                                });
                            })
                            .map((measure) => {
                                return {
                                    measureId: measure.id,
                                    active: enabledMeasureSetIds.has(measure.measureSetId),
                                    catalogMeasureId: measure.catalogMeasureId,
                                    name: measure.name,
                                    description: measure.description,
                                    measureSetId: measure.measureSetId,
                                    measureSetName: measure.measureSetName,
                                    measureSetPosition: measure.measureSetPosition,
                                    measureImpact: measureImpacts.find((measureImpact) => {
                                        return (
                                            measureImpact.measureId == measure.id && measureImpact.threatId == threat.id
                                        );
                                    }),
                                };
                            }),
                    };
                })
                .map((threat) => {
                    const { measures, probability, damage } = threat;
                    const activeMeasureImpacts = measures
                        .filter((measure) => measure.active)
                        .map((measure) => measure.measureImpact);
                    const {
                        netProbability: newProbability,
                        netDamage: newDamage,
                        netRisk: newRisk,
                    } = calcThreatNetRisk(threat, activeMeasureImpacts);
                    const risk = probability * damage;
                    const activeMeasures = measures.filter((measure) => measure.active).length;
                    const measuresDone =
                        activeMeasures === measures.length || (newDamage === 1 && newProbability === 1);
                    return {
                        ...threat,
                        risk,
                        newRisk,
                        newProbability,
                        newDamage,
                        activeMeasures,
                        measuresDone,
                    };
                }),
        [threatsRaw, measures, enabledMeasureSetIds, measureImpacts]
    );

    const matrixDesign: MatrixGrid = useMemo(() => {
        return createRiskMatrixDesign(currentGreenValue, currentRedValue);
    }, [currentGreenValue, currentRedValue]);

    const matrix: MatrixGrid = useMemo(() => {
        return addThreatsToRiskMatrix(matrixDesign, threats, (threat) => ({
            probability: threat.newProbability,
            damage: threat.newDamage,
        }));
    }, [threats, matrixDesign]);

    const filteredThreats: ThreatWithMetrics[] = useMemo(() => {
        const lowerCaseSearchValue = threatSearchValue.toLowerCase();
        return threats.filter((threat) => {
            const searchableValues = [
                ...searchableThreatFields.map((searchField) => threat[searchField]?.replace(/_/g, " ") ?? ""),
                t(`attackerList.${threat.attacker}`),
                t(`pointsOfAttackList.${threat.pointOfAttack}`),
            ];

            return (
                ((selectedCell === null ||
                    (threat.newProbability === selectedCell?.probability &&
                        threat.newDamage === selectedCell?.damage)) &&
                    searchableValues.some((searchableValue) =>
                        searchableValue.toLowerCase().includes(lowerCaseSearchValue)
                    )) ||
                `${threat.id}` == threatSearchValue
            );
        });
    }, [threats, selectedCell, threatSearchValue, t]);

    const matrixSelected = useMemo<MatrixGrid>(() => {
        return matrix.map((row, y) =>
            row.map((cell, x) => {
                const probability = 5 - y;
                const damage = x + 1;
                return {
                    ...cell,
                    selected: selectedCell?.probability === probability && selectedCell?.damage === damage,
                };
            })
        );
    }, [matrix, selectedCell]);

    const timeline: TimelineData = useMemo(() => {
        if (measureSets.length === 0) {
            return {
                marks: [],
                minValue: START_INDEX,
                maxValue: 0,
                sliderIndex,
            };
        }

        const startLabel = t("timelineStart", { ns: "riskPage" });
        const marks: TimelineMark[] = measureSets.map((measureSet, index) => ({
            value: index,
            tooltipText: measureSet.name,
            measureSetId: measureSet.id,
        }));

        return {
            marks: [{ value: START_INDEX, tooltipText: startLabel, measureSetId: null }, ...marks],
            minValue: START_INDEX,
            maxValue: measureSets.length - 1,
            sliderIndex,
        };
    }, [measureSets, sliderIndex, t]);

    const measureSetToggles: MeasureSetToggle[] = useMemo(
        () =>
            measureSets.map((measureSet) => ({
                id: measureSet.id,
                name: measureSet.name,
                description: measureSet.description,
                measureCount: measureCountByMeasureSetId.get(measureSet.id) ?? 0,
                enabled: enabledMeasureSetIds.has(measureSet.id),
            })),
        [measureSets, measureCountByMeasureSetId, enabledMeasureSetIds]
    );

    const sortedThreats: ThreatWithMetrics[] = useMemo(
        () =>
            filteredThreats.sort((a, b) => {
                if (sortDirection === "asc") {
                    if (typeof a[sortBy] === "string" && typeof b[sortBy] === "string") {
                        return a[sortBy].toLowerCase() < b[sortBy].toLowerCase() ? -1 : 1;
                    } else {
                        return (a[sortBy] ?? "") < (b[sortBy] ?? "") ? -1 : 1;
                    }
                } else {
                    if (typeof a[sortBy] === "string" && typeof b[sortBy] === "string") {
                        return a[sortBy].toLowerCase() > b[sortBy].toLowerCase() ? -1 : 1;
                    } else {
                        return (a[sortBy] ?? "") > (b[sortBy] ?? "") ? -1 : 1;
                    }
                }
            }),
        [filteredThreats, sortBy, sortDirection]
    );

    useEffect(() => {
        loadCatalogMeasures();
    }, [projectId, loadCatalogMeasures]);

    useEffect(() => {
        loadMeasureImpacts();
    }, [projectId, loadMeasureImpacts]);

    useEffect(() => {
        loadMeasures();
    }, [projectId, loadMeasures]);

    /**
     * Moves the timeline slider. The measure sets up to and including the
     * given index become the enabled ones, replacing any earlier selection.
     * Start (`-1`) enables none.
     */
    const setTimelineIndex = (index: number) => {
        const clampedIndex = Math.max(START_INDEX, Math.min(index, measureSets.length - 1));
        setRequestedSliderIndex(clampedIndex);
        setRequestedMeasureSetIds(new Set(measureSets.slice(0, clampedIndex + 1).map((measureSet) => measureSet.id)));
    };

    /** Enables or disables a single measure set without moving the slider. */
    const toggleMeasureSet = (measureSetId: number) => {
        const next = new Set(enabledMeasureSetIds);
        if (next.has(measureSetId)) {
            next.delete(measureSetId);
        } else {
            next.add(measureSetId);
        }
        setRequestedMeasureSetIds(next);
    };

    /**
     * Shows or hides the measure set toggles. Hiding them drops the individual toggle
     * choices, so the enabled measure sets follow the slider alone.
     */
    const setMeasureSetTogglesExpanded = (isExpanded: boolean) => {
        setIsMeasureSetTogglesExpanded(isExpanded);
        if (!isExpanded) {
            setTimelineIndex(sliderIndex);
        }
    };

    const setLineOfTolerance = (lineOfToleranceGreen: number, lineOfToleranceRed: number) => {
        dispatch(ProjectsActions.setLineOfToleranceDraft({ projectId, lineOfToleranceGreen, lineOfToleranceRed }));
    };

    const resetLineOfTolerance = () => {
        dispatch(ProjectsActions.clearLineOfToleranceDraft());
    };

    return {
        setSelectedCell,
        setTimelineIndex,
        toggleMeasureSet,
        setMeasureSetTogglesExpanded,
        setSortDirection,
        setSortBy,
        setThreatSearchValue,
        deleteMeasure,
        deleteMeasureImpact,
        setLineOfTolerance,
        resetLineOfTolerance,
        loadMeasures,
        loadThreats: loadThreats,
        loadCatalogMeasures,
        currentRedValue,
        currentGreenValue,
        sortBy,
        sortDirection,
        matrix: matrixSelected,
        selectedCell,
        threats: sortedThreats,
        timeline,
        measureSetToggles,
        isMeasureSetTogglesExpanded,
    };
};
