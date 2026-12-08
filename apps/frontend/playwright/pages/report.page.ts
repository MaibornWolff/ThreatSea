import type { Page, Locator } from "@playwright/test";
import { BasePage } from "./base.page.ts";

export class ReportPage extends BasePage {
    readonly createPdfButton: Locator;
    readonly downloadPdfButton: Locator;
    readonly openPdfButton: Locator;
    readonly excelExportButton: Locator;

    constructor(page: Page) {
        super(page);
        this.createPdfButton = page.getByRole("button", { name: "Create PDF Document" });
        this.downloadPdfButton = page.getByRole("link", { name: "Download PDF" });
        this.openPdfButton = page.getByRole("link", { name: "Open PDF in Browser" });
        this.excelExportButton = page.getByRole("button", { name: "Click to Download Export" });
    }

    async goto(projectId: number): Promise<void> {
        await this.page.goto(`/projects/${projectId}/report`);
    }

    pageSection(label: string): Locator {
        return this.page.getByRole("switch", { name: label });
    }

    languageButton(lang: string): Locator {
        return this.page.getByRole("main").getByRole("button", { name: lang, exact: true });
    }

    sortByButton(name: string): Locator {
        return this.page.getByRole("button", { name, exact: true });
    }

    /** The select that bounds the report at its first measure set. */
    get fromMeasureSetSelect(): Locator {
        return this.page.getByTestId("report-page_from-measure-set").getByRole("combobox");
    }

    /** The select that bounds the report at its last measure set. */
    get untilMeasureSetSelect(): Locator {
        return this.page.getByTestId("report-page_until-measure-set").getByRole("combobox");
    }

    /** All options of the opened measure set select. */
    get measureSetOptions(): Locator {
        return this.page.getByRole("option");
    }

    /** One option of the opened measure set select. */
    measureSetOption(name: string): Locator {
        return this.page.getByRole("option", { name, exact: true });
    }

    /** Opens the select, picks the option with the given name, and waits for the list to close. */
    private async selectMeasureSetRange(select: Locator, optionName: string): Promise<void> {
        await select.click();
        await this.measureSetOption(optionName).click();
        await this.page.getByRole("listbox").waitFor({ state: "hidden" });
    }

    async selectFromMeasureSet(optionName: string): Promise<void> {
        await this.selectMeasureSetRange(this.fromMeasureSetSelect, optionName);
    }

    async selectUntilMeasureSet(optionName: string): Promise<void> {
        await this.selectMeasureSetRange(this.untilMeasureSetSelect, optionName);
    }
}
