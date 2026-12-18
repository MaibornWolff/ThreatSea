import { test, expect, type APIRequestContext, type Locator } from "@playwright/test";
import { deleteProject, exportProject, getProjects } from "../utils/project.api.ts";
import { createCatalog, deleteCatalog, getCatalogs } from "../utils/catalog.api.ts";
import { getSystem } from "../utils/system.api.ts";
import { buildTestId } from "../builder/test-data.builder.ts";
import { ProjectsPage } from "../pages/projects.page.ts";
import { EditorPage } from "../pages/editor.page.ts";
import { ThreatsPage } from "../pages/threats.page.ts";
import projectFile from "../fixtures/project-file.json" with { type: "json" };
import legacyFileWithoutCatalog from "../fixtures/legacy-no-catalog.json" with { type: "json" };

// Fixture layout (Konva coordinates): the USERS component is centred on (505, 345); the
// "Client -> Users" connection runs horizontally at y=345 from x=545 to x=810.
const USERS_COMPONENT_CENTER = { x: 505, y: 345 };
const CONNECTION_MIDPOINT = { x: 677, y: 345 };
const USERS_COMPONENT_NAME = "Users";
const CLIENT_USERS_CONNECTION_NAME = "Connection: Client -> Users";
const CLIENT_USERS_CONNECTION_ID = projectFile.connections[0]!.id;

const GENERIC_THREAT_REFERENCES = ["T-1", "T-2", "T-3", "T-4"];
const THREAT_REFERENCES = ["T-1.1", "T-1.2", "T-2.1", "T-3.1", "T-4.1"];

let token: string;
let projectName: string;
// Catalogs the running test created itself; the cleanup deletes those the import did not already delete.
let createdCatalogIds: number[];

async function projectIdsNamed(request: APIRequestContext, name: string): Promise<number[]> {
    const projects = await getProjects(request, token);
    return projects
        .filter((project) => project.name === name)
        .map((project) => project.id)
        .sort((first, second) => first - second);
}

/** Imports a file through the projects page and returns the id of the project it created. */
async function importThroughUi(projectsPage: ProjectsPage, request: APIRequestContext, file: object): Promise<number> {
    const idsBefore = await projectIdsNamed(request, projectName);
    await projectsPage.importProjectFile(`${projectName}.threatsea.json`, file);
    await expect.poll(async () => (await projectIdsNamed(request, projectName)).length).toBe(idsBefore.length + 1);
    const idsAfter = await projectIdsNamed(request, projectName);
    return idsAfter.find((projectId) => !idsBefore.includes(projectId))!;
}

async function sortedTexts(locator: Locator): Promise<string[]> {
    return (await locator.allTextContents()).sort();
}

test.beforeEach(async ({ page, browserName }, { testId }) => {
    const projectsPage = new ProjectsPage(page);
    await projectsPage.goto();
    token = await projectsPage.getCsrfToken();
    createdCatalogIds = [];
    projectName = `${projectFile.project.name} ${buildTestId(browserName, testId)}`;
});

test.afterEach(async ({ request }) => {
    const projects = await getProjects(request, token);
    for (const project of projects.filter((candidate) => candidate.name === projectName)) {
        await deleteProject(request, token, project.id);
        const catalogStillUsed = (await getProjects(request, token)).some(
            (remaining) => remaining.catalogId === project.catalogId
        );
        if (!catalogStillUsed) {
            await deleteCatalog(request, token, project.catalogId);
        }
    }
    const remainingCatalogIds = new Set((await getCatalogs(request, token)).map((catalog) => catalog.id));
    for (const catalogId of createdCatalogIds.filter((createdId) => remainingCatalogIds.has(createdId))) {
        await deleteCatalog(request, token, catalogId);
    }
});

