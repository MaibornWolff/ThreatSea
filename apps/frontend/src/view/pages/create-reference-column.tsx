import type { GridColDef, GridRenderCellParams } from "@mui/x-data-grid";
import type { TFunction } from "i18next";
import { formatReference, matchesReferenceSearch, type ReferenceType } from "#utils/reference.ts";
import { ColumnFilterHeader } from "#view/components/column-filter-header.component.tsx";

/** Fits a reference such as `A-123`, the column's filter toggle and DataGrid's sort icon. */
export const REFERENCE_COLUMN_WIDTH = 110;

export const REFERENCE_FIELD = "reference";

interface ReferenceColumnConfig {
    type: ReferenceType;
    t: TFunction;
    columnFilters: Record<string, string>;
    onFilterChange: (field: string, value: string) => void;
    expandedFilters: Record<string, boolean>;
    onToggleExpanded: (field: string) => void;
    testId: string;
}

/**
 * The reference column of the assets and measures tables. It shows the formatted reference and sorts by its number.
 * Pair it with {@link referenceFilterMatcher}, so its filter finds a whole reference rather than every number containing the digits.
 */
export const createReferenceColumn = <Row extends { number: number }>({
    type,
    t,
    columnFilters,
    onFilterChange,
    expandedFilters,
    onToggleExpanded,
    testId,
}: ReferenceColumnConfig): GridColDef<Row> => ({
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
            onToggleExpanded={onToggleExpanded}
        />
    ),
    valueGetter: (_value, row) => row.number,
    renderCell: ({ row }: GridRenderCellParams<Row>) => (
        <span data-testid={testId}>{formatReference(type, row.number)}</span>
    ),
});

/** The `applyColumnFilters` matcher for a reference column: the bare number or the whole reference, ignoring case. */
export const referenceFilterMatcher =
    <Row extends { number: number }>(type: ReferenceType) =>
    (row: Row, filterValue: string): boolean =>
        matchesReferenceSearch(type, row.number, filterValue);
