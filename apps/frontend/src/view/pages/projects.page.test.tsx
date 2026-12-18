import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ExtendedProject } from "#api/types/project.types.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { createCatalog, createProject } from "#test-utils/builders.ts";
import { CatalogsAPI } from "#api/catalogs.api.ts";
import { ImportsApi } from "#api/import.api.ts";
import { Alert } from "#view/components/alert.component.tsx";
import { mockUseConfirm, mockUseFolders, mockUseProjects } from "#test-utils/mock-hooks.ts";

vi.mock("../components/create-page.component", () => ({
    CreatePage: (_Header: unknown, Body: unknown) => Body,
}));

vi.mock("../components/header-utility-controls.component", () => ({
    HeaderUtilityControls: () => null,
}));

vi.mock("../components/projects-grid.component", () => ({
    ProjectsGridComponent: ({ projects }: { projects: ExtendedProject[] }) => (
        <ul>
            {projects.map((project) => (
                <li key={project.id}>{project.name}</li>
            ))}
        </ul>
    ),
}));

vi.mock("../components/folders-accordion.component", () => ({
    FoldersAccordion: () => null,
}));

// Loading the real dialogs here would cache them for folder.dialog.test, bypassing its react-router mock.
vi.mock("./project-dialog.page", () => ({ default: () => null }));
vi.mock("./folder-dialog.page", () => ({ default: () => null }));
vi.mock("./move-dialog.page", () => ({ default: () => null }));

import { ProjectsPage } from "./projects.page";

beforeEach(() => {
    mockUseProjects({ items: [createProject({ id: 1, name: "Online Shop", description: "" })] });
    mockUseFolders();
    mockUseConfirm();
});

describe("ProjectsPage — search", () => {
    it("shows a no-results message when the search matches no project", async () => {
        renderWithProviders(<ProjectsPage />);

        await userEvent.type(screen.getByRole("textbox"), "zzz");

        expect(screen.getByRole("status")).toHaveTextContent('No projects match "zzz"');
    });

    it("shows matching projects instead of the no-results message", async () => {
        renderWithProviders(<ProjectsPage />);

        await userEvent.type(screen.getByRole("textbox"), "shop");

        expect(screen.getByText("Online Shop")).toBeInTheDocument();
        expect(screen.queryByText(/No projects match/)).not.toBeInTheDocument();
    });

    it("ignores leading and trailing spaces in the search", async () => {
        renderWithProviders(<ProjectsPage />);

        await userEvent.type(screen.getByRole("textbox"), " shop ");

        expect(screen.getByText("Online Shop")).toBeInTheDocument();
        expect(screen.queryByText(/No projects match/)).not.toBeInTheDocument();
    });

    it("shows no no-results message while projects are still loading", async () => {
        mockUseProjects({ items: [], isPending: true });
        renderWithProviders(<ProjectsPage />);

        await userEvent.type(screen.getByRole("textbox"), "shop");

        expect(screen.queryByText(/No projects match/)).not.toBeInTheDocument();
    });
});

