import { test, expect } from "@playwright/test";
import { createCatalog, deleteCatalog, getCatalogs } from "../utils/catalog.api.ts";
import { createProject, deleteProjects, getProjects } from "../utils/project.api.ts";
import { createMeasure, createMeasures, getMeasures } from "../utils/measure.api.ts";
import { createMeasureSet, createMeasureSets, getMeasureSets } from "../utils/measure-set.api.ts";
import { buildTestId } from "../builder/test-data.builder.ts";
import { MeasuresPage } from "../pages/measures.page.ts";
import { CONFIDENTIALITY_LEVELS } from "#utils/confidentiality.ts";
import measuresFixture from "../fixtures/measures.json" with { type: "json" };
import { expectReadableAddButtonFirst } from "../utils/toolbar.utils.ts";

// The sets the fixture measures are spread over. A new project only has the default set, "Default".
const DEFAULT_MEASURE_SET = "Default";
const ADDITIONAL_MEASURE_SETS = ["Quarter 1", "Quarter 2"];

interface FixtureMeasure {
    name: string;
    description: string;
    /** The name of the measure set the measure belongs to. */
    measureSet: string;
}

const measures: FixtureMeasure[] = [];
const invalidMeasures: { name: string; description: string }[] = [];
let projectId: number;
let measureSetIdsByName: Map<string, number>;

/** The creation request of a fixture measure, in its set. */
function toRequest(measure: FixtureMeasure) {
    return {
        name: measure.name,
        description: measure.description,
        measureSetId: measureSetIdsByName.get(measure.measureSet)!,
        projectId,
    };
}

/** The measure sets in the order the measures page shows them: by position, i.e. as created. */
const MEASURE_SET_ORDER = [DEFAULT_MEASURE_SET, ...ADDITIONAL_MEASURE_SETS];

function bySetOrder(a: FixtureMeasure, b: FixtureMeasure): number {
    return MEASURE_SET_ORDER.indexOf(a.measureSet) - MEASURE_SET_ORDER.indexOf(b.measureSet);
}

test.beforeAll(() => {
    measures.push(...measuresFixture.measures);
    invalidMeasures.push(...measuresFixture.invalidMeasures);
});

test.beforeEach(async ({ page, request, browserName }, { testId }) => {
    const pg = new MeasuresPage(page);
    await page.goto("/projects");
    const token = await pg.getCsrfToken();
    const tid = buildTestId(browserName, testId);

    const catalog = await createCatalog(request, token, {
        name: `Sample Catalog ${tid}`,
        language: "EN",
        defaultContent: true,
    });
    const project = await createProject(request, token, {
        name: `Sample Project ${tid}`,
        description: "Sample project description",
        confidentialityLevel: CONFIDENTIALITY_LEVELS.INTERNAL,
        catalogId: catalog.id,
    });
    projectId = project.id;

    await createMeasureSets(request, token, projectId, ADDITIONAL_MEASURE_SETS);
    measureSetIdsByName = new Map((await getMeasureSets(request, token, projectId)).map((set) => [set.name, set.id]));

    await pg.goto(projectId);
});

test.afterEach(async ({ page, request, browserName }, { testId }) => {
    const token = await new MeasuresPage(page).getCsrfToken();
    const tid = buildTestId(browserName, testId);

    const allProjects = await getProjects(request, token);
    await deleteProjects(
        request,
        token,
        allProjects.filter((p) => p.name.includes(tid)).map((p) => p.id)
    );

    const allCatalogs = await getCatalogs(request, token);
    const catalog = allCatalogs.find((c) => c.name.includes(tid));
    if (catalog) {
        await deleteCatalog(request, token, catalog.id);
    }
});

