import { test, expect } from "@playwright/test";
import type { USER_ROLES } from "#api/types/user-roles.types.ts";
import { getProjects, importProject, deleteProject } from "../utils/project.api.ts";
import { deleteCatalog } from "../utils/catalog.api.ts";
import { buildTestId } from "../builder/test-data.builder.ts";
import { EditorPage } from "../pages/editor.page.ts";
import threatsFixture from "../fixtures/threats.json" with { type: "json" };

type ExportedProject = typeof threatsFixture.project;
let exportedProject: ExportedProject;
let projectId: number | undefined;
let catalogId: number | undefined;
let projectName: string | undefined;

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

    const pg = new EditorPage(page);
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
    const token = await new EditorPage(page).getCsrfToken();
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

test.describe("Editor Page Tests", () => {
    test.describe("Component Sidebar Tests", () => {
        test("Performs case insensitive search", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(505, 345);
            await expect(pg.componentAssetSearchField).toBeVisible();
            await pg.componentAssetSearchField.fill("SAMPLE ASSET");
            await expect(pg.componentAssetSearchResults).toHaveCount(2);
            await expect(pg.componentAssetSearchResults.nth(0)).toContainText("Sample Asset 1");
            await expect(pg.componentAssetSearchResults.nth(1)).toContainText("Sample Asset 2");
        });

        test("Performs substring search", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(505, 345);
            await expect(pg.componentAssetSearchField).toBeVisible();
            await pg.componentAssetSearchField.fill("Asset");
            await expect(pg.componentAssetSearchResults).toHaveCount(2);
        });

        test("Performs case insensitive and substring search together", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(505, 345);
            await expect(pg.componentAssetSearchField).toBeVisible();
            await pg.componentAssetSearchField.fill("aSSeT");
            await expect(pg.componentAssetSearchResults).toHaveCount(2);
        });

        test("Handles one search result gracefully", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(505, 345);
            await expect(pg.componentAssetSearchField).toBeVisible();
            await pg.componentAssetSearchField.fill("Sample Asset 1");
            await expect(pg.componentAssetSearchResults).toHaveCount(1);
            await expect(pg.componentAssetSearchResults.nth(0)).toContainText("Sample Asset 1");
        });

        test("Handles empty search result gracefully", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(505, 345);
            await expect(pg.componentAssetSearchField).toBeVisible();
            await pg.componentAssetSearchField.fill("NonExistent");
            await expect(pg.componentAssetSearchResults).toHaveCount(0);
        });
    });

    test.describe("Point Of Attack Sidebar Tests", () => {
        test("Performs case insensitive search", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(822, 345);
            await expect(pg.poaAssetSearchField).toBeVisible();
            await pg.poaAssetSearchField.fill("SAMPLE ASSET");
            await expect(pg.assetSearchResults).toHaveCount(2);
        });

        test("Performs substring search", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(822, 345);
            await expect(pg.poaAssetSearchField).toBeVisible();
            await pg.poaAssetSearchField.fill("Asset");
            await expect(pg.assetSearchResults).toHaveCount(2);
        });

        test("Performs case insensitive and substring search together", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(822, 345);
            await expect(pg.poaAssetSearchField).toBeVisible();
            await pg.poaAssetSearchField.fill("aSSeT");
            await expect(pg.assetSearchResults).toHaveCount(2);
        });

        test("Handles one search result gracefully", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(822, 345);
            await expect(pg.poaAssetSearchField).toBeVisible();
            await pg.poaAssetSearchField.fill("Sample Asset 1");
            await expect(pg.assetSearchResults).toHaveCount(1);
        });

        test("Handles empty search result gracefully", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(822, 345);
            await expect(pg.poaAssetSearchField).toBeVisible();
            await pg.poaAssetSearchField.fill("NonExistent");
            await expect(pg.assetSearchResults).toHaveCount(0);
        });
    });

    test.describe("Communication Interface Sidebar Tests", () => {
        test("Creates a communication interface without manually choosing an icon", async ({ page, browserName }, {
            testId,
        }) => {
            const editorPage = new EditorPage(page);
            const communicationName = `Default Interface ${buildTestId(browserName, testId)}`;

            await editorPage.clickCanvas(880, 375);
            await expect(editorPage.createCommunicationButton).toBeVisible();
            await editorPage.createCommunicationButton.click();
            await editorPage.communicationNameInput.fill(communicationName);

            await expect(editorPage.saveCommunicationButton).toBeEnabled();
            await editorPage.saveCommunicationButton.click();
            await expect(editorPage.saveCommunicationButton).toBeHidden();
            await editorPage.clickCanvas(880, 375);
            await expect(editorPage.communicationListItemByName(communicationName)).toBeVisible();
        });

        test("Performs case insensitive search", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.addCommunication();
            await pg.clickCanvas(880, 375);
            await expect(pg.communicationListItem).toBeVisible();
            await pg.communicationListItem.click();
            await expect(pg.communicationAssetSearchField).toBeVisible();
            await pg.communicationAssetSearchField.fill("SAMPLE ASSET");
            await expect(pg.assetSearchResults).toHaveCount(2);
        });

        test("Performs substring search", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.addCommunication();
            await pg.clickCanvas(880, 375);
            await expect(pg.communicationListItem).toBeVisible();
            await pg.communicationListItem.click();
            await expect(pg.communicationAssetSearchField).toBeVisible();
            await pg.communicationAssetSearchField.fill("Asset");
            await expect(pg.assetSearchResults).toHaveCount(2);
        });

        test("Performs case insensitive and substring search together", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.addCommunication();
            await pg.clickCanvas(880, 375);
            await expect(pg.communicationListItem).toBeVisible();
            await pg.communicationListItem.click();
            await expect(pg.communicationAssetSearchField).toBeVisible();
            await pg.communicationAssetSearchField.fill("aSSeT");
            await expect(pg.assetSearchResults).toHaveCount(2);
        });

        test("Handles one search result gracefully", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.addCommunication();
            await pg.clickCanvas(880, 375);
            await expect(pg.communicationListItem).toBeVisible();
            await pg.communicationListItem.click();
            await expect(pg.communicationAssetSearchField).toBeVisible();
            await pg.communicationAssetSearchField.fill("Sample Asset 1");
            await expect(pg.assetSearchResults).toHaveCount(1);
        });

        test("Handles empty search result gracefully", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.addCommunication();
            await pg.clickCanvas(880, 375);
            await expect(pg.communicationListItem).toBeVisible();
            await pg.communicationListItem.click();
            await expect(pg.communicationAssetSearchField).toBeVisible();
            await pg.communicationAssetSearchField.fill("NonExistent");
            await expect(pg.assetSearchResults).toHaveCount(0);
        });
    });

    test.describe("Asset Name Click Navigation Tests", () => {
        test("Clicking asset name in component sidebar opens edit dialog", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.componentAssetSearchResults.first()).toBeVisible();
            await pg.componentAssetSearchResults.first().click();
            await expect(page).toHaveURL(/\/system\/assets\/\d+\/edit/);
            await expect(pg.assetCreationModalNameInput).toBeVisible();
        });

        test("Closing asset edit dialog returns to editor", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.componentAssetSearchResults.first()).toBeVisible();
            await pg.componentAssetSearchResults.first().click();
            await expect(page).toHaveURL(/\/system\/assets\/\d+\/edit/);
            await pg.cancelButton.click();
            await expect(page).toHaveURL(/\/system$/);
        });

        test("Clicking asset name in POA sidebar opens edit dialog", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.componentAssetSearchContainer).toBeVisible();
            await pg.poaSwitchButton("USER_INTERFACE").click();
            await expect(pg.poaAssetSearchContainer).toBeVisible();
            await pg.assetSearchResults.first().click();
            await expect(page).toHaveURL(/\/system\/assets\/\d+\/edit/);
        });
    });

    test.describe("Create Asset From Component Sidebar Tests", () => {
        test("Creates an asset and lists it in the component sidebar", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.componentAssetSearchResults).toHaveCount(2);
            await expect(pg.componentAddAssetButton).toBeInViewport();
            await pg.componentAddAssetButton.click();
            await expect(page).toHaveURL(/\/system\/assets\/edit$/);
            await pg.assetCreationModalNameInput.locator("input").fill("Sidebar Asset");
            await pg.assetDescriptionInput.fill("Created from the component sidebar");
            await pg.assetConfidentialityInput.fill("3");
            await pg.assetIntegrityInput.fill("3");
            await pg.assetAvailabilityInput.fill("3");
            await pg.saveButton.click();
            await expect(page).toHaveURL(/\/system$/);
            await expect(pg.componentAssetSearchResults).toHaveCount(3);
            await expect(pg.componentAssetSearchResults.filter({ hasText: "Sidebar Asset" })).toHaveCount(1);
        });

        test("Cancelling asset creation returns to editor", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await pg.componentAddAssetButton.click();
            await expect(page).toHaveURL(/\/system\/assets\/edit$/);
            await pg.cancelButton.click();
            await expect(page).toHaveURL(/\/system$/);
            await expect(pg.componentAssetSearchResults).toHaveCount(2);
        });
    });

    test.describe("Component Reference Tests", () => {
        test("Should show the reference of a selected component in the sidebar", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.componentAssetSearchContainer).toBeVisible();
            await expect(pg.componentReference).toBeVisible();
        });
    });

    test.describe("POA Navigation Tests", () => {
        test("Clicking POA label switches sidebar to POA view", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.componentAssetSearchContainer).toBeVisible();
            await pg.poaSwitchButton("USER_INTERFACE").click();
            await expect(pg.poaAssetSearchContainer).toBeVisible();
            await expect(pg.poaBreadcrumbComponent).toBeVisible();
            await expect(pg.poaBreadcrumbComponent).toContainText("Client");
        });

        test("Clicking breadcrumb component name returns to component sidebar", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.componentAssetSearchContainer).toBeVisible();
            await pg.poaSwitchButton("USER_INTERFACE").click();
            await expect(pg.poaAssetSearchContainer).toBeVisible();
            await pg.poaBreadcrumbComponent.click();
            await expect(pg.componentAssetSearchContainer).toBeVisible();
            await expect(pg.poaAssetSearchContainer).not.toBeVisible();
        });
    });

    test.describe("Connected Component Navigation Tests", () => {
        test("Clicking connected component name switches sidebar to that component", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.clickCanvas(850, 345);
            await expect(pg.connectedComponentName().first()).toBeVisible();
            await pg.connectedComponentName().first().click();
            await expect(pg.connectedComponentName().first()).toContainText("Client");
        });
    });

    test.describe("Context Menu Tests", () => {
        test("Context menu remains permanently", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.rightClickCanvas();
            await page.waitForTimeout(1000);
            await expect(pg.contextMenu).toBeVisible();
        });
    });

    test.describe("Toolbar Component Placement Tests", () => {
        // Free grid cell in the threats fixture (its components sit at (465|305), (810|305) and (810|545)).
        const FREE_CANVAS_POSITION = { x: 480, y: 560 };

        test("Places a component picked in the toolbar at the next left click", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.waitForEditorReady();
            const imagesBefore = await pg.countKonvaShapes("Image");

            await pg.pickComponentFromToolbar("Database");
            await expect(pg.componentsPopover).toBeHidden();
            await expect(pg.componentsButton).toHaveAttribute("aria-pressed", "true");
            await expect.poll(() => pg.getCanvasCursor()).toBe("crosshair");

            await pg.clickCanvas(FREE_CANVAS_POSITION.x, FREE_CANVAS_POSITION.y);

            await expect.poll(() => pg.countKonvaShapes("Image")).toBeGreaterThan(imagesBefore);
            await expect(pg.componentsButton).toHaveAttribute("aria-pressed", "false");
            await expect(pg.contextMenu).toBeHidden();
        });

        test("Escape cancels a pending placement", async ({ page }) => {
            const pg = new EditorPage(page);
            await pg.waitForEditorReady();
            const imagesBefore = await pg.countKonvaShapes("Image");

            await pg.pickComponentFromToolbar("Server");
            await expect.poll(() => pg.getCanvasCursor()).toBe("crosshair");
            await page.keyboard.press("Escape");

            await expect.poll(() => pg.getCanvasCursor()).not.toBe("crosshair");
            await expect(pg.componentsButton).toHaveAttribute("aria-pressed", "false");
            await pg.clickCanvas(FREE_CANVAS_POSITION.x, FREE_CANVAS_POSITION.y);
            expect(await pg.countKonvaShapes("Image")).toBe(imagesBefore);
        });
    });

    test.describe("Custom Component Tests", () => {
        const STANDARD_ICONS = ["Users", "Client", "Server", "Database"];

        for (const icon of STANDARD_ICONS) {
            test(`Should create a custom component with the ${icon} standard icon`, async ({ page, browserName }, {
                testId,
            }) => {
                const pg = new EditorPage(page);
                const name = `Custom ${icon} ${buildTestId(browserName, testId)}`;

                await pg.openAddCustomComponentDialog();
                await pg.componentNameInput.fill(name);
                await pg.standardIconButton(icon).click();
                await expect(pg.standardIconButton(icon)).toHaveAttribute("aria-pressed", "true");
                await pg.poaSwitch("User Interface").click();
                await pg.componentDialogSaveButton.click();
                await expect(pg.componentDialog).toBeHidden();

                await pg.openContextMenu();
                await pg.expandCustomComponents();
                await expect(pg.customComponentEntry(name)).toBeVisible();
            });
        }

        test("Should create a custom component with an uploaded custom icon", async ({ page, browserName }, {
            testId,
        }) => {
            const pg = new EditorPage(page);
            const name = `Custom Upload ${buildTestId(browserName, testId)}`;

            await pg.openAddCustomComponentDialog();
            await pg.componentNameInput.fill(name);
            await pg.uploadCustomIcon();
            await pg.poaSwitch("User Interface").click();
            await pg.componentDialogSaveButton.click();
            await expect(pg.componentDialog).toBeHidden();

            await pg.openContextMenu();
            await pg.expandCustomComponents();
            await expect(pg.customComponentEntry(name)).toBeVisible();
        });

        test("Should require an icon before saving a custom component", async ({ page, browserName }, { testId }) => {
            const pg = new EditorPage(page);
            const name = `No Icon ${buildTestId(browserName, testId)}`;

            await pg.openAddCustomComponentDialog();
            await pg.componentNameInput.fill(name);
            await pg.poaSwitch("User Interface").click();
            await pg.componentDialogSaveButton.click();

            await expect(pg.iconRequiredError).toBeVisible();
            await expect(pg.componentDialog).toBeVisible();
        });

        test("Should require a point of attack before saving a custom component", async ({ page, browserName }, {
            testId,
        }) => {
            const pg = new EditorPage(page);
            const name = `No POA ${buildTestId(browserName, testId)}`;

            await pg.openAddCustomComponentDialog();
            await pg.componentNameInput.fill(name);
            await pg.standardIconButton("Users").click();
            await pg.componentDialogSaveButton.click();

            await expect(pg.poaRequiredError).toBeVisible();
            await expect(pg.componentDialog).toBeVisible();
        });

        test("Should delete a custom component via the three-dot menu", async ({ page, browserName }, { testId }) => {
            const pg = new EditorPage(page);
            const name = `Deletable ${buildTestId(browserName, testId)}`;

            await pg.openAddCustomComponentDialog();
            await pg.componentNameInput.fill(name);
            await pg.standardIconButton("Server").click();
            await pg.poaSwitch("User Interface").click();
            await pg.componentDialogSaveButton.click();
            await expect(pg.componentDialog).toBeHidden();

            await pg.openContextMenu();
            await pg.expandCustomComponents();
            await expect(pg.customComponentEntry(name)).toBeVisible();

            await pg.customComponentMenuButton(name).click();
            await pg.deleteComponentMenuItem.click();
            await pg.confirmButton.click();

            await pg.openContextMenu();
            await pg.expandCustomComponents();
            await expect(pg.customComponentEntry(name)).toHaveCount(0);
        });
    });

    test.describe("Placed Component Icon Tests", () => {
        test("Saves and reopens the selected icon for a placed component", async ({ page }) => {
            const editorPage = new EditorPage(page);

            await editorPage.clickCanvas(505, 345);
            await expect(editorPage.changeComponentIconButton).toBeVisible();
            await editorPage.changeComponentIconButton.click();

            await editorPage.iconSelectionButton("Server").click();
            await expect(editorPage.iconSelectionButton("Server")).toHaveAttribute("aria-pressed", "true");

            await editorPage.saveComponentIconButton.click();
            await expect(editorPage.componentDialog).toBeHidden();

            await editorPage.changeComponentIconButton.click();
            await expect(editorPage.iconSelectionButton("Server")).toHaveAttribute("aria-pressed", "true");
        });
    });
});
