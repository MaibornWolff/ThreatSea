import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TFunction } from "i18next";
import type { GridColDef } from "@mui/x-data-grid";
import { USER_ROLES } from "#api/types/user-roles.types.ts";
import { createAsset } from "#test-utils/builders.ts";
import { applyColumnFilters } from "#utils/column-filters.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { createAssetsColumns, formatCreationDate } from "./create-assets-columns";

const identityT = ((key: string) => key) as unknown as TFunction;

interface BuildOptions {
    columnFilters?: Record<string, string>;
    expandedFilters?: Record<string, boolean>;
    userRole?: USER_ROLES;
}

const buildColumns = (opts: BuildOptions = {}) => {
    const handleFilterChange = vi.fn();
    const toggleFilterExpanded = vi.fn();
    const handleDeleteAsset = vi.fn();

    const columns = createAssetsColumns({
        t: identityT,
        userRole: opts.userRole ?? USER_ROLES.EDITOR,
        columnFilters: opts.columnFilters ?? {},
        handleFilterChange,
        expandedFilters: opts.expandedFilters ?? {},
        toggleFilterExpanded,
        handleDeleteAsset,
    });

    return {
        columns,
        handlers: { handleFilterChange, toggleFilterExpanded, handleDeleteAsset },
    };
};

const renderColumnHeader = (column: GridColDef | undefined) => {
    if (!column?.renderHeader) {
        throw new Error("Column has no renderHeader");
    }
    return render(<>{column.renderHeader({} as never)}</>);
};

describe("createAssetsColumns — column sizing (resize defaults)", () => {
    it("renders all expected columns in the documented order", () => {
        const { columns } = buildColumns();
        expect(columns.map((c) => c.field)).toEqual([
            "reference",
            "name",
            "description",
            "confidentiality",
            "integrity",
            "availability",
            "createdAt",
            "actions",
        ]);
    });

    it("all data columns flex equally with sensible minWidths", () => {
        const { columns } = buildColumns();
        const byField = Object.fromEntries(columns.map((c) => [c.field, c]));

        const expectedMinWidths: Record<string, number> = {
            name: 200,
            description: 200,
            confidentiality: 160,
            integrity: 160,
            availability: 160,
            createdAt: 180,
        };
        for (const [field, minWidth] of Object.entries(expectedMinWidths)) {
            expect(byField[field]!.flex, `${field} should flex`).toBe(1);
            expect(byField[field]!.minWidth).toBe(minWidth);
        }
    });

    it("does not disable resizing on data columns (DataGrid default is resizable)", () => {
        const { columns } = buildColumns();
        for (const c of columns) {
            expect(c.resizable, `${c.field} should not opt out of resizing`).not.toBe(false);
        }
    });

    it("Actions column has fixed width and is not sortable or filterable", () => {
        const { columns } = buildColumns();
        const actions = columns.find((c) => c.field === "actions")!;
        expect(actions.width).toBe(80);
        expect(actions.sortable).toBe(false);
        expect(actions.filterable).toBe(false);
    });

    it("omits the actions column for non-editors", () => {
        const { columns } = buildColumns({ userRole: USER_ROLES.VIEWER });
        expect(columns.find((c) => c.field === "actions")).toBeUndefined();
    });
});

