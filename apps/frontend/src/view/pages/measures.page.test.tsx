import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { USER_ROLES } from "#api/types/user-roles.types.ts";
import { createMeasureWithSet, createProject } from "#test-utils/builders.ts";
import { mockUseConfirm, mockUseMeasures } from "#test-utils/mock-hooks.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";

vi.mock("../components/create-page.component", () => ({
    CreatePage: (_Header: unknown, Body: unknown) => Body,
}));

vi.mock("../components/header-utility-controls.component", () => ({
    HeaderUtilityControls: () => null,
}));

// Loading the real dialogs here would cache them for their own test files, bypassing their mocks.
vi.mock("./measure-details-dialog.page", () => ({ default: () => null }));
vi.mock("./measure-sets-dialog.page", () => ({ default: () => null }));
vi.mock("./measure-impact-by-threat-dialog.page", () => ({ MeasureImpactByThreatDialogPage: () => null }));
vi.mock("./threat-dialog.page", () => ({ default: () => null }));

import { MeasuresPage } from "./measures.page";

const LocationProbe = () => <div data-testid="location">{useLocation().pathname}</div>;

const renderPage = (role: USER_ROLES = USER_ROLES.EDITOR) => {
    const project = createProject({ id: 1, role });

    return renderWithProviders(
        <div style={{ height: 600, width: 800 }}>
            <Routes>
                <Route path="/projects/:projectId/measures/*" element={<MeasuresPage />} />
            </Routes>
            <LocationProbe />
        </div>,
        {
            initialEntries: ["/projects/1/measures"],
            preloadedState: {
                projects: {
                    ids: [project.id],
                    entities: { [project.id]: project },
                    isPending: false,
                    isLoadingAll: false,
                    current: project,
                    deletingProjectId: undefined,
                    lineOfToleranceDraft: undefined,
                },
            },
        }
    );
};

const columnFilter = (header: RegExp) =>
    within(screen.getByRole("columnheader", { name: header })).getByRole("textbox");
const nameFilter = () => columnFilter(/^Name\b/);
const measureSetFilter = () => columnFilter(/^Measure set\b/);

// Pasting sets a filter in one change; typing re-filters and re-renders the grid once per character,
// which makes these tests needlessly slow on CI.
const enterFilter = async (filter: HTMLElement, value: string) => {
    await userEvent.click(filter);
    await userEvent.paste(value);
};

beforeEach(() => {
    mockUseMeasures({
        items: [
            createMeasureWithSet({
                id: 1,
                name: "Encrypt backups",
                measureSetId: 10,
                measureSetName: "Quarter 1",
                measureSetPosition: 0,
            }),
            createMeasureWithSet({
                id: 2,
                name: "Rotate API keys",
                measureSetId: 11,
                measureSetName: "Quarter 2",
                measureSetPosition: 1,
            }),
        ],
    });
    mockUseConfirm();
});

describe("MeasuresPage — measure set column", () => {
    it("shows the name of each measure's set", () => {
        renderPage();

        const sets = screen.getAllByTestId("measures-page_measures-list-entry_measure-set");
        expect(sets.map((cell) => cell.textContent)).toEqual(["Quarter 1", "Quarter 2"]);
    });

    it("filters the measures by the name of their set", async () => {
        renderPage();

        await enterFilter(measureSetFilter(), "Quarter 2");

        expect(screen.queryByText("Encrypt backups")).not.toBeInTheDocument();
        expect(screen.getByText("Rotate API keys")).toBeInTheDocument();
    });
});

describe("MeasuresPage — manage measure sets", () => {
    it("offers editors a button to manage the measure sets", () => {
        renderPage(USER_ROLES.EDITOR);

        expect(screen.getByRole("button", { name: "Manage measure sets" })).toBeInTheDocument();
    });

    it("offers viewers no way to manage the measure sets", () => {
        renderPage(USER_ROLES.VIEWER);

        expect(screen.queryByTestId("measures-page_manage-measure-sets-button")).not.toBeInTheDocument();
    });

    it("opens the measure sets dialog", async () => {
        renderPage();
        expect(screen.getByTestId("location")).toHaveTextContent(/^\/projects\/1\/measures$/);

        await userEvent.click(screen.getByRole("button", { name: "Manage measure sets" }));

        expect(screen.getByTestId("location")).toHaveTextContent(/^\/projects\/1\/measures\/sets$/);
    });
});

describe("MeasuresPage — clear filters", () => {
    it("offers no clear-filters button while no filter is set", () => {
        renderPage();

        expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    });

    // Renders the whole DataGrid four times; on slow CI runners that nears the default 5s timeout.
    it("clears every column filter and lists all measures again", async () => {
        renderPage();
        await enterFilter(nameFilter(), "rotate");
        await enterFilter(measureSetFilter(), "Quarter");
        expect(screen.queryByText("Encrypt backups")).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));

        expect(nameFilter()).toHaveValue("");
        expect(measureSetFilter()).toHaveValue("");
        expect(screen.getByText("Encrypt backups")).toBeInTheDocument();
        expect(screen.getByText("Rotate API keys")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    }, 15_000);

    it("stays available when the filter matches no measure", async () => {
        renderPage();
        await enterFilter(nameFilter(), "zzz");

        expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
    });
});
