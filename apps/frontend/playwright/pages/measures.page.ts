import type { Page, Locator } from "@playwright/test";
import { BasePage } from "./base.page.ts";

export class MeasuresPage extends BasePage {
    readonly addMeasureButton: Locator;
    readonly measureListEntries: Locator;
    readonly measureListEntryNames: Locator;
    readonly measureListEntryMeasureSets: Locator;
    readonly measureCopyButtons: Locator;
    readonly measureDeleteButtons: Locator;
    readonly sortByNameButton: Locator;
    readonly sortByMeasureSetButton: Locator;
    readonly manageMeasureSetsButton: Locator;

    readonly nameInput: Locator;
    readonly descriptionInput: Locator;
    readonly measureSetSelect: Locator;
    readonly saveButton: Locator;
    readonly cancelButton: Locator;
    readonly confirmButton: Locator;

    // "Manage measure sets" dialog
    readonly measureSetEntries: Locator;
    readonly measureSetNameInputs: Locator;
    readonly measureSetDescriptionInputs: Locator;
    readonly measureSetNewNameInput: Locator;
    readonly measureSetNewDescriptionInput: Locator;
    readonly measureSetAddButton: Locator;
    readonly measureSetCloseButton: Locator;

    readonly projectsNavButton: Locator;
    readonly catalogsNavButton: Locator;
    readonly accountButton: Locator;
    readonly accountMenuUsername: Locator;
    readonly accountMenuLogout: Locator;

    constructor(page: Page) {
        super(page);
        this.addMeasureButton = page.locator('[data-testid="measures-page_add-measure-button"]');
        this.measureListEntries = page.locator('[data-testid="measures-page_measures-list-entry"]');
        this.measureListEntryNames = page.locator('[data-testid="measures-page_measures-list-entry_name"]');
        this.measureListEntryMeasureSets = page.locator(
            '[data-testid="measures-page_measures-list-entry_measure-set"]'
        );
        this.measureCopyButtons = page.locator('[data-testid="measures-page_measures-list-entry_copy-button"]');
        this.measureDeleteButtons = page.locator('[data-testid="measures-page_measures-list-entry_delete-button"]');
        // Sorting happens via the DataGrid column headers; the header element carries
        // aria-sort and toggles the sort on click (the filter toggle inside it stops
        // propagation, so it does not interfere).
        this.sortByNameButton = page.locator('.MuiDataGrid-columnHeader[data-field="name"]');
        this.sortByMeasureSetButton = page.locator('.MuiDataGrid-columnHeader[data-field="measureSet"]');
        this.manageMeasureSetsButton = page.locator('[data-testid="measures-page_manage-measure-sets-button"]');
        // (Click sorting goes through toggleSort(), which targets the header label —
        // center-clicking the header element can hit the filter toggle instead.)

        this.nameInput = page.locator('[data-testid="measure-creation-modal_name-input"] textarea[name="name"]');
        this.descriptionInput = page.locator(
            '[data-testid="measure-creation-modal_description-input"] textarea[name="description"]'
        );
        // MUI puts the interactive combobox on an inner element, not on the root the data-testid sits on.
        this.measureSetSelect = page.locator(
            '[data-testid="measure-creation-modal_measure-set-select"] [role="combobox"]'
        );
        this.saveButton = page.locator('[data-testid="save-button"]');
        this.cancelButton = page.locator('[data-testid="cancel-button"]');
        this.confirmButton = page.locator('[data-testid="confirm-button"]');

        this.measureSetEntries = page.locator('[data-testid="measure-sets-dialog_entry"]');
        this.measureSetNameInputs = page.locator('[data-testid="measure-sets-dialog_entry_name-input"]');
        this.measureSetDescriptionInputs = page.locator('[data-testid="measure-sets-dialog_entry_description-input"]');
        this.measureSetNewNameInput = page.locator('[data-testid="measure-sets-dialog_new-name-input"]');
        this.measureSetNewDescriptionInput = page.locator('[data-testid="measure-sets-dialog_new-description-input"]');
        this.measureSetAddButton = page.locator('[data-testid="measure-sets-dialog_add-button"]');
        this.measureSetCloseButton = page.locator('[data-testid="measure-sets-dialog_close-button"]');

        this.projectsNavButton = page.locator('[data-testid="navigation-header_projects-page-button"]');
        this.catalogsNavButton = page.locator('[data-testid="navigation-header_catalogs-page-button"]');
        this.accountButton = page.locator('[data-testid="navigation-header_account-button"]');
        this.accountMenuUsername = page.locator('[data-testid="account-menu_username"]');
        this.accountMenuLogout = page.locator('[data-testid="account-menu_logout-button"]');
    }

    async goto(projectId: number): Promise<void> {
        await this.page.goto(`/projects/${projectId}/measures`);
    }

    projectNavButton(link: string): Locator {
        return this.page.locator(`[data-testid="navigation-header_${link}-button"]`);
    }

    /**
     * Toggles a column's sort by clicking its header label. Clicking the header element
     * itself is unreliable: its center can hit the filter toggle (which stops propagation).
     */
    async toggleSort(field: string): Promise<void> {
        await this.page.locator(`.MuiDataGrid-columnHeader[data-field="${field}"] p`).first().click();
    }

    /** Picks the measure set of the measure being created or edited from the dialog's dropdown. */
    async selectMeasureSet(name: string): Promise<void> {
        await this.measureSetSelect.click();
        await this.page.getByRole("option", { name, exact: true }).click();
    }

    /** The names of the measure sets in the "Manage measure sets" dialog, in display order. */
    async measureSetNames(): Promise<string[]> {
        const inputs = await this.measureSetNameInputs.all();
        return Promise.all(inputs.map((input) => input.inputValue()));
    }

    /** The descriptions of the measure sets in the "Manage measure sets" dialog, in display order. */
    async measureSetDescriptions(): Promise<string[]> {
        const inputs = await this.measureSetDescriptionInputs.all();
        return Promise.all(inputs.map((input) => input.inputValue()));
    }

    /** A button of one entry of the "Manage measure sets" dialog. */
    measureSetEntryButton(index: number, button: "move-up" | "move-down" | "delete"): Locator {
        return this.measureSetEntries.nth(index).locator(`[data-testid="measure-sets-dialog_entry_${button}-button"]`);
    }
}
