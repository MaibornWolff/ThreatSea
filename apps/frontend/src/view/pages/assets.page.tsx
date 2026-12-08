/**
 * @module asset.page - Defines the asset
 *     page in the projects.
 */

import FilterAltOff from "@mui/icons-material/FilterAltOff";
import Visibility from "@mui/icons-material/Visibility";
import { Box, Button, Checkbox, FormControlLabel, LinearProgress, Menu, MenuItem, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { DataGrid, GridRow, type GridColumnVisibilityModel, type GridRowProps } from "@mui/x-data-grid";
import { memo, useCallback, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Route, Routes, useNavigate } from "react-router";
import type { ExtendedProject } from "#api/types/project.types.ts";
import type { Asset } from "#api/types/asset.types.ts";
import { useAppDispatch, useAppSelector } from "#application/hooks/use-app-redux.hook.ts";
import { checkUserRole, USER_ROLES } from "#api/types/user-roles.types.ts";
import { NavigationActions } from "#application/actions/navigation.actions.ts";
import { useAssetsList } from "#application/hooks/use-assets-list.hook.ts";
import { useColumnFilters } from "#application/hooks/use-column-filters.hook.ts";
import { getToggleableColumns, useColumnVisibility } from "#application/hooks/use-column-visibility.hook.ts";
import { applyColumnWidths, useColumnWidths } from "#application/hooks/use-column-widths.hook.ts";
import { usePageSizeOptions } from "#application/hooks/use-page-size-options.hook.ts";
import { useConfirm } from "#application/hooks/use-confirm.hook.ts";
import { NoRowsOverlay } from "#view/components/no-rows-overlay.component.tsx";
import { Page } from "#view/components/page.component.tsx";
import { CreatePage } from "#view/components/create-page.component.tsx";
import { usePageTitle } from "#application/hooks/use-page-title.hook.ts";
import { HeaderUtilityControls } from "#view/components/header-utility-controls.component.tsx";
import { withProject } from "#view/components/with-project.hoc.tsx";
import { applyColumnFilters } from "#utils/column-filters.ts";
import { referenceFilterMatcher } from "./create-reference-column";
import { getWrappingRowHeight, wrappingGridRowStyles } from "#utils/wrapping-grid-rows.ts";
import AssetDialogPage from "./asset-dialog.page";
import { createAssetsColumns, formatCreationDate } from "./create-assets-columns";
import { TableAddButton } from "#view/components/table-add-button.component.tsx";

// The e2e page objects locate rows and the action buttons inside them via a row-level
// test id, so it must live on the grid row element itself (same pattern as the threats page).
const AssetsGridRowSlot = (props: GridRowProps) => <GridRow {...props} data-testid="assets-page_assets-list-entry" />;

interface AssetsPageBodyProps {
    project: ExtendedProject;
}

const DEFAULT_COLUMN_VISIBILITY: GridColumnVisibilityModel = {
    reference: true,
    name: true,
    // Descriptions are long free text; the column is opt-in via Customize view.
    description: false,
    confidentiality: true,
    integrity: true,
    availability: true,
    // Rarely read; it stays available via Customize view for sorting long lists by creation.
    createdAt: false,
    actions: true,
};

const AssetsPageBody = ({ project }: AssetsPageBodyProps) => {
    const projectId = project.id;
    const dispatch = useAppDispatch();
    const { t } = useTranslation("assetsPage");
    usePageTitle(t("assets"));
    const theme = useTheme();

    const { deleteAsset, isPending, assets } = useAssetsList({ projectId });

    const userRole = useAppSelector((state) => state.projects.current?.role);
    const { openConfirm } = useConfirm<Asset>();
    const navigate = useNavigate();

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
        `assets-column-visibility-${projectId}`,
        DEFAULT_COLUMN_VISIBILITY
    );
    const { columnWidths, handleColumnWidthChange } = useColumnWidths(`assets-column-widths-${projectId}`);
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);

    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => setAnchorEl(event.currentTarget);
    const handleClose = () => setAnchorEl(null);

    const columnLabels: Record<string, string> = {
        reference: t("reference"),
        name: t("name"),
        description: t("description"),
        confidentiality: t("confidentiality"),
        integrity: t("integrity"),
        availability: t("availability"),
        createdAt: t("creationDate"),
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
    const filteredAssets = useMemo(
        () =>
            applyColumnFilters(
                assets,
                columnFilters,
                { createdAt: (asset) => formatCreationDate(asset.createdAt) },
                { reference: referenceFilterMatcher("asset") }
            ),
        [assets, columnFilters]
    );

    const onClickAddAssets = () => {
        navigate(`/projects/${projectId}/assets/edit`, { state: { project } });
    };

    const onClickEditAsset = (asset: Asset) => {
        navigate(`/projects/${projectId}/assets/edit`, {
            state: { project, asset },
        });
    };

    const handleDeleteAsset = useCallback(
        (asset: Asset) => {
            openConfirm({
                state: asset,
                message: t("assetDeleteMessage", { name: asset.name }),
                cancelText: t("cancelBtn"),
                acceptText: t("deleteBtn"),
                onAccept: (asset) => {
                    deleteAsset(asset);
                },
            });
        },
        [openConfirm, t, deleteAsset]
    );

    const NoRowsOverlayWithMessage = useCallback(() => <NoRowsOverlay message={t("noAssetsFound")} />, [t]);

    const columns = useMemo(
        () =>
            applyColumnWidths(
                createAssetsColumns({
                    t,
                    userRole,
                    columnFilters,
                    handleFilterChange,
                    expandedFilters,
                    toggleFilterExpanded,
                    handleDeleteAsset,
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
            handleDeleteAsset,
            columnWidths,
        ]
    );

    const handleAssetsCount = (): string => {
        if (filteredAssets.length !== 1) {
            return t("assetsFound");
        }
        return t("assetFound");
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
                                    label={t("addAsset")}
                                    onClick={onClickAddAssets}
                                    data-testid="assets-page_add-asset-button"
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
                        </Box>
                        <Box sx={{ display: "flex", alignItems: "center" }}>
                            {hasActiveFilter && (
                                <Button
                                    onClick={clearColumnFilters}
                                    startIcon={<FilterAltOff sx={{ fontSize: 18 }} />}
                                    data-testid="assets-page_clear-filters-button"
                                    sx={{ mr: 2, textTransform: "none", color: theme.vars.palette.text.primary }}
                                >
                                    {t("clearFilters")}
                                </Button>
                            )}
                            {assets.length > 0 && (
                                <>
                                    <Typography sx={{ mr: 0.5, fontWeight: "bold", color: "primary.text" }}>
                                        {filteredAssets.length}
                                    </Typography>
                                    <Typography>{handleAssetsCount()}</Typography>
                                </>
                            )}
                        </Box>
                    </Box>

                    <DataGrid
                        rows={filteredAssets}
                        columns={columns}
                        loading={isPending}
                        disableRowSelectionOnClick
                        disableColumnFilter
                        disableColumnMenu
                        disableColumnSelector
                        onCellClick={(params) => {
                            if (params.field !== "actions") {
                                onClickEditAsset(params.row);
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
                                onClickEditAsset(params.row);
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
                        slots={{ noRowsOverlay: NoRowsOverlayWithMessage, row: AssetsGridRowSlot }}
                    />
                </Box>
                <Routes>
                    <Route path="edit" element={<AssetDialogPage />} />
                </Routes>
            </Page>
        </Box>
    );
};

export const AssetsPage = memo(CreatePage(HeaderUtilityControls, withProject(AssetsPageBody), true));
AssetsPage.displayName = "AssetsPage";
