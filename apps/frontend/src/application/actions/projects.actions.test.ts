import { configureStore } from "@reduxjs/toolkit";
import { ImportsApi } from "#api/import.api.ts";
import { AlertActions } from "#application/actions/alert.actions.ts";
import { ProjectsActions } from "#application/actions/projects.actions.ts";
import { alertReducer } from "#application/reducers/alert.reducer.ts";

const makeStore = () => configureStore({ reducer: { alert: alertReducer } });

describe("ProjectsActions.importProjectFromJson", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("sends the parsed file unchanged", async () => {
        const importSpy = vi.spyOn(ImportsApi, "importProjectFromJson").mockResolvedValue(undefined);
        const file = {
            datamodelVersion: 3,
            project: { name: "Project" },
            system: {
                data: {
                    components: [{ id: "a", symbol: "https://threatsea.maibornwolff.de/assets/user-hjWurOPg.png" }],
                },
            },
        };

        await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file }));

        expect(importSpy).toHaveBeenCalledTimes(1);
        expect(importSpy.mock.calls[0]![0]).toBe(file);
    });

    it("sends the chosen catalog along with the file", async () => {
        const importSpy = vi.spyOn(ImportsApi, "importProjectFromJson").mockResolvedValue(undefined);
        const file = { datamodelVersion: 3 };

        await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file, catalogId: 4 }));

        expect(importSpy).toHaveBeenCalledWith(file, 4);
    });

    it("rejects with the reason catalogRequired when a Legacy Export has no catalog", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: Import validation failed"), {
                status: 400,
                code: "EIMPORTVALIDATION",
                reason: "catalogRequired",
                logId: "log-1",
                issues: [{ pointer: "/catalog", message: "catalog is required" }],
            })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({ payload: { reason: "catalogRequired" } });
    });

    it.each([{ logId: undefined }, { logId: "0f6c7d1e-4a8b-4c3d-9e2f-1a2b3c4d5e6f" }])(
        "reports a too-large file without an error id (log id $logId)",
        async ({ logId }) => {
            vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
                Object.assign(new Error("x"), { status: 413, logId })
            );

            const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

            expect(result).toMatchObject({
                payload: { message: "This file is too large to be imported." },
            });
        }
    );

    it.each([
        {
            logId: "0f6c7d1e-4a8b-4c3d-9e2f-1a2b3c4d5e6f",
            message:
                "This file is not a valid ThreatSea project file. (Error ID: 0f6c7d1e-4a8b-4c3d-9e2f-1a2b3c4d5e6f)",
        },
        { logId: undefined, message: "This file is not a valid ThreatSea project file." },
    ])(
        "reports a validation failure of an unknown reason as an invalid file (log id $logId)",
        async ({ logId, message }) => {
            vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
                Object.assign(new Error("ImportError: Import validation failed"), {
                    status: 400,
                    code: "EIMPORTVALIDATION",
                    reason: "reasonOfANewerServer",
                    logId,
                })
            );

            const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

            expect(result).toMatchObject({ payload: { message } });
        }
    );

    it("lists each validation issue as a detail with its position in the file", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: Import validation failed"), {
                status: 400,
                code: "EIMPORTVALIDATION",
                reason: "invalidFile",
                logId: "log-1",
                issues: [
                    { pointer: "/threats/0/genericThreat", message: "unknown reference" },
                    { pointer: "", message: "required property missing" },
                ],
            })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({
            payload: {
                details: ["/threats/0/genericThreat: unknown reference", "/: required property missing"],
            },
        });
        expect(ProjectsActions.importProjectFromJson.rejected.match(result)).toBe(true);
    });

    it("explains that positions refer to the converted file when the file was upgraded", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: Import validation failed"), {
                status: 400,
                code: "EIMPORTVALIDATION",
                reason: "invalidFile",
                issues: [{ pointer: "/project/name", message: "too short" }],
                upgradedFrom: "legacy-v3",
            })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({
            payload: {
                details: [
                    "Positions refer to the file after its conversion from a ThreatSea 1.x Legacy Export.",
                    "/project/name: too short",
                ],
            },
        });
    });

    it("rethrows a session that has ended so the login page is shown", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("AuthenticationError: Unauthorized"), { status: 401 })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({ payload: undefined, error: { message: "AuthenticationError: Unauthorized" } });
    });

    it("ends the details with a line saying how many errors are shown when more were cut off", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: Import validation failed"), {
                status: 400,
                code: "EIMPORTVALIDATION",
                reason: "invalidFile",
                issues: [
                    { pointer: "/a", message: "first" },
                    { pointer: "/b", message: "second" },
                ],
                hasMoreIssues: true,
            })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({
            payload: {
                details: ["/a: first", "/b: second", "The file contains more errors; only the first 2 are shown."],
            },
        });
    });

    it("adds no more-errors line when nothing was cut off", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: Import validation failed"), {
                status: 400,
                code: "EIMPORTVALIDATION",
                reason: "invalidFile",
                issues: [{ pointer: "/a", message: "first" }],
                hasMoreIssues: false,
            })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({ payload: { details: ["/a: first"] } });
    });

    it("answers a chosen catalog that no longer exists with a hint to choose another one", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("NotFoundError: Catalog not found"), { status: 404, logId: "log-404" })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {}, catalogId: 4 }));

        expect(result).toMatchObject({
            payload: {
                message: "The chosen catalog no longer exists. Import the file again and choose another one.",
                details: [],
            },
        });
    });

    it.each([
        {
            status: 500,
            logId: "0f6c7d1e-4a8b-4c3d-9e2f-1a2b3c4d5e6f",
            message: "The import failed on the server. (Error ID: 0f6c7d1e-4a8b-4c3d-9e2f-1a2b3c4d5e6f)",
        },
        { status: 503, logId: undefined, message: "The import failed on the server." },
    ])("reports a server error $status as a failed import (log id $logId)", async ({ status, logId, message }) => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("InternalServerError: boom"), { status, logId })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({ payload: { message } });
    });

    it.each([
        { status: 409, logId: "log-409", message: "The project could not be imported. (Error ID: log-409)" },
        { status: 403, logId: "log-403", message: "The project could not be imported. (Error ID: log-403)" },
        { status: 429, logId: undefined, message: "The project could not be imported." },
        { status: 404, logId: undefined, message: "The project could not be imported." },
    ])("translates the failure $status of an import into a failed import (log id $logId)", async (failure) => {
        const { message, ...answer } = failure;
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: other"), answer)
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({ payload: { message } });
    });

    it("translates a rejected fetch into a failed import", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(new TypeError("Failed to fetch"));

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({ payload: { message: "The project could not be imported." } });
    });

    it("names one remaining issue in the singular", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("ImportError: Import validation failed"), {
                status: 400,
                code: "EIMPORTVALIDATION",
                reason: "invalidFile",
                issues: [{ pointer: "/a", message: "first" }],
                hasMoreIssues: true,
            })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({
            payload: { details: ["/a: first", "The file contains more errors; only the first error is shown."] },
        });
    });

    it("asks to keep an import error with an Error ID open", async () => {
        vi.spyOn(ImportsApi, "importProjectFromJson").mockRejectedValue(
            Object.assign(new Error("InternalServerError: boom"), { status: 500, logId: "log-500" })
        );

        const result = await makeStore().dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(result).toMatchObject({ payload: { keepOpen: true } });
    });

    it("closes an earlier import error with details when the next import starts", async () => {
        const store = makeStore();
        store.dispatch(
            AlertActions.setAlert({ text: "Invalid file", details: ["/a: first"], type: "error", visible: true })
        );
        let alertWhileImporting: unknown;
        vi.spyOn(ImportsApi, "importProjectFromJson").mockImplementation(async () => {
            alertWhileImporting = store.getState().alert;
        });

        await store.dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(alertWhileImporting).toEqual({ text: null, type: null, visible: false });
    });

    it("keeps an alert without details open when an import starts", async () => {
        const store = makeStore();
        store.dispatch(AlertActions.setAlert({ text: "Saved", type: "success", visible: true }));
        vi.spyOn(ImportsApi, "importProjectFromJson").mockResolvedValue(undefined);

        await store.dispatch(ProjectsActions.importProjectFromJson({ file: {} }));

        expect(store.getState().alert).toEqual({ text: "Saved", type: "success", visible: true });
    });
});