test.describe("Measures Page tests", () => {
    test("Should show the add button first, labelled and readable on hover", async ({ page }) => {
        const pg = new MeasuresPage(page);
        await expectReadableAddButtonFirst(page, pg.addMeasureButton, "Add Measure");
    });

    test("Should create new measures", async ({ page, browserName }, { testId }) => {
        const pg = new MeasuresPage(page);
        const tid = buildTestId(browserName, testId);

        const created = measures.slice(0, 3);
        for (const measure of created) {
            await pg.addMeasureButton.click();
            await pg.nameInput.fill(`${measure.name} ${tid}`);
            await pg.descriptionInput.fill(measure.description);
            await pg.selectMeasureSet(measure.measureSet);
            await pg.saveButton.click();
        }
        await expect(pg.measureListEntries).toHaveCount(3);

        // The list is sorted by name, so the sets must follow in the order of the names.
        const expectedSets = [...created].sort((a, b) => a.name.localeCompare(b.name)).map((m) => m.measureSet);
        await expect(pg.measureListEntryMeasureSets).toHaveText(expectedSets);
    });

    test("Should sort all measures by name", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        const sorted = [...measures].sort((a, b) => a.name.localeCompare(b.name));
        await createMeasures(request, token, measures.map(toRequest));
        await page.reload();

        await expect(pg.sortByNameButton).toHaveAttribute("aria-sort", "ascending");
        const entries = await pg.measureListEntryNames.allTextContents();
        for (let i = 0; i < sorted.length; i++) {
            expect(entries[i]).toContain(sorted[i]!.name);
        }

        await pg.toggleSort("name");
        await expect(pg.sortByNameButton).toHaveAttribute("aria-sort", "descending");
        const reversed = await pg.measureListEntryNames.allTextContents();
        for (let i = 0; i < sorted.length; i++) {
            expect(reversed[i]).toContain([...sorted].reverse()[i]!.name);
        }
    });

    test("Should sort all measures by measure set in the order of the sets", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        const sortedSets = [...measures].sort(bySetOrder).map((m) => m.measureSet);
        await createMeasures(request, token, measures.map(toRequest));
        await page.reload();

        await pg.toggleSort("measureSet");
        await expect(pg.sortByMeasureSetButton).toHaveAttribute("aria-sort", "ascending");
        await expect(pg.measureListEntryMeasureSets).toHaveText(sortedSets);

        await pg.toggleSort("measureSet");
        await expect(pg.sortByMeasureSetButton).toHaveAttribute("aria-sort", "descending");
        await expect(pg.measureListEntryMeasureSets).toHaveText(sortedSets.toReversed());
    });

    test("Should update an existing measure", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        const measure = measures[Math.floor(Math.random() * measures.length)]!;
        const updatedName = "Updated test measure name";
        const updatedMeasureSet = measure.measureSet === "Quarter 2" ? "Quarter 1" : "Quarter 2";

        await createMeasure(request, token, toRequest(measure));
        await page.reload();

        await pg.measureListEntries.first().click();
        await expect(pg.measureSetSelect).toHaveText(measure.measureSet);
        await pg.nameInput.fill("");
        await pg.nameInput.fill(updatedName);
        await pg.selectMeasureSet(updatedMeasureSet);
        await pg.saveButton.click();

        await expect(pg.measureListEntryNames.first()).toContainText(updatedName);
        await expect(pg.measureListEntryMeasureSets.first()).toHaveText(updatedMeasureSet);
    });

    test("Should duplicate a measure", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        const measure = measures[Math.floor(Math.random() * measures.length)]!;

        await createMeasure(request, token, toRequest(measure));
        await page.reload();

        await pg.measureCopyButtons.first().click();
        await expect(pg.measureSetSelect).toHaveText(measure.measureSet);
        await pg.saveButton.click();

        await expect(pg.measureListEntries).toHaveCount(2);
        await expect(pg.measureListEntryNames.first()).toContainText(measure.name);
        await expect(pg.measureListEntryMeasureSets).toHaveText([measure.measureSet, measure.measureSet]);
    });

    test("Should delete an existing measure", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await createMeasures(request, token, measures.slice(0, 2).map(toRequest));
        await page.reload();

        await pg.measureDeleteButtons.first().click();
        await pg.confirmButton.click();
        await expect(pg.measureListEntries).toHaveCount(1);
    });

    test("Should not create/update measures with invalid inputs", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await createMeasure(request, token, toRequest(measures[1]!));
        await createMeasure(request, token, toRequest(measures[2]!));
        await page.reload();

        for (const invalidMeasure of invalidMeasures) {
            for (const scope of ["add", "edit"]) {
                if (scope === "add") {
                    await pg.addMeasureButton.click();
                } else {
                    await pg.measureListEntries.first().click();
                    await pg.nameInput.fill("");
                }

                if (invalidMeasures.indexOf(invalidMeasure) === 0) {
                    await pg.saveButton.click();
                    await expect(page).toHaveURL(`/projects/${projectId}/measures/edit`);
                }

                await pg.nameInput.fill(invalidMeasure.name);
                await pg.saveButton.click();
                await expect(page).toHaveURL(`/projects/${projectId}/measures/edit`);
                await pg.cancelButton.click();
            }
        }
    });

    test("Should test page navigation", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await createMeasure(request, token, toRequest(measures[0]!));
        await page.reload();

        await pg.addMeasureButton.click();
        await expect(page).toHaveURL(`/projects/${projectId}/measures/edit`);
        await pg.cancelButton.click();
        await expect(page).toHaveURL(`/projects/${projectId}/measures`);

        await pg.projectsNavButton.click();
        await expect(page).toHaveURL("/projects");
        await page.goto(`/projects/${projectId}/assets`);

        await pg.catalogsNavButton.click();
        await expect(page).toHaveURL("/catalogs");
        await page.goto(`/projects/${projectId}/assets`);

        for (const link of ["system", "assets", "threats", "measures", "risk", "report", "members"]) {
            await pg.projectNavButton(link).click();
            await expect(page).toHaveURL(`/projects/${projectId}/${link}`);
            await page.goto(`/projects/${projectId}/assets`);
        }

        await pg.accountButton.click();
        await expect(pg.accountMenuUsername).toBeVisible();
        await expect(pg.accountMenuLogout).toBeVisible();
    });
});

