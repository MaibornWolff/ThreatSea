import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import Delete from "@mui/icons-material/Delete";
import Replay from "@mui/icons-material/Replay";
import { Box } from "@mui/material";
import { type GridColDef, type GridRenderCellParams } from "@mui/x-data-grid";
import type { TFunction } from "i18next";
import type { Measure } from "#api/types/measure.types.ts";
import { checkUserRole, USER_ROLES } from "#api/types/user-roles.types.ts";
import type { MeasureWithSet } from "#application/selectors/measures.selectors.ts";
import { IconButton } from "#view/components/icon-button.component.tsx";
import { ColumnFilterHeader } from "#view/components/column-filter-header.component.tsx";
import { OverflowText } from "#view/components/overflow-text.component.tsx";

interface ColumnConfig {
    t: TFunction;
    userRole: USER_ROLES | undefined;
    columnFilters: Record<string, string>;
    handleFilterChange: (field: string, value: string) => void;
    expandedFilters: Record<string, boolean>;
    toggleFilterExpanded: (field: string) => void;
    handleDuplicateMeasure: (measure: Measure) => void;
    handleDeleteOrResetMeasure: (measure: Measure) => void;
}

export const createMeasuresColumns = ({
    t,
    userRole,
    columnFilters,
    handleFilterChange,
    expandedFilters,
    toggleFilterExpanded,
    handleDuplicateMeasure,
    handleDeleteOrResetMeasure,
}: ColumnConfig): GridColDef[] => [
    {
        field: "name",
        headerName: t("name"),
        flex: 1,
        minWidth: 200,
        align: "left",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="name"
                label={t("name")}
                columnFilters={columnFilters}
                onFilterChange={handleFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={toggleFilterExpanded}
            />
        ),
        renderCell: ({ row }: GridRenderCellParams<Measure>) => (
            <OverflowText text={row.name} testId="measures-page_measures-list-entry_name" />
        ),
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
                onFilterChange={handleFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={toggleFilterExpanded}
            />
        ),
        renderCell: ({ row }: GridRenderCellParams<Measure>) => (
            <OverflowText text={row.description} testId="measures-page_measures-list-entry_description" />
        ),
    },
    {
        field: "measureSet",
        headerName: t("measureSet"),
        flex: 1,
        minWidth: 200,
        align: "center",
        headerAlign: "center",
        renderHeader: () => (
            <ColumnFilterHeader
                field="measureSet"
                label={t("measureSet")}
                columnFilters={columnFilters}
                onFilterChange={handleFilterChange}
                expandedFilters={expandedFilters}
                onToggleExpanded={toggleFilterExpanded}
            />
        ),
        // The cell value is the position of the set so the column sorts in set order rather
        // than alphabetically. The cell itself renders the set name.
        valueGetter: (_value: unknown, row: MeasureWithSet) => row.measureSetPosition,
        renderCell: ({ row }: GridRenderCellParams<MeasureWithSet>) => (
            <span data-testid="measures-page_measures-list-entry_measure-set">{row.measureSetName}</span>
        ),
    },
    ...(checkUserRole(userRole, USER_ROLES.EDITOR)
        ? ([
              {
                  field: "actions" as const,
                  headerName: "",
                  width: 120,
                  sortable: false,
                  filterable: false,
                  align: "right" as const,
                  headerAlign: "center" as const,
                  renderCell: (params: GridRenderCellParams<Measure>) => {
                      const measure = params.row;
                      const isCatalogMeasure = measure.catalogMeasureId != null;

                      return (
                          <Box
                              sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "flex-end",
                                  height: "100%",
                                  paddingRight: 2,
                                  paddingLeft: 2,
                              }}
                          >
                              <IconButton
                                  title={t("copy")}
                                  data-testid="measures-page_measures-list-entry_copy-button"
                                  onClick={(e) => {
                                      e.stopPropagation();
                                      handleDuplicateMeasure(measure);
                                  }}
                              >
                                  <ContentCopyOutlined sx={{ fontSize: 18 }} />
                              </IconButton>
                              {isCatalogMeasure ? (
                                  <IconButton
                                      title={t("reset")}
                                      data-testid="measures-page_measures-list-entry_reset-button"
                                      onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteOrResetMeasure(measure);
                                      }}
                                  >
                                      <Replay sx={{ fontSize: 18 }} />
                                  </IconButton>
                              ) : (
                                  <IconButton
                                      title={t("delete")}
                                      hoverColor="error"
                                      data-testid="measures-page_measures-list-entry_delete-button"
                                      onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteOrResetMeasure(measure);
                                      }}
                                  >
                                      <Delete sx={{ fontSize: 18 }} />
                                  </IconButton>
                              )}
                          </Box>
                      );
                  },
              },
          ] as GridColDef[])
        : []),
];
