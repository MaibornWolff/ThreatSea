import { test, expect } from "@playwright/test";
import type { USER_ROLES } from "#api/types/user-roles.types.ts";
import { getProjects, importProject, deleteProject } from "../utils/project.api.ts";
import { deleteCatalog } from "../utils/catalog.api.ts";
import { buildTestId } from "../builder/test-data.builder.ts";
import { ReportPage } from "../pages/report.page.ts";
import threatsFixture from "../fixtures/threats.json" with { type: "json" };

type ExportedProject = typeof threatsFixture.project;
let exportedProject: ExportedProject;
let projectId: number | undefined;
let catalogId: number | undefined;
let projectName: string | undefined;

// The measure sets of the imported fixture: the default set holds no measure, "Quarter 1" holds one.
const DEFAULT_MEASURE_SET = "Default";
const EXISTING_MEASURE_SET = "Quarter 1";
/** The entry of the range selects that sets no limit. */
const NO_LIMIT = "No limit";

test.beforeAll(() => {
    exportedProject = {
        ...threatsFixture.project,
        project: {
            ...threatsFixture.project.project,
            role: threatsFixture.project.project.role as USER_ROLES,
        },
    };
});

test.beforeEach(async ({ page, request, browserName }, { testId }) => {
    projectId = undefined;
    catalogId = undefined;
    projectName = undefined;

    const pg = new ReportPage(page);
    await page.goto("/projects");
    const token = await pg.getCsrfToken();
    const tid = buildTestId(browserName, testId);
    const projectData = structuredClone(exportedProject);
    projectName = `${exportedProject.project.name} ${tid}`;
    projectData.project.name = projectName;
    projectData.catalog.name = `${exportedProject.catalog.name} ${tid}`;
    await importProject(request, token, projectData);
    const projects = await getProjects(request, token);
    const project = projects.find((p) => p.name === projectName);
    if (!project) {
        throw new Error(`Project "${projectName}" not found after import`);
    }
    projectId = project.id;
    catalogId = project.catalogId;
    await pg.goto(projectId);
});

test.afterEach(async ({ page, request }) => {
    const token = await new ReportPage(page).getCsrfToken();
    const projects = await getProjects(request, token);
    const project = projects.find((p) => p.id === projectId || p.name === projectName);
    if (project) {
        await deleteProject(request, token, project.id);
    }
    const remaining = await getProjects(request, token);
    const stillUsed = remaining.some((p) => p.catalogId === catalogId);
    if (catalogId && !stillUsed) {
        await deleteCatalog(request, token, catalogId);
    }
});

