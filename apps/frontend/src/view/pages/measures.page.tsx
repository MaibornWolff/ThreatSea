import FilterAltOff from "@mui/icons-material/FilterAltOff";
import FormatListNumbered from "@mui/icons-material/FormatListNumbered";
import Visibility from "@mui/icons-material/Visibility";
import { Box, Button, Checkbox, FormControlLabel, LinearProgress, Menu, MenuItem, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { DataGrid, GridRow, type GridColumnVisibilityModel, type GridRowProps } from "@mui/x-data-grid";
import { memo, useCallback, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Route, Routes, useNavigate, useParams } from "react-router";
import type { ExtendedProject } from "#api/types/project.types.ts";
import type { Measure } from "#api/types/measure.types.ts";
import { useAppDispatch, useAppSelector } from "#application/hooks/use-app-redux.hook.ts";
import { checkUserRole, USER_ROLES } from "#api/types/user-roles.types.ts";
import { NavigationActions } from "#application/actions/navigation.actions.ts";
import { useConfirm } from "#application/hooks/use-confirm.hook.ts";
import { useColumnFilters } from "#application/hooks/use-column-filters.hook.ts";
import { getToggleableColumns, useColumnVisibility } from "#application/hooks/use-column-visibility.hook.ts";
import { applyColumnWidths, useColumnWidths } from "#application/hooks/use-column-widths.hook.ts";
import { usePageSizeOptions } from "#application/hooks/use-page-size-options.hook.ts";
import { useMeasuresList } from "#application/hooks/use-measures-list.hook.ts";
import { NoRowsOverlay } from "#view/components/no-rows-overlay.component.tsx";
import { Page } from "#view/components/page.component.tsx";
import { CreatePage } from "#view/components/create-page.component.tsx";
import { usePageTitle } from "#application/hooks/use-page-title.hook.ts";
import { HeaderUtilityControls } from "#view/components/header-utility-controls.component.tsx";
import { withProject } from "#view/components/with-project.hoc.tsx";
import { applyColumnFilters } from "#utils/column-filters.ts";
import { getWrappingRowHeight, wrappingGridRowStyles } from "#utils/wrapping-grid-rows.ts";
import MeasureDetailsDialogPage from "./measure-details-dialog.page";
import MeasureSetsDialogPage from "./measure-sets-dialog.page";
import { MeasureImpactByThreatDialogPage } from "./measure-impact-by-threat-dialog.page";
import ThreatDialogPage from "./threat-dialog.page";
import { createMeasuresColumns } from "./create-measures-columns";
import { TableAddButton } from "#view/components/table-add-button.component.tsx";

// The e2e page objects locate rows and the action buttons inside them via a row-level
// test id, so it must live on the grid row element itself (same pattern as the threats page).
const MeasuresGridRowSlot = (props: GridRowProps) => (
    <GridRow {...props} data-testid="measures-page_measures-list-entry" />
);

const DEFAULT_COLUMN_VISIBILITY: GridColumnVisibilityModel = {
    name: true,
    // Descriptions are long free text; the column is opt-in via Customize view.
    description: false,
    measureSet: true,
    actions: true,
};

interface MeasuresPageBodyProps {
    project: ExtendedProject;
}

type MeasureDialogState = Omit<Partial<Measure>, "id"> & {
    id?: number | undefined;
    active?: boolean;
};

const MeasuresPageBody = ({ project }: MeasuresPageBodyProps) => {
    const { t } = useTranslation("measuresPage");
    usePageTitle(t("measures"));
    const theme = useTheme();
    const { openConfirm } = useConfirm<Measure>();
    const dispatch = useAppDispatch();
    const navigate = useNavigate();
    const { projectId: projectIdParam = "0" } = useParams<{ projectId: string }>();
    const projectId = Number.parseInt(projectIdParam, 10);
    const { deleteMeasure, isPending, measures } = useMeasuresList({ projectId });

    const userRole = useAppSelector((state) => state.projects.current?.role);

    useLayoutEffect(() => {
        dispatch(
            NavigationActions.setPageHeader({
                showProjectCatalogueInnerNavigation: true,
                showUniversalHeaderNavigation: true,
                showProjectInfo: true,
                getCatalogInfo: false,
            })
        );
    }, [dispatch]);

    const { columnVisibility, toggleColumnVisibility } = useColumnVisibility(
        `measures-column-visibility-${projectId}`,
        DEFAULT_COLUMN_VISIBILITY
    );
    const { columnWidths, handleColumnWidthChange } = useColumnWidths(`measures-column-widths-${projectId}`);
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);

    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => setAnchorEl(event.currentTarget);
    const handleClose = () => setAnchorEl(null);

    const columnLabels: Record<string, string> = {
        name: t("name"),
        description: t("description"),
        measureSet: t("measureSet"),
        actions: t("actions"),
    };

    const {
        columnFilters,
        expandedFilters,
        hasActiveFilter,
        handleFilterChange,
        toggleFilterExpanded,
        clearColumnFilters,
    } = useColumnFilters();
    const pageSizeOptions = usePageSizeOptions();

    // Filtered in JS: the community DataGrid applies at most one controlled
    // filter-model item, which silently breaks combined column filters.
    const filteredMeasures = useMemo(
        () =>
            applyColumnFilters(measures, columnFilters, {
                measureSet: (measure) => measure.measureSetName,
            }),
        [measures, columnFilters]
    );

    const onClickAddMeasure = () => {
        const measureState: MeasureDialogState = {
            active: false,
            projectId: project.id,
        };
        navigate(`/projects/${projectIdParam}/measures/edit`, {
            state: { measure: measureState, project },
        });
    };

    const onClickEditMeasure = (measure: Measure) => {
        const measureState: MeasureDialogState = { ...measure };
        navigate(`/projects/${projectIdParam}/measures/edit`, {
            state: { project, measure: measureState },
        });
    };

    const handleDuplicateMeasure = useCallback(
        (measure: Measure) => {
            const measureState: MeasureDialogState = {
                ...measure,
                active: false,
                catalogMeasureId: null,
                id: undefined,
                name: t("duplicateName", { name: measure.name }),
            };
            navigate(`/projects/${projectIdParam}/measures/edit`, {
                state: { measure: measureState, project },
            });
        },
        [navigate, projectIdParam, project, t]
    );

    const handleDeleteOrResetMeasure = useCallback(
        (measure: Measure) => {
            const isReset = measure.catalogMeasureId != null;
            openConfirm({
                state: measure,
                message: isReset
                    ? t("resetMeasureText", { measureName: measure.name })
                    : t("deleteMeasureText", { measureName: measure.name }),
                acceptText: isReset ? t("resetText") : t("deleteText"),
                cancelText: t("cancelText"),
                onAccept: (measure) => {
                    deleteMeasure(measure);
                },
            });
        },
        [openConfirm, t, deleteMeasure]
    );

    const NoRowsOverlayWithMessage = useCallback(() => <NoRowsOverlay message={t("noMeasuresFound")} />, [t]);

    const columns = useMemo(
        () =>
            applyColumnWidths(
                createMeasuresColumns({
                    t,
                    userRole,
                    columnFilters,
                    handleFilterChange,
                    expandedFilters,
                    toggleFilterExpanded,
                    handleDuplicateMeasure,
                    handleDeleteOrResetMeasure,
                }),
                columnWidths
            ),
        [
            t,
            userRole,
            columnFilters,
            handleFilterChange,
            expandedFilters,
            toggleFilterExpanded,
            handleDuplicateMeasure,
            handleDeleteOrResetMeasure,
            columnWidths,
        ]
    );

    const handleMeasureCount = (): string => {
        if (filteredMeasures.length !== 1) {
            return t("measuresFound");
        }
        return t("measureFound");
    };

    return (
        <Box sx={{ overflow: "hidden", height: "100%", boxSizing: "border-box" }}>
            <LinearProgress
                sx={{
                    visibility: isPending ? "visible" : "hidden",
                    boxSizing: "border-box",
                }}
            />
            <Page
                sx={{
                    display: "flex",
                    flexDirection: "column",
                    boxSizing: "border-box",
                    height: "100%",
                    paddingTop: 5,
                    paddingBottom: 4,
                }}
            >
                <Box
                    sx={{
                        display: "flex",
                        flexDirection: "column",
                        backgroundColor: "background.paperIntransparent",
                        boxShadow: 1,
                        padding: 4,
                        boxSizing: "border-box",
                        borderRadius: 5,
                        height: "100%",
                    }}
                >
                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            paddingTop: 1,
                            paddingBottom: 2,
                        }}
                    >
                        <Box sx={{ display: "flex", alignItems: "center" }}>
                            {checkUserRole(userRole, USER_ROLES.EDITOR) && (
                                <TableAddButton
                                    label={t("addMeasure")}
                                    onClick={onClickAddMeasure}
                                    data-testid="measures-page_add-measure-button"
                                />
                            )}
                            <Button
                                variant="outlined"
                                startIcon={<Visibility />}
                                onClick={handleClick}
                                sx={{ textTransform: "none" }}
                            >
                                {t("customizeView")}
                            </Button>
                            <Menu
                                anchorEl={anchorEl}
                                open={open}
                                onClose={handleClose}
                                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                                transformOrigin={{ vertical: "top", horizontal: "left" }}
                                slotProps={{
                                    list: {
                                        sx: { bgcolor: "background.mainIntransparent" },
                                    },
                                    paper: {
                                        sx: { borderRadius: 5 },
                                    },
                                }}
                            >
                                {getToggleableColumns(columnLabels, columns).map(([field, label]) => (
                                    <MenuItem
                                        key={field}
                                        onClick={() => toggleColumnVisibility(field)}
                                        sx={{ py: 0.5 }}
                                    >
                                        <FormControlLabel
                                            control={
                                                <Checkbox checked={columnVisibility[field] !== false} size="small" />
                                            }
                                            label={label}
                                            sx={{ m: 0, width: "100%", pointerEvents: "none" }}
                                        />
                                    </MenuItem>
                                ))}
                            </Menu>
                            {checkUserRole(userRole, USER_ROLES.EDITOR) && (
                                <Button
                                    variant="outlined"
                                    startIcon={<FormatListNumbered />}
                                    onClick={() => navigate(`/projects/${projectIdParam}/measures/sets`)}
                                    data-testid="measures-page_manage-measure-sets-button"
                                    sx={{ textTransform: "none", ml: 1 }}
                                >
                                    {t("manageMeasureSets")}
                                </Button>
                            )}
                        </Box>
                        <Box sx={{ display: "flex", alignItems: "center" }}>
                            {hasActiveFilter && (
                                <Button
                                    onClick={clearColumnFilters}
                                    startIcon={<FilterAltOff sx={{ fontSize: 18 }} />}
                                    data-testid="measures-page_clear-filters-button"
                                    sx={{ mr: 2, textTransform: "none", color: theme.vars.palette.text.primary }}
                                >
                                    {t("clearFilters")}
                                </Button>
                            )}
                            {measures.length > 0 && (
                                <>
                                    <Typography sx={{ mr: 0.5, fontWeight: "bold", color: "primary.text" }}>
                                        {filteredMeasures.length}
                                    </Typography>
                                    <Typography>{handleMeasureCount()}</Typography>
                                </>
                            )}
                        </Box>
                    </Box>

                    <DataGrid
                        rows={filteredMeasures}
                        columns={columns}
                        loading={isPending}
                        disableRowSelectionOnClick
                        disableColumnFilter
                        disableColumnMenu
                        disableColumnSelector
                        onCellClick={(params) => {
                            if (params.field !== "actions") {
                                onClickEditMeasure(params.row);
                            }
                        }}
                        onCellKeyDown={(params, event) => {
                            // Keyboard equivalent of the cell click; skip events coming from
                            // interactive elements inside a cell (they handle Enter natively).
                            if (event.key !== "Enter" && event.key !== " ") {
                                return;
                            }
                            if ((event.target as HTMLElement).closest("button, a, input")) {
                                return;
                            }
                            if (params.field !== "actions") {
                                event.preventDefault();
                                onClickEditMeasure(params.row);
                            }
                        }}
                        columnHeaderHeight={90}
                        getRowHeight={getWrappingRowHeight}
                        columnVisibilityModel={columnVisibility}
                        onColumnWidthChange={handleColumnWidthChange}
                        // Two-state sort like the tables before the DataGrid: a header click toggles asc <-> desc
                        // instead of also cycling through DataGrid's default third, unsorted state.
                        sortingOrder={["asc", "desc"]}
                        sx={{
                            borderRadius: 5,
                            boxShadow: 1,
                            "& .MuiDataGrid-row": { cursor: "pointer" },
                            "& .MuiDataGrid-cell:focus": { outline: "none" },
                            "& .MuiDataGrid-columnHeader:focus": { outline: "none" },
                            "& .MuiDataGrid-columnHeader": { padding: "8px 16px" },
                            "& .MuiDataGrid-cell": { cursor: "pointer" },
                            ...wrappingGridRowStyles,
                        }}
                        initialState={{
                            pagination: { paginationModel: { pageSize: 25, page: 0 } },
                            sorting: { sortModel: [{ field: "name", sort: "asc" }] },
                        }}
                        pageSizeOptions={pageSizeOptions}
                        slots={{ noRowsOverlay: NoRowsOverlayWithMessage, row: MeasuresGridRowSlot }}
                    />
                </Box>
                <Routes>
                    <Route path="edit" element={<MeasureDetailsDialogPage />} />
                    <Route path="sets" element={<MeasureSetsDialogPage />} />
                    <Route path=":measureId/measureImpacts/edit" element={<MeasureImpactByThreatDialogPage />} />
                    <Route path="threats/edit" element={<ThreatDialogPage />} />
                </Routes>
            </Page>
        </Box>
    );
};

export const MeasuresPage = memo(CreatePage(HeaderUtilityControls, withProject(MeasuresPageBody), true));
MeasuresPage.displayName = "MeasuresPage";