test.describe("Measure sets tests", () => {
    test("Should start a new measure in the default measure set", async ({ page }) => {
        const pg = new MeasuresPage(page);

        await pg.addMeasureButton.click();

        await expect(pg.measureSetSelect).toHaveText(DEFAULT_MEASURE_SET);
        await pg.measureSetSelect.click();
        await expect(page.getByRole("option")).toHaveText(MEASURE_SET_ORDER);
    });

    test("Should open and close the manage measure sets dialog", async ({ page }) => {
        const pg = new MeasuresPage(page);

        await pg.manageMeasureSetsButton.click();
        await expect(page).toHaveURL(`/projects/${projectId}/measures/sets`);
        await expect(pg.measureSetEntries).toHaveCount(MEASURE_SET_ORDER.length);
        expect(await pg.measureSetNames()).toEqual(MEASURE_SET_ORDER);
        await expect(page.getByTestId("measure-sets-dialog_entry_default-badge")).toHaveCount(1);
        await expect(pg.measureSetEntries.first().getByTestId("measure-sets-dialog_entry_default-badge")).toBeVisible();

        await pg.measureSetCloseButton.click();
        await expect(page).toHaveURL(`/projects/${projectId}/measures`);
    });

    test("Should show how many measures each measure set holds", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await createMeasures(request, token, measures.map(toRequest));
        await page.reload();

        await pg.manageMeasureSetsButton.click();

        const counts = MEASURE_SET_ORDER.map((name) => {
            const count = measures.filter((measure) => measure.measureSet === name).length;
            return `${count} ${count === 1 ? "measure" : "measures"}`;
        });
        await expect(page.getByTestId("measure-sets-dialog_entry_measure-count")).toHaveText(counts);
    });

    test("Should add a measure set at the end", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetNewNameInput.fill("Quarter 3");
        await pg.measureSetAddButton.click();

        await expect(pg.measureSetEntries).toHaveCount(MEASURE_SET_ORDER.length + 1);
        await expect(pg.measureSetNewNameInput).toHaveValue("");
        expect(await pg.measureSetNames()).toEqual([...MEASURE_SET_ORDER, "Quarter 3"]);
        await expect
            .poll(async () => (await getMeasureSets(request, token, projectId)).map((set) => set.name))
            .toEqual([...MEASURE_SET_ORDER, "Quarter 3"]);
    });

    test("Should not add a measure set with an empty or an already taken name", async ({ page }) => {
        const pg = new MeasuresPage(page);
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetAddButton.click();
        await expect(page.getByText("Name required")).toBeVisible();

        await pg.measureSetNewNameInput.fill("Quarter 1");
        await expect(page.getByText("Name required")).toBeHidden();
        await pg.measureSetAddButton.click();
        await expect(page.getByText("Name is already taken")).toBeVisible();

        await expect(pg.measureSetEntries).toHaveCount(MEASURE_SET_ORDER.length);
    });

    test("Should rename a measure set, the default set included", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetNameInputs.nth(1).fill("Sprint A");
        await pg.measureSetNameInputs.nth(1).press("Enter");
        await pg.measureSetNameInputs.nth(0).fill("Baseline");
        await pg.measureSetNameInputs.nth(0).press("Enter");

        await expect
            .poll(async () => (await getMeasureSets(request, token, projectId)).map((set) => set.name))
            .toEqual(["Baseline", "Sprint A", "Quarter 2"]);
        await page.reload();
        // The dialog reopens on the reload and loads the sets asynchronously, so the list starts out empty.
        await expect.poll(() => pg.measureSetNames()).toEqual(["Baseline", "Sprint A", "Quarter 2"]);
        await expect(pg.measureSetEntries.first().getByTestId("measure-sets-dialog_entry_default-badge")).toBeVisible();
    });

    test("Should not rename a measure set to the name of another one", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetNameInputs.nth(1).fill("Quarter 2");
        await pg.measureSetNameInputs.nth(1).press("Enter");

        await expect(page.getByText("Name is already taken")).toBeVisible();
        const names = (await getMeasureSets(request, token, projectId)).map((set) => set.name);
        expect(names).toEqual(MEASURE_SET_ORDER);
    });

    test("Should add a measure set with a description", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetNewNameInput.fill("Quarter 3");
        await pg.measureSetNewDescriptionInput.fill("Roll-out to all teams");
        await pg.measureSetAddButton.click();

        await expect(pg.measureSetEntries).toHaveCount(MEASURE_SET_ORDER.length + 1);
        await expect(pg.measureSetNewNameInput).toHaveValue("");
        await expect(pg.measureSetNewDescriptionInput).toHaveValue("");
        await expect.poll(() => pg.measureSetDescriptions()).toEqual(["", "", "", "Roll-out to all teams"]);
        await expect
            .poll(async () => (await getMeasureSets(request, token, projectId)).map((set) => set.description))
            .toEqual(["", "", "", "Roll-out to all teams"]);
    });

    test("Should edit the description of a measure set, the default set included", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await pg.manageMeasureSetsButton.click();
        await expect.poll(() => pg.measureSetDescriptions()).toEqual(["", "", ""]);

        await pg.measureSetDescriptionInputs.nth(1).fill("Pilot team only");
        await pg.measureSetDescriptionInputs.nth(1).press("Enter");
        await pg.measureSetDescriptionInputs.nth(0).fill("Not yet planned");
        await pg.measureSetDescriptionInputs.nth(0).press("Enter");

        await expect
            .poll(async () => (await getMeasureSets(request, token, projectId)).map((set) => set.description))
            .toEqual(["Not yet planned", "Pilot team only", ""]);
        // The names stay as they are, and a reload shows the saved descriptions.
        expect(await pg.measureSetNames()).toEqual(MEASURE_SET_ORDER);
        await page.reload();
        await expect.poll(() => pg.measureSetDescriptions()).toEqual(["Not yet planned", "Pilot team only", ""]);

        await pg.measureSetDescriptionInputs.nth(1).fill("");
        await pg.measureSetDescriptionInputs.nth(1).press("Enter");

        await expect
            .poll(async () => (await getMeasureSets(request, token, projectId)).map((set) => set.description))
            .toEqual(["Not yet planned", "", ""]);
    });

    test("Should keep the description of a measure set when it is renamed", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await createMeasureSet(request, token, projectId, "Quarter 3", "Third quarter");
        await page.reload();
        await pg.manageMeasureSetsButton.click();
        await expect.poll(() => pg.measureSetNames()).toEqual([...MEASURE_SET_ORDER, "Quarter 3"]);

        await pg.measureSetNameInputs.nth(3).fill("Sprint C");
        await pg.measureSetNameInputs.nth(3).press("Enter");

        await expect
            .poll(async () => (await getMeasureSets(request, token, projectId)).map((set) => set.name))
            .toEqual([...MEASURE_SET_ORDER, "Sprint C"]);
        const renamed = (await getMeasureSets(request, token, projectId)).at(-1);
        expect(renamed?.description).toBe("Third quarter");
    });

    test("Should not add a measure set with a name of more than 20 characters", async ({ page }) => {
        const pg = new MeasuresPage(page);
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetNewNameInput.fill("x".repeat(21));
        await pg.measureSetAddButton.click();
        await expect(page.getByText("Name must be at most 20 characters long")).toBeVisible();
        await expect(pg.measureSetEntries).toHaveCount(MEASURE_SET_ORDER.length);

        // The limit itself is still a valid name.
        await pg.measureSetNewNameInput.fill("x".repeat(20));
        await expect(page.getByText("Name must be at most 20 characters long")).toBeHidden();
        await pg.measureSetAddButton.click();
        await expect(pg.measureSetEntries).toHaveCount(MEASURE_SET_ORDER.length + 1);
    });

    test("Should not rename a measure set to a name of more than 20 characters", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetNameInputs.nth(1).fill("x".repeat(21));
        await pg.measureSetNameInputs.nth(1).press("Enter");

        await expect(page.getByText("Name must be at most 20 characters long")).toBeVisible();
        const names = (await getMeasureSets(request, token, projectId)).map((set) => set.name);
        expect(names).toEqual(MEASURE_SET_ORDER);
    });

    test("Should not close the dialog while a rejected name is still typed", async ({ page }) => {
        const pg = new MeasuresPage(page);
        await pg.manageMeasureSetsButton.click();
        await expect(pg.measureSetCloseButton).toBeEnabled();

        // Leaving the field does not drop what was typed, the dialog does not close over it either.
        await pg.measureSetNameInputs.nth(1).fill("x".repeat(21));
        await pg.measureSetDescriptionInputs.nth(1).click();
        await expect(page.getByText("Name must be at most 20 characters long")).toBeVisible();
        await expect(pg.measureSetCloseButton).toBeDisabled();
        // A click beside the dialog is a click on the container that holds it, in front of the backdrop.
        await page.locator(".MuiDialog-container").click({ position: { x: 5, y: 5 } });
        await expect(page).toHaveURL(`/projects/${projectId}/measures/sets`);
        await expect(pg.measureSetNameInputs.nth(1)).toHaveValue("x".repeat(21));

        // Reverting the edit is the way out, besides fixing the name.
        await pg.measureSetNameInputs.nth(1).press("Escape");
        await expect(pg.measureSetNameInputs.nth(1)).toHaveValue("Quarter 1");
        await expect(pg.measureSetCloseButton).toBeEnabled();
        await pg.measureSetCloseButton.click();
        await expect(page).toHaveURL(`/projects/${projectId}/measures`);
    });

    test("Should reorder the measure sets", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await pg.manageMeasureSetsButton.click();
        await expect(pg.measureSetEntryButton(0, "move-up")).toBeDisabled();
        await expect(pg.measureSetEntryButton(MEASURE_SET_ORDER.length - 1, "move-down")).toBeDisabled();

        await pg.measureSetEntryButton(1, "move-down").click();
        await expect.poll(() => pg.measureSetNames()).toEqual([DEFAULT_MEASURE_SET, "Quarter 2", "Quarter 1"]);

        await pg.measureSetEntryButton(1, "move-up").click();
        await expect.poll(() => pg.measureSetNames()).toEqual(["Quarter 2", DEFAULT_MEASURE_SET, "Quarter 1"]);

        await expect
            .poll(async () => (await getMeasureSets(request, token, projectId)).map((set) => set.name))
            .toEqual(["Quarter 2", DEFAULT_MEASURE_SET, "Quarter 1"]);
    });

    test("Should list the measures in the order of their sets after reordering", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        await createMeasures(request, token, measures.map(toRequest));
        await page.reload();
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetEntryButton(2, "move-up").click();
        await expect.poll(() => pg.measureSetNames()).toEqual([DEFAULT_MEASURE_SET, "Quarter 2", "Quarter 1"]);
        await pg.measureSetCloseButton.click();

        await pg.toggleSort("measureSet");
        const reorderedSets = [DEFAULT_MEASURE_SET, "Quarter 2", "Quarter 1"];
        const expectedSets = [...measures]
            .sort((a, b) => reorderedSets.indexOf(a.measureSet) - reorderedSets.indexOf(b.measureSet))
            .map((measure) => measure.measureSet);
        await expect(pg.measureListEntryMeasureSets).toHaveText(expectedSets);
    });

    test("Should not allow deleting the default measure set", async ({ page }) => {
        const pg = new MeasuresPage(page);
        await pg.manageMeasureSetsButton.click();

        await expect(pg.measureSetEntryButton(0, "delete")).toBeDisabled();
        await expect(pg.measureSetEntryButton(1, "delete")).toBeEnabled();
    });

    test("Should delete a measure set and move its measures into the default set", async ({ page, request }) => {
        const pg = new MeasuresPage(page);
        const token = await pg.getCsrfToken();
        const quarterOneMeasures = measures.filter((measure) => measure.measureSet === "Quarter 1");
        await createMeasures(request, token, measures.map(toRequest));
        await page.reload();
        await pg.manageMeasureSetsButton.click();

        await pg.measureSetEntryButton(1, "delete").click();
        await expect(
            page.getByText(
                `Do you really want to delete the measure set 'Quarter 1'? Its ${quarterOneMeasures.length} measures will be moved to the default measure set 'Default'.`
            )
        ).toBeVisible();
        await pg.confirmButton.click();

        // Wait for the deleted entry to leave the dialog first: reading the names while it is still
        // there makes the last read hang once the entry is gone.
        await expect(pg.measureSetEntries).toHaveCount(2);
        await expect.poll(() => pg.measureSetNames()).toEqual([DEFAULT_MEASURE_SET, "Quarter 2"]);
        await pg.measureSetCloseButton.click();

        const defaultMeasures = measures.filter((measure) => measure.measureSet === DEFAULT_MEASURE_SET);
        await expect(pg.measureListEntries).toHaveCount(measures.length);
        await expect(pg.measureListEntryMeasureSets.filter({ hasText: /^Quarter 1$/ })).toHaveCount(0);
        await expect(pg.measureListEntryMeasureSets.filter({ hasText: /^Default$/ })).toHaveCount(
            defaultMeasures.length + quarterOneMeasures.length
        );

        const remaining = await getMeasures(request, token, projectId);
        const defaultSetId = measureSetIdsByName.get(DEFAULT_MEASURE_SET);
        const movedNames = quarterOneMeasures.map((measure) => measure.name);
        const moved = remaining.filter((measure) => movedNames.includes(measure.name));
        expect(moved).toHaveLength(movedNames.length);
        expect(moved.map((measure) => measure.measureSetId)).toEqual(moved.map(() => defaultSetId));
    });
});