describe("ProjectsPage — sort toggles", () => {
    it("gives the icon-only sort direction buttons accessible names", () => {
        renderWithProviders(<ProjectsPage />);

        expect(screen.getByRole("button", { name: "Sort ascending" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Sort descending" })).toBeInTheDocument();
    });
});

describe("ProjectsPage — import", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const renderPage = () =>
        renderWithProviders(
            <>
                <ProjectsPage />
                <Alert />
            </>
        );

    const selectFile = async (content: string) => {
        const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
        await userEvent.upload(input, new File([content], "project.threatsea.json", { type: "application/json" }));
    };

    it("rejects a non-JSON file without calling the API", async () => {
        const importSpy = vi.spyOn(ImportsApi, "importProjectFromJson").mockResolvedValue(undefined);
        vi.spyOn(console, "log").mockImplementation(() => undefined);
        renderPage();

        await selectFile("this is not json");

        expect(await screen.findByText("This file is not a valid ThreatSea project file.")).toBeInTheDocument();
        expect(importSpy).not.toHaveBeenCalled();
    });

    it.each(["null", "42", '"x"', "[1]"])("rejects the JSON value %s without calling the API", async (content) => {
        const importSpy = vi.spyOn(ImportsApi, "importProjectFromJson").mockResolvedValue(undefined);
        vi.spyOn(console, "log").mockImplementation(() => undefined);
        renderPage();

        await selectFile(content);

        expect(await screen.findByText("This file is not a valid ThreatSea project file.")).toBeInTheDocument();
        expect(importSpy).not.toHaveBeenCalled();
    });

    it("closes the alert with details when the next import starts", async () => {
        vi.spyOn(console, "log").mockImplementation(() => undefined);
        vi.spyOn(ImportsApi, "importProjectFromJson")
            .mockRejectedValueOnce(
                Object.assign(new Error("ImportError: Import validation failed"), {
                    name: "ImportError",
                    code: "EIMPORTVALIDATION",
                    reason: "invalidFile",
                    issues: [{ pointer: "/a", message: "first" }],
                })
            )
            .mockResolvedValueOnce(undefined);
        renderPage();

        await selectFile('{"datamodelVersion":3}');
        expect(await screen.findByTestId("alert_details-button")).toBeInTheDocument();

        await selectFile('{"datamodelVersion":3}');

        await vi.waitFor(() => expect(screen.queryByTestId("alert_details-button")).not.toBeInTheDocument());
    });

    it("shows the translated newer-version message with the error id", async () => {
        vi.spyOn(console, "log").mockImplementation(() => undefined);
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: Import validation failed | abc"), {
                name: "ImportError",
                code: "EIMPORTVALIDATION",
                reason: "newerVersion",
                logId: "abc",
            })
        );
        renderPage();

        await selectFile('{"datamodelVersion": 99}');

        expect(await screen.findByText(/newer version of ThreatSea.*abc/)).toBeInTheDocument();
    });

    it("uploads the parsed file unchanged", async () => {
        const importSpy = vi.spyOn(ImportsApi, "importProjectFromJson").mockResolvedValue(undefined);
        renderPage();

        await selectFile('{"datamodelVersion":3,"project":{"name":"x"}}');

        await vi.waitFor(() => expect(importSpy).toHaveBeenCalledTimes(1));
        expect(importSpy.mock.calls[0]![0]).toEqual({ datamodelVersion: 3, project: { name: "x" } });
    });

    describe("a Legacy Export without a catalog", () => {
        const catalogRequired = () =>
            Object.assign(new Error("ImportError: Import validation failed | abc"), {
                name: "ImportError",
                status: 400,
                code: "EIMPORTVALIDATION",
                reason: "catalogRequired",
                logId: "abc",
                issues: [{ pointer: "/catalog", message: "catalog is required" }],
                hasMoreIssues: false,
            });
        const file = { datamodelVersion: 3, catalog: null };

        beforeEach(() => {
            vi.spyOn(CatalogsAPI, "getCatalogs").mockResolvedValue([
                createCatalog({ id: 7, name: "Default" }),
                createCatalog({ id: 9, name: "Other" }),
            ]);
        });

        const openCatalogSelect = async () => {
            await userEvent.click(await screen.findByRole("combobox", { name: "Catalog" }));
            return screen.getByRole("listbox");
        };

        it("asks for a catalog without showing an error", async () => {
            vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(catalogRequired());
            renderPage();

            await selectFile(JSON.stringify(file));
            const listbox = await openCatalogSelect();

            expect(within(listbox).getByRole("option", { name: /Default/ })).toBeInTheDocument();
            expect(within(listbox).getByRole("option", { name: /Other/ })).toBeInTheDocument();
            expect(screen.queryByText(/not a valid ThreatSea project file/)).not.toBeInTheDocument();
        });

        it("sends the same file again with the chosen catalog", async () => {
            const importSpy = vi
                .spyOn(ImportsApi, "importProjectFromJson")
                .mockRejectedValueOnce(catalogRequired())
                .mockResolvedValueOnce(undefined);
            renderPage();

            await selectFile(JSON.stringify(file));
            const listbox = await openCatalogSelect();
            await userEvent.click(within(listbox).getByRole("option", { name: /Other/ }));
            await userEvent.click(screen.getByRole("button", { name: "Import" }));

            await vi.waitFor(() => expect(importSpy).toHaveBeenCalledTimes(2));
            expect(importSpy.mock.calls[1]).toEqual([file, 9]);
            await vi.waitFor(() => expect(screen.queryByRole("combobox", { name: "Catalog" })).not.toBeInTheDocument());
        });

        it("sends nothing more when the user cancels", async () => {
            const importSpy = vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(catalogRequired());
            renderPage();

            await selectFile(JSON.stringify(file));
            await screen.findByRole("combobox", { name: "Catalog" });
            await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

            await vi.waitFor(() => expect(screen.queryByRole("combobox", { name: "Catalog" })).not.toBeInTheDocument());
            expect(importSpy).toHaveBeenCalledTimes(1);
        });
    });
});
