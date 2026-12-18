import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CatalogsAPI } from "#api/catalogs.api.ts";
import { createCatalog } from "#test-utils/builders.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import SelectImportCatalogDialog from "./select-import-catalog.dialog";

const catalogs = [
    createCatalog({ id: 7, name: "Default", language: "EN" }),
    createCatalog({ id: 9, name: "Other", language: "DE" }),
];

const renderDialog = (onConfirm = vi.fn(), onCancel = vi.fn()) =>
    renderWithProviders(<SelectImportCatalogDialog open onCancel={onCancel} onConfirm={onConfirm} />);

const openCatalogSelect = async () => {
    await userEvent.click(await screen.findByRole("combobox", { name: "Catalog" }));
    return screen.getByRole("listbox");
};

describe("SelectImportCatalogDialog", () => {
    describe("with catalogs", () => {
        beforeEach(() => {
            vi.spyOn(CatalogsAPI, "getCatalogs").mockResolvedValue(catalogs);
        });

        it("offers the catalogs in a select that shows name and language", async () => {
            renderDialog();

            const listbox = await openCatalogSelect();

            const options = within(listbox).getAllByRole("option");
            expect(options.map((option) => option.textContent)).toEqual(["DefaultEN", "OtherDE"]);
        });

        it("keeps Import disabled until a catalog is chosen", async () => {
            renderDialog();
            await screen.findByRole("combobox", { name: "Catalog" });
            expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();

            const listbox = await openCatalogSelect();
            await userEvent.click(within(listbox).getByRole("option", { name: /Default/ }));

            expect(screen.getByRole("button", { name: "Import" })).toBeEnabled();
        });

        it("confirms with the id of the chosen catalog", async () => {
            const onConfirm = vi.fn();
            renderDialog(onConfirm);

            const listbox = await openCatalogSelect();
            await userEvent.click(within(listbox).getByRole("option", { name: /Other/ }));
            await userEvent.click(screen.getByRole("button", { name: "Import" }));

            expect(onConfirm).toHaveBeenCalledWith(9);
        });

        it("cancels without confirming", async () => {
            const onCancel = vi.fn();
            const onConfirm = vi.fn();
            renderDialog(onConfirm, onCancel);

            await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

            expect(onCancel).toHaveBeenCalledTimes(1);
            expect(onConfirm).not.toHaveBeenCalled();
        });
    });

    it("shows a progress indicator while the catalogs load", () => {
        // A load that never settles keeps the dialog in its loading state.
        vi.spyOn(CatalogsAPI, "getCatalogs").mockReturnValue(Promise.withResolvers<never>().promise);

        renderDialog();

        expect(screen.getByRole("progressbar")).toBeInTheDocument();
        expect(screen.queryByRole("combobox", { name: "Catalog" })).not.toBeInTheDocument();
    });

    it("tells a user without catalogs to create one first and offers only Cancel", async () => {
        vi.spyOn(CatalogsAPI, "getCatalogs").mockResolvedValue([]);

        renderDialog();

        expect(
            await screen.findByText(
                "You have no catalog yet. Create one on the Catalogs page, then import the file again."
            )
        ).toBeInTheDocument();
        expect(screen.queryByRole("combobox", { name: "Catalog" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
    });

    it("says that the catalogs could not be loaded when loading fails", async () => {
        vi.spyOn(CatalogsAPI, "getCatalogs").mockRejectedValue(new Error("Network down"));

        renderDialog();

        expect(
            await screen.findByText("Your catalogs could not be loaded. Close the dialog and import the file again.")
        ).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
    });

    it("shows a failed catalog load once, as the hint of the dialog and not as a global alert", async () => {
        vi.spyOn(CatalogsAPI, "getCatalogs").mockRejectedValue(new Error("Network down"));

        const { store } = renderDialog();

        expect(await screen.findByRole("alert")).toHaveTextContent("Your catalogs could not be loaded.");
        expect(store.getState().error.type).toBe("");
    });
});