test.describe("Project import", () => {
    test("Should keep repeated imports of one file independent of each other", async ({ page, request }) => {
        const projectsPage = new ProjectsPage(page);
        const editorPage = new EditorPage(page);
        const threatsPage = new ThreatsPage(page);
        const file = structuredClone(projectFile);
        file.project.name = projectName;

        const copyAId = await importThroughUi(projectsPage, request, file);
        const copyBId = await importThroughUi(projectsPage, request, file);

        const renamedComponentName = `Renamed ${projectName}`;
        await editorPage.goto(copyBId);
        await editorPage.clickCanvas(USERS_COMPONENT_CENTER.x, USERS_COMPONENT_CENTER.y);
        await expect(editorPage.sidebarComponentNameInput).toHaveValue(USERS_COMPONENT_NAME);
        await editorPage.sidebarComponentNameInput.fill(renamedComponentName);
        await editorPage.clickCanvas(CONNECTION_MIDPOINT.x, CONNECTION_MIDPOINT.y);
        await expect(editorPage.sidebarConnectionNameInput).toHaveValue(CLIENT_USERS_CONNECTION_NAME);
        await editorPage.deleteSelection();
        await expect
            .poll(async () => {
                const system = await getSystem(request, token, copyBId);
                return {
                    componentNames: system.data?.components.map((component) => component.name),
                    connectionIds: system.data?.connections.map((connection) => connection.id),
                };
            })
            .toEqual({
                componentNames: expect.arrayContaining([renamedComponentName]),
                connectionIds: expect.not.arrayContaining([CLIENT_USERS_CONNECTION_ID]),
            });

        await editorPage.goto(copyAId);
        await editorPage.clickCanvas(USERS_COMPONENT_CENTER.x, USERS_COMPONENT_CENTER.y);
        await expect(editorPage.sidebarComponentNameInput).toHaveValue(USERS_COMPONENT_NAME);
        await editorPage.clickCanvas(CONNECTION_MIDPOINT.x, CONNECTION_MIDPOINT.y);
        await expect(editorPage.sidebarConnectionNameInput).toHaveValue(CLIENT_USERS_CONNECTION_NAME);

        await threatsPage.goto(copyAId);
        await threatsPage.expandAllThreatsButton.click();
        await expect(threatsPage.threatReferences).toHaveCount(THREAT_REFERENCES.length);
        const copyAGenericThreatReferences = await sortedTexts(threatsPage.genericThreatReferences);
        const copyAThreatReferences = await sortedTexts(threatsPage.threatReferences);
        expect(copyAGenericThreatReferences).toEqual(GENERIC_THREAT_REFERENCES);
        expect(copyAThreatReferences).toEqual(THREAT_REFERENCES);

        const exportedCopyA = await exportProject(request, token, copyAId);
        await projectsPage.goto();
        const reimportedId = await importThroughUi(projectsPage, request, exportedCopyA);

        await threatsPage.goto(reimportedId);
        await threatsPage.expandAllThreatsButton.click();
        await expect(threatsPage.threatReferences).toHaveCount(THREAT_REFERENCES.length);
        expect(await sortedTexts(threatsPage.genericThreatReferences)).toEqual(copyAGenericThreatReferences);
        expect(await sortedTexts(threatsPage.threatReferences)).toEqual(copyAThreatReferences);
    });

    test("Should explain that a file from a newer ThreatSea version cannot be imported", async ({ page, request }) => {
        const projectsPage = new ProjectsPage(page);
        const file = {
            ...structuredClone(projectFile),
            $schema: "https://threatsea.invalid/schemas/project/2.json",
        };
        file.project.name = projectName;

        await projectsPage.importProjectFile(`${projectName}.threatsea.json`, file);

        await expect(
            projectsPage.alertMessage(
                /^This file was created by a newer version of ThreatSea\. Please update ThreatSea to import it\. \(Error ID: .+\)$/
            )
        ).toBeVisible();
        expect(await projectIdsNamed(request, projectName)).toEqual([]);
    });

    test("Should list the problems of an invalid file in a collapsible Details section", async ({ page, request }) => {
        const projectsPage = new ProjectsPage(page);
        const file = structuredClone(projectFile);
        file.project.name = projectName;
        file.threats[0]!.genericThreat = "T-DOES-NOT-EXIST";

        await projectsPage.importProjectFile(`${projectName}.threatsea.json`, file);

        await expect(
            projectsPage.alertMessage(/^This file is not a valid ThreatSea project file\. \(Error ID: .+\)$/)
        ).toBeVisible();
        await expect(projectsPage.alertDetailsList).toHaveCount(0);
        await projectsPage.alertDetailsButton.click();
        await expect(projectsPage.alertDetailsList).toContainText("/threats/0/genericThreat");
        expect(await projectIdsNamed(request, projectName)).toEqual([]);
    });

    test("Should ask for the catalog of a Legacy Export without one and import with the chosen catalog", async ({
        page,
        request,
    }) => {
        const projectsPage = new ProjectsPage(page);
        const file = structuredClone(legacyFileWithoutCatalog);
        file.project.name = projectName;
        const chosenCatalog = await createCatalog(request, token, {
            name: `Chosen catalog ${projectName}`,
            language: "EN",
            defaultContent: false,
        });

        createdCatalogIds.push(chosenCatalog.id);

        await projectsPage.importProjectFile(`${projectName}.threatsea.json`, file);
        await expect(projectsPage.importCatalogSelect).toBeVisible();
        expect(await projectIdsNamed(request, projectName)).toEqual([]);

        await projectsPage.chooseImportCatalog(chosenCatalog.name);
        await projectsPage.importCatalogImportButton.click();

        await expect.poll(async () => (await projectIdsNamed(request, projectName)).length).toBe(1);
    });
});
