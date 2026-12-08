import Add from "@mui/icons-material/Add";
import Block from "@mui/icons-material/Block";
import CheckCircle from "@mui/icons-material/CheckCircle";
import ChevronRight from "@mui/icons-material/ChevronRight";
import ContentCopy from "@mui/icons-material/ContentCopy";
import Delete from "@mui/icons-material/Delete";
import Edit from "@mui/icons-material/Edit";
import ExpandMore from "@mui/icons-material/ExpandMore";
import FiberManualRecord from "@mui/icons-material/FiberManualRecord";
import { Box, MenuItem, Select, Typography } from "@mui/material";
import { type GridColDef, type GridRenderCellParams } from "@mui/x-data-grid";
import type { TFunction } from "i18next";
import type { GenericThreatWithExtendedThreats } from "#api/types/generic-threat.types.ts";
import type { ExtendedThreat } from "#api/types/threat.types.ts";
import { ATTACKERS } from "#api/types/attackers.types.ts";
import { POINTS_OF_ATTACK } from "#api/types/points-of-attack.types.ts";
import { PROTECTION_GOALS, type ProtectionGoal } from "#api/types/protection-goals.types.ts";
import { THREAT_STATUSES } from "#api/types/threat-statuses.types.ts";
import { checkUserRole, USER_ROLES } from "#api/types/user-roles.types.ts";
import type { ExtendedThreatWithMetrics } from "#application/hooks/use-generic-threats-list.hook.ts";
import { ColumnFilterHeader } from "#view/components/column-filter-header.component.tsx";
import { IconButton } from "#view/components/icon-button.component.tsx";
import { OverflowText } from "#view/components/overflow-text.component.tsx";
import { SelectionFilter } from "#view/components/selection-filter.component.tsx";
import { formatReference, formatThreatReference } from "#utils/reference.ts";
import { REFERENCE_COLUMN_WIDTH, REFERENCE_FIELD } from "./create-reference-column";

export type ThreatsGridRow =
    | {
          rowType: "genericThreat";
          rowId: string;
          genericThreat: GenericThreatWithExtendedThreats;
          // threats shown under the current column filters
          threatCount: number;
          totalThreatCount: number;
          isExpanded: boolean;
      }
    | { rowType: "threat"; rowId: string; threat: ExtendedThreatWithMetrics }
    | { rowType: "noThreats"; rowId: string };

export const GENERIC_THREAT_ROW_PREFIX = "generic-";
export const THREAT_ROW_PREFIX = "threat-";

export const formatComponentName = (
    entity: Pick<GenericThreatWithExtendedThreats, "pointOfAttack" | "componentName" | "interfaceName">,
    t: TFunction
): string => {
    if (entity.pointOfAttack === POINTS_OF_ATTACK.COMMUNICATION_INTERFACES) {
        return `${entity.componentName || t("unknown")}${entity.interfaceName ? ` > ${entity.interfaceName}` : ""}`;
    }
    return entity.componentName ?? "";
};

interface ColumnConfig {
    t: TFunction;
    userRole: USER_ROLES | undefined;
    columnFilters: Record<string, string>;
    onFilterChange: (field: string, value: string) => void;
    expandedFilters: Record<string, boolean>;
    onToggleFilterExpanded: (field: string) => void;
    onToggleGenericThreat: (genericThreatId: number) => void;
    onAssetHover: (event: React.SyntheticEvent<HTMLElement>, assets: ExtendedThreat["assets"]) => void;
    onAssetHoverEnd: () => void;
    onAddThreat: (event: React.MouseEvent<HTMLElement>, genericThreat: GenericThreatWithExtendedThreats) => void;
    onEditThreat: (event: React.MouseEvent<HTMLElement>, threat: ExtendedThreat) => void;
    onDuplicateThreat: (event: React.MouseEvent<HTMLElement>, threat: ExtendedThreatWithMetrics) => void;
    onDeleteThreat: (event: React.MouseEvent<HTMLElement>, threat: ExtendedThreatWithMetrics) => void;
}

const cellText = { fontSize: "0.875rem" } as const;

// The numeric columns abbreviate their header (the full name is its tooltip). This fits the abbreviation,
// its filter toggle and DataGrid's sort icon; narrower, a sorted column clips the label.
const METRIC_COLUMN_WIDTH = 110;

export const POINT_OF_ATTACK_OPTIONS = Object.values(POINTS_OF_ATTACK);
export const ATTACKER_OPTIONS = Object.values(ATTACKERS);