test.describe("Report Page Tests", () => {
    test("Should load the report page with settings panel visible", async ({ page }) => {
        const pg = new ReportPage(page);
        await expect(pg.pageSection("Show Cover Page")).toBeVisible();
        await expect(pg.createPdfButton).toBeVisible();
    });

    test("Should toggle a page section switch and show create PDF button", async ({ page }) => {
        const pg = new ReportPage(page);
        await pg.createPdfButton.click();
        await expect(pg.downloadPdfButton).toBeVisible({ timeout: 30000 });

        const coverSwitch = pg.pageSection("Show Cover Page");
        await coverSwitch.click();
        await expect(pg.createPdfButton).toBeVisible();
    });

    test("Should generate PDF and show download buttons", async ({ page }) => {
        const pg = new ReportPage(page);
        await pg.createPdfButton.click();
        await expect(pg.downloadPdfButton).toBeVisible({ timeout: 30000 });
        await expect(pg.openPdfButton).toBeVisible();
    });

    test("Should download PDF file", async ({ page }) => {
        const pg = new ReportPage(page);
        await pg.createPdfButton.click();
        await expect(pg.downloadPdfButton).toBeVisible({ timeout: 30000 });

        const downloadPromise = page.waitForEvent("download");
        await pg.downloadPdfButton.click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    });

    test("Should switch report language to DE", async ({ page }) => {
        const pg = new ReportPage(page);
        const deButton = pg.languageButton("DE");
        await deButton.click();
        await expect(deButton).toHaveAttribute("aria-pressed", "true");
        await expect(pg.languageButton("EN")).toHaveAttribute("aria-pressed", "false");
    });

    test("Should switch sort to Risk (gross)", async ({ page }) => {
        const pg = new ReportPage(page);
        const grossButton = pg.sortByButton("Risk (gross)");
        await grossButton.click();
        await expect(grossButton).toHaveAttribute("aria-pressed", "true");
        await expect(pg.sortByButton("Risk (net)")).toHaveAttribute("aria-pressed", "false");
    });

    test("Should download Excel export file", async ({ page }) => {
        const pg = new ReportPage(page);
        await expect(pg.excelExportButton).toBeVisible();

        const downloadPromise = page.waitForEvent("download");
        await pg.excelExportButton.click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
    });

    test("Should not show download buttons before PDF is generated", async ({ page }) => {
        const pg = new ReportPage(page);
        await expect(pg.downloadPdfButton).toBeHidden();
        await expect(pg.openPdfButton).toBeHidden();
    });

    test("Should mark report as changed when the from measure set is reset", async ({ page }) => {
        const pg = new ReportPage(page);
        await pg.selectFromMeasureSet(EXISTING_MEASURE_SET);
        await expect(pg.createPdfButton).toBeVisible();
        await pg.createPdfButton.click();
        await expect(pg.downloadPdfButton).toBeVisible({ timeout: 30000 });
        await expect(pg.createPdfButton).toBeHidden();

        await pg.selectFromMeasureSet(NO_LIMIT);
        await expect(pg.createPdfButton).toBeVisible();
    });

    test("Should mark report as changed when the from measure set is set", async ({ page }) => {
        const pg = new ReportPage(page);
        await pg.createPdfButton.click();
        await expect(pg.downloadPdfButton).toBeVisible({ timeout: 30000 });
        await expect(pg.createPdfButton).toBeHidden();

        await pg.selectFromMeasureSet(EXISTING_MEASURE_SET);
        await expect(pg.createPdfButton).toBeVisible();
    });

    test("Should mark report as changed when the until measure set is set", async ({ page }) => {
        const pg = new ReportPage(page);
        await pg.createPdfButton.click();
        await expect(pg.downloadPdfButton).toBeVisible({ timeout: 30000 });
        await expect(pg.createPdfButton).toBeHidden();

        await pg.selectUntilMeasureSet(DEFAULT_MEASURE_SET);
        await expect(pg.createPdfButton).toBeVisible();
    });

    test.describe("Measure set range", () => {
        test("Should start without a limit on either side", async ({ page }) => {
            const pg = new ReportPage(page);
            await expect(pg.fromMeasureSetSelect).toHaveText(NO_LIMIT);
            await expect(pg.untilMeasureSetSelect).toHaveText(NO_LIMIT);
        });

        test("Should offer no limit and every measure set in set order", async ({ page }) => {
            const pg = new ReportPage(page);
            await pg.fromMeasureSetSelect.click();

            await expect(pg.measureSetOptions).toHaveText([NO_LIMIT, DEFAULT_MEASURE_SET, EXISTING_MEASURE_SET]);
        });

        test("Should not offer an until set before the chosen from set", async ({ page }) => {
            const pg = new ReportPage(page);
            await pg.selectFromMeasureSet(EXISTING_MEASURE_SET);
            await pg.untilMeasureSetSelect.click();

            await expect(pg.measureSetOption(DEFAULT_MEASURE_SET)).toHaveAttribute("aria-disabled", "true");
            await expect(pg.measureSetOption(EXISTING_MEASURE_SET)).not.toHaveAttribute("aria-disabled", "true");
            await expect(pg.measureSetOption(NO_LIMIT)).not.toHaveAttribute("aria-disabled", "true");
        });

        test("Should not offer a from set after the chosen until set", async ({ page }) => {
            const pg = new ReportPage(page);
            await pg.selectUntilMeasureSet(DEFAULT_MEASURE_SET);
            await pg.fromMeasureSetSelect.click();

            await expect(pg.measureSetOption(EXISTING_MEASURE_SET)).toHaveAttribute("aria-disabled", "true");
            await expect(pg.measureSetOption(DEFAULT_MEASURE_SET)).not.toHaveAttribute("aria-disabled", "true");
            await expect(pg.measureSetOption(NO_LIMIT)).not.toHaveAttribute("aria-disabled", "true");
        });

        test("Should show the chosen measure sets in the selects", async ({ page }) => {
            const pg = new ReportPage(page);
            await pg.selectFromMeasureSet(DEFAULT_MEASURE_SET);
            await pg.selectUntilMeasureSet(EXISTING_MEASURE_SET);

            await expect(pg.fromMeasureSetSelect).toHaveText(DEFAULT_MEASURE_SET);
            await expect(pg.untilMeasureSetSelect).toHaveText(EXISTING_MEASURE_SET);
        });
    });

    test.describe("Measure set milestones", () => {
        test("Should list a milestone only for measure sets that hold measures", async ({ page }) => {
            const pg = new ReportPage(page);
            await expect(pg.pageSection(EXISTING_MEASURE_SET)).toBeVisible();
            await expect(pg.pageSection(DEFAULT_MEASURE_SET)).toHaveCount(0);
        });

        test("Should leave out the milestones of measure sets after the until set", async ({ page }) => {
            const pg = new ReportPage(page);
            await pg.selectUntilMeasureSet(DEFAULT_MEASURE_SET);

            await expect(pg.pageSection(EXISTING_MEASURE_SET)).toHaveCount(0);
        });

        test("Should bring a milestone back when the until set is reset", async ({ page }) => {
            const pg = new ReportPage(page);
            await pg.selectUntilMeasureSet(DEFAULT_MEASURE_SET);
            await expect(pg.pageSection(EXISTING_MEASURE_SET)).toHaveCount(0);

            await pg.selectUntilMeasureSet(NO_LIMIT);
            await expect(pg.pageSection(EXISTING_MEASURE_SET)).toBeVisible();
        });

        test("Should mark report as changed when a milestone is switched", async ({ page }) => {
            const pg = new ReportPage(page);
            await pg.createPdfButton.click();
            await expect(pg.downloadPdfButton).toBeVisible({ timeout: 30000 });
            await expect(pg.createPdfButton).toBeHidden();

            await pg.pageSection(EXISTING_MEASURE_SET).click();
            await expect(pg.createPdfButton).toBeVisible();
        });
    });
});