describe("createAssetsColumns — filter header behavior", () => {
    it("renders the column label and the expand chevron", () => {
        const { columns } = buildColumns();
        renderColumnHeader(columns.find((c) => c.field === "name"));

        expect(screen.getByText("name")).toBeInTheDocument();
        expect(screen.getByRole("button")).toBeInTheDocument();
    });

    it("shows the filter input by default (user feedback: collapsed filters were hard to discover)", () => {
        const { columns } = buildColumns({ expandedFilters: {} });
        renderColumnHeader(columns.find((c) => c.field === "name"));

        expect(screen.getByPlaceholderText("filterPlaceholder")).toBeVisible();
    });

    it("hides the filter input when expandedFilters[field] is explicitly false", () => {
        const { columns } = buildColumns({ expandedFilters: { name: false } });
        renderColumnHeader(columns.find((c) => c.field === "name"));

        expect(screen.getByPlaceholderText("filterPlaceholder")).not.toBeVisible();
    });

    it("shows the filter input when expandedFilters[field] is true", () => {
        const { columns } = buildColumns({ expandedFilters: { confidentiality: true } });
        renderColumnHeader(columns.find((c) => c.field === "confidentiality"));

        expect(screen.getByPlaceholderText("filterPlaceholder")).toBeVisible();
    });

    it("clicking the chevron toggles filter expansion with the column field", async () => {
        const { columns, handlers } = buildColumns();
        renderColumnHeader(columns.find((c) => c.field === "integrity"));

        await userEvent.click(screen.getByRole("button"));

        expect(handlers.toggleFilterExpanded).toHaveBeenCalledTimes(1);
        expect(handlers.toggleFilterExpanded).toHaveBeenCalledWith("integrity");
    });

    it("typing in the filter input calls handleFilterChange per keystroke with the field", async () => {
        const { columns, handlers } = buildColumns({ expandedFilters: { availability: true } });
        renderColumnHeader(columns.find((c) => c.field === "availability"));

        await userEvent.type(screen.getByPlaceholderText("filterPlaceholder"), "ab");

        expect(handlers.handleFilterChange).toHaveBeenNthCalledWith(1, "availability", "a");
        expect(handlers.handleFilterChange).toHaveBeenNthCalledWith(2, "availability", "b");
    });

    it("reflects the current filter value in the input", () => {
        const { columns } = buildColumns({
            columnFilters: { name: "user-id" },
            expandedFilters: { name: true },
        });
        renderColumnHeader(columns.find((c) => c.field === "name"));

        expect(screen.getByPlaceholderText("filterPlaceholder")).toHaveValue("user-id");
    });
});

describe("createAssetsColumns — reference column", () => {
    it("renders the asset's reference and sorts by its number", () => {
        const { columns } = buildColumns();
        const reference = columns.find((column) => column.field === "reference")!;
        const asset = createAsset({ number: 7 });

        renderWithProviders(<>{reference.renderCell!({ row: asset } as never)}</>);

        expect(screen.getByTestId("assets-page_assets-list-entry_reference")).toHaveTextContent("A-7");
        expect(reference.valueGetter!(undefined as never, asset, reference, undefined as never)).toBe(7);
    });
});

describe("createAssetsColumns — description column", () => {
    it("renders the full description with its test id", () => {
        const { columns } = buildColumns();
        const description = columns.find((column) => column.field === "description")!;

        renderWithProviders(
            <>
                {description.renderCell!({
                    row: createAsset({ description: "Nightly backup of the customer DB" }),
                } as never)}
            </>
        );

        expect(screen.getByTestId("assets-page_assets-list-entry_description")).toHaveTextContent(
            "Nightly backup of the customer DB"
        );
    });

    it("lets the description filter find assets by their description", () => {
        const backup = createAsset({ id: 1, name: "Storage", description: "Nightly BACKUP of the customer DB" });
        const gateway = createAsset({ id: 2, name: "Gateway", description: "Routes payments" });

        expect(applyColumnFilters([backup, gateway], { description: "backup" })).toEqual([backup]);
    });
});

describe("createAssetsColumns — createdAt valueGetter", () => {
    it("formats dates to local-day YYYY-MM-DD for stable sorting/filtering", () => {
        const { columns } = buildColumns();
        const col = columns.find((c) => c.field === "createdAt")!;
        const valueGetter = col.valueGetter as unknown as (value: Date | string) => string;

        // Midday UTC timestamps fall on the same local day in any test timezone.
        expect(valueGetter(new Date("2025-04-08T13:52:30Z"))).toBe("2025-04-08");
        expect(valueGetter("2023-11-27T12:14:16Z")).toBe("2023-11-27");
    });

    it("returns an empty string for missing or unparsable values", () => {
        expect(formatCreationDate(null)).toBe("");
        expect(formatCreationDate(undefined)).toBe("");
        expect(formatCreationDate("not-a-date")).toBe("");
    });
});

describe("createAssetsColumns — actions cell", () => {
    it("delete calls handleDeleteAsset with the row and does not bubble to the row click", async () => {
        const { columns, handlers } = buildColumns();
        const actions = columns.find((c) => c.field === "actions")!;
        const asset = createAsset({ id: 9, name: "Customer DB" });
        const onRowClick = vi.fn();

        renderWithProviders(<div onClick={onRowClick}>{actions.renderCell!({ row: asset } as never)}</div>);
        await userEvent.click(screen.getByTestId("assets-page_assets-list-entry_delete-button"));

        expect(handlers.handleDeleteAsset).toHaveBeenCalledWith(asset);
        expect(onRowClick).not.toHaveBeenCalled();
    });
});