const threatStatusPresentation: Record<THREAT_STATUSES, { icon: React.ReactElement; color: string }> = {
    [THREAT_STATUSES.NEW]: { icon: <FiberManualRecord sx={{ fontSize: 16 }} />, color: "text.statusNew" },
    [THREAT_STATUSES.IN_PROGRESS]: { icon: <Edit sx={{ fontSize: 16 }} />, color: "secondary.main" },
    [THREAT_STATUSES.FINALIZED]: { icon: <CheckCircle sx={{ fontSize: 16 }} />, color: "success.main" },
    [THREAT_STATUSES.OUTOFSCOPE]: { icon: <Block sx={{ fontSize: 16 }} />, color: "text.statusNeutral" },
};

export const createThreatsColumns = ({
    t,
    userRole,
    columnFilters,
    onFilterChange,
    expandedFilters,
    onToggleFilterExpanded,
    onToggleGenericThreat,
    onAssetHover,
    onAssetHoverEnd,
    onAddThreat,
    onEditThreat,
    onDuplicateThreat,
    onDeleteThreat,
}: ColumnConfig): GridColDef<ThreatsGridRow>[] => [
    {
        field: REFERENCE_FIELD,
        headerName: t("reference"),
        width: REFERENCE_COLUMN_WIDTH,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field={REFERENCE_FIELD}
                label={t("reference")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType === "genericThreat") {
                return (
                    <Typography
                        component="span"
                        sx={{ ...cellText, fontWeight: "bold" }}
                        data-testid="threats-page_generic-threats-list-entry_reference"
                    >
                        {formatReference("genericThreat", row.genericThreat.number)}
                    </Typography>
                );
            }
            if (row.rowType === "threat") {
                return (
                    <Typography component="span" sx={cellText} data-testid="threats-page_threats-list-entry_reference">
                        {formatThreatReference(row.threat)}
                    </Typography>
                );
            }
            return null;
        },
    },
    {
        field: "name",
        headerName: t("name"),
        flex: 1.4,
        minWidth: 220,
        align: "left",
        headerAlign: "center",
        // The "no threats" placeholder row spans the rest of the row; DataGrid ends a span at the last column.
        colSpan: (_value, row, _column, apiRef) =>
            row.rowType === "noThreats" ? apiRef.current.getVisibleColumns().length : undefined,
        renderHeader: () => (
            <ColumnFilterHeader
                field="name"
                label={t("name")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType === "genericThreat") {
                return (
                    <Box sx={{ display: "flex", alignItems: "center", height: "100%", width: "100%", minWidth: 0 }}>
                        <IconButton
                            title={row.isExpanded ? t("collapse") : t("expand")}
                            onClick={(event) => {
                                event.stopPropagation();
                                onToggleGenericThreat(row.genericThreat.id);
                            }}
                        >
                            {row.isExpanded ? (
                                <ExpandMore sx={{ fontSize: 18 }} />
                            ) : (
                                <ChevronRight sx={{ fontSize: 18 }} />
                            )}
                        </IconButton>
                        <OverflowText
                            text={row.genericThreat.name}
                            testId="threats-page_generic-threats-list-entry_name"
                            bold
                            containerSx={{ flex: 1 }}
                        />
                    </Box>
                );
            }
            if (row.rowType === "threat") {
                return (
                    <OverflowText
                        text={row.threat.name}
                        testId="threats-page_threats-list-entry_name"
                        containerSx={{ pl: 5 }}
                    />
                );
            }
            return (
                <Box sx={{ display: "flex", alignItems: "center", height: "100%", paddingLeft: 5 }}>
                    <Typography sx={{ ...cellText, fontStyle: "italic" }}>{t("noThreats")}</Typography>
                </Box>
            );
        },
    },
    {
        field: "description",
        headerName: t("description"),
        flex: 1,
        minWidth: 200,
        align: "left",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="description"
                label={t("description")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        // Only threats show and filter on their own description; generic threat rows stay empty.
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) =>
            params.row.rowType === "threat" ? (
                <OverflowText
                    text={params.row.threat.description}
                    testId="threats-page_threats-list-entry_description"
                />
            ) : null,
    },
    {
        field: "assets",
        headerName: t("assets"),
        width: 120,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="assets"
                label={t("assets")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType !== "threat") {
                return null;
            }
            return (
                <span
                    tabIndex={0}
                    onMouseEnter={(event) => onAssetHover(event, row.threat.assets)}
                    onMouseLeave={onAssetHoverEnd}
                    onFocus={(event) => onAssetHover(event, row.threat.assets)}
                    onBlur={onAssetHoverEnd}
                    style={{ display: "block", width: "100%", height: "100%" }}
                >
                    {row.threat.assets.length}
                </span>
            );
        },
    },
    {
        field: "protectionGoals",
        headerName: t("protectionGoals"),
        width: 150,
        sortable: false,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="protectionGoals"
                label={t("protectionGoalsAbbreviation")}
                // German needs no abbreviation; a tooltip repeating the label would add nothing.
                {...(t("protectionGoalsAbbreviation") !== t("protectionGoals") && { fullLabel: t("protectionGoals") })}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            >
                <SelectionFilter<ProtectionGoal>
                    field="protectionGoals"
                    label={t("protectionGoals")}
                    options={PROTECTION_GOALS}
                    columnFilters={columnFilters}
                    onFilterChange={onFilterChange}
                    optionLabel={(goal) => t(goal)}
                    // The column is narrow: the selection shows as abbreviations, the menu names the goals in full.
                    selectedLabel={(goal) => t(`${goal}Abbreviation`)}
                    allLabel={t("filterAll")}
                />
            </ColumnFilterHeader>
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType !== "threat") {
                return null;
            }
            const activeGoalNames = PROTECTION_GOALS.filter((goal) => row.threat[goal]).map((goal) => t(goal));
            return (
                <Box
                    role="img"
                    aria-label={activeGoalNames.length > 0 ? activeGoalNames.join(", ") : t("noProtectionGoals")}
                    sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 1, height: "100%" }}
                >
                    {PROTECTION_GOALS.map((goal) => (
                        <Typography
                            key={goal}
                            aria-hidden
                            sx={{
                                ...cellText,
                                fontWeight: row.threat[goal] ? "bold" : "normal",
                                color: row.threat[goal] ? "text.primary" : "text.disabled",
                            }}
                        >
                            {t(`${goal}Abbreviation`)}
                        </Typography>
                    ))}
                </Box>
            );
        },
    },
    {
        field: "componentName",
        headerName: t("componentName"),
        flex: 1,
        minWidth: 160,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="componentName"
                label={t("componentName")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType === "genericThreat") {
                return (
                    <OverflowText
                        text={formatComponentName(row.genericThreat, t)}
                        testId="threats-page_generic-threats-list-entry_component"
                        align="center"
                    />
                );
            }
            if (row.rowType === "threat") {
                return (
                    <OverflowText
                        text={formatComponentName(row.threat, t)}
                        testId="threats-page_threats-list-entry_component"
                        align="center"
                    />
                );
            }
            return null;
        },
    },
    {
        field: "pointOfAttack",
        headerName: t("pointOfAttack"),
        flex: 1,
        minWidth: 160,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="pointOfAttack"
                label={t("pointOfAttack")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            >
                <SelectionFilter
                    field="pointOfAttack"
                    label={t("pointOfAttack")}
                    options={POINT_OF_ATTACK_OPTIONS}
                    columnFilters={columnFilters}
                    onFilterChange={onFilterChange}
                    optionLabel={(pointOfAttack) => t(`pointsOfAttackList.${pointOfAttack}`)}
                    allLabel={t("filterAll")}
                />
            </ColumnFilterHeader>
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType === "genericThreat") {
                return (
                    <OverflowText text={t(`pointsOfAttackList.${row.genericThreat.pointOfAttack}`)} align="center" />
                );
            }
            if (row.rowType === "threat") {
                return <OverflowText text={t(`pointsOfAttackList.${row.threat.pointOfAttack}`)} align="center" />;
            }
            return null;
        },
    },
    {
        field: "attacker",
        headerName: t("attacker"),
        // Attacker labels are short; the space goes to the threat count in the actions column.
        flex: 0.9,
        minWidth: 134,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="attacker"
                label={t("attacker")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            >
                <SelectionFilter
                    field="attacker"
                    label={t("attacker")}
                    options={ATTACKER_OPTIONS}
                    columnFilters={columnFilters}
                    onFilterChange={onFilterChange}
                    optionLabel={(attacker) => t(`attackerList.${attacker}`)}
                    allLabel={t("filterAll")}
                />
            </ColumnFilterHeader>
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType === "genericThreat") {
                return <OverflowText text={t(`attackerList.${row.genericThreat.attacker}`)} align="center" />;
            }
            if (row.rowType === "threat") {
                return <OverflowText text={t(`attackerList.${row.threat.attacker}`)} align="center" />;
            }
            return null;
        },
    },
    {
        field: "probability",
        headerName: t("probability"),
        width: METRIC_COLUMN_WIDTH,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="probability"
                label={t("probabilityAbbreviation")}
                fullLabel={t("probability")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            return row.rowType === "threat" ? row.threat.probability : null;
        },
    },
    {
        field: "damage",
        headerName: t("damage"),
        width: METRIC_COLUMN_WIDTH,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="damage"
                label={t("damageAbbreviation")}
                fullLabel={t("damage")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            return row.rowType === "threat" ? row.threat.damage : null;
        },
    },
    {
        field: "risk",
        headerName: t("risk"),
        width: METRIC_COLUMN_WIDTH,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="risk"
                label={t("riskAbbreviation")}
                fullLabel={t("risk")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            />
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            return row.rowType === "threat" ? row.threat.risk : null;
        },
    },
    {
        field: "status",
        headerName: t("status"),
        // Fits every status label with its icon, in German and English.
        width: 145,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="status"
                label={t("status")}
                columnFilters={columnFilters}
                onFilterChange={onFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={onToggleFilterExpanded}
            >
                <Select
                    size="small"
                    value={columnFilters["status"] || ""}
                    onChange={(event) => onFilterChange("status", event.target.value)}
                    onClick={(event) => event.stopPropagation()}
                    displayEmpty
                    sx={{ width: "100%" }}
                >
                    <MenuItem value="">{t("filterAll")}</MenuItem>
                    {Object.values(THREAT_STATUSES).map((status) => (
                        <MenuItem key={status} value={status}>
                            {t(`statusList.${status}`)}
                        </MenuItem>
                    ))}
                </Select>
            </ColumnFilterHeader>
        ),
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType !== "threat") {
                return null;
            }
            // Fallback guards against status values the frontend doesn't know
            // (e.g. version skew) — without it the whole grid unmounts.
            const presentation =
                threatStatusPresentation[row.threat.status] ?? threatStatusPresentation[THREAT_STATUSES.NEW];
            return (
                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 0.5,
                        height: "100%",
                        color: presentation.color,
                    }}
                >
                    {presentation.icon}
                    <Typography sx={cellText}>{t(`statusList.${row.threat.status}`)}</Typography>
                </Box>
            );
        },
    },
    {
        field: "actions",
        headerName: "",
        // Grows with spare space up to the width that fits the threat count beside the add button for
        // single-digit filtered counts ("6 von 6 Bedrohungen"); narrower, longer counts end in an ellipsis.
        flex: 1,
        minWidth: 186,
        maxWidth: 222,
        sortable: false,
        filterable: false,
        align: "right",
        headerAlign: "center",
        renderCell: (params: GridRenderCellParams<ThreatsGridRow>) => {
            const row = params.row;
            if (row.rowType === "genericThreat") {
                return (
                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-end",
                            gap: 1,
                            height: "100%",
                            paddingRight: 1,
                        }}
                    >
                        {/* One line, cut at the end: overflowing a right-aligned box would clip the leading count. */}
                        <OverflowText
                            text={
                                row.threatCount < row.totalThreatCount
                                    ? t("threatsCountFiltered", {
                                          visible: row.threatCount,
                                          count: row.totalThreatCount,
                                      })
                                    : t("threatsCount", { count: row.totalThreatCount })
                            }
                            align="right"
                            maxLines={1}
                        />
                        {checkUserRole(userRole, USER_ROLES.EDITOR) && (
                            <IconButton
                                title={t("addThreat")}
                                onClick={(event) => onAddThreat(event, row.genericThreat)}
                            >
                                <Add sx={{ fontSize: 18 }} />
                            </IconButton>
                        )}
                    </Box>
                );
            }
            if (row.rowType !== "threat") {
                return null;
            }
            return (
                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        height: "100%",
                        paddingRight: 1,
                    }}
                >
                    {checkUserRole(userRole, USER_ROLES.EDITOR) && (
                        <>
                            <IconButton title={t("editThreat")} onClick={(event) => onEditThreat(event, row.threat)}>
                                <Edit sx={{ fontSize: 18 }} />
                            </IconButton>
                            <IconButton
                                title={t("duplicateThreat")}
                                onClick={(event) => onDuplicateThreat(event, row.threat)}
                            >
                                <ContentCopy sx={{ fontSize: 18 }} />
                            </IconButton>
                            <IconButton
                                title={t("deleteThreat")}
                                hoverColor="error"
                                onClick={(event) => onDeleteThreat(event, row.threat)}
                            >
                                <Delete sx={{ fontSize: 18 }} />
                            </IconButton>
                        </>
                    )}
                </Box>
            );
        },
    },
];
