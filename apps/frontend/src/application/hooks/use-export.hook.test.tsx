import { renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { I18nextProvider } from "react-i18next";
import type { ReactNode } from "react";
import * as exportUtils from "#utils/export.ts";
import * as reduxHook from "#application/hooks/use-app-redux.hook.ts";
import { ExportsApi } from "#api/export.api.ts";
import { createStore } from "#application/store.ts";
import { mockUseAlert } from "#test-utils/mock-hooks.ts";
import { createProjectReport } from "#test-utils/builders.ts";
import { translationUtil } from "#utils/translations.ts";
import { useProjectExport, useReportExcelExport } from "#application/hooks/use-export.hook.ts";

const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nextProvider i18n={translationUtil}>{children}</I18nextProvider>
);

beforeEach(() => {
    mockUseAlert();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("useReportExcelExport", () => {
    it("does not trigger a download when there is no report data", () => {
        const exportSpy = vi.spyOn(exportUtils, "exportAsExcelFile").mockResolvedValue(undefined);
        const { result } = renderHook(() => useReportExcelExport(), { wrapper });

        result.current.exportReportAsExcel({ name: "Project", confidentialityLevel: "internal" }, null);

        expect(exportSpy).not.toHaveBeenCalled();
    });

    it("exports the four report sheets with a confidentiality-tagged filename", () => {
        const exportSpy = vi.spyOn(exportUtils, "exportAsExcelFile").mockResolvedValue(undefined);
        const { result } = renderHook(() => useReportExcelExport(), { wrapper });

        result.current.exportReportAsExcel(
            { name: "My Project", confidentialityLevel: "internal" },
            createProjectReport()
        );

        expect(exportSpy).toHaveBeenCalledTimes(1);
        const [tabs, fileName] = exportSpy.mock.calls[0]!;
        expect(tabs.map((tab) => tab.name)).toEqual(["Assets", "Threats", "Measures", "Measure Impacts"]);
        expect(fileName).toMatch(/_My Project-INTERNAL_export\.xlsx$/);
    });

    it("shows an error message when the excel export fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        vi.spyOn(exportUtils, "exportAsExcelFile").mockRejectedValue(new Error("boom"));
        const showErrorMessage = vi.fn();
        mockUseAlert({ showErrorMessage });
        const { result } = renderHook(() => useReportExcelExport(), { wrapper });

        result.current.exportReportAsExcel(
            { name: "Project", confidentialityLevel: "internal" },
            createProjectReport()
        );
        await vi.waitFor(() => expect(showErrorMessage).toHaveBeenCalledTimes(1));
    });
});

describe("useProjectExport", () => {
    it("writes a json file when the export returns an object payload", async () => {
        const payload = { id: 1, name: "Project" };
        const dispatch = vi.fn().mockResolvedValue({ payload });
        vi.spyOn(reduxHook, "useAppDispatch").mockReturnValue(
            dispatch as unknown as ReturnType<typeof reduxHook.useAppDispatch>
        );
        const jsonSpy = vi.spyOn(exportUtils, "exportAsJsonFile").mockImplementation(() => undefined);
        const { result } = renderHook(() => useProjectExport(), { wrapper });

        await result.current.exportProject({ id: 1, name: "My Project" });

        expect(jsonSpy).toHaveBeenCalledWith("My Project.threatsea.json", payload);
    });

    it("does not write a file when the export returns no payload", async () => {
        const dispatch = vi.fn().mockResolvedValue({ payload: undefined });
        vi.spyOn(reduxHook, "useAppDispatch").mockReturnValue(
            dispatch as unknown as ReturnType<typeof reduxHook.useAppDispatch>
        );
        const jsonSpy = vi.spyOn(exportUtils, "exportAsJsonFile").mockImplementation(() => undefined);
        const { result } = renderHook(() => useProjectExport(), { wrapper });

        await result.current.exportProject({ id: 1, name: "My Project" });

        expect(jsonSpy).not.toHaveBeenCalled();
    });

    it("puts the translated message with the log id into the error state when the project is inconsistent", async () => {
        const store = createStore();
        vi.spyOn(ExportsApi, "exportProject").mockRejectedValue(
            Object.assign(new Error("ProjectExport: Project cannot be exported"), {
                status: 422,
                code: "EPROJECTEXPORT",
                logId: "0f6c7d1e-4a8b-4c3d-9e2f-1a2b3c4d5e6f",
            })
        );
        const jsonSpy = vi.spyOn(exportUtils, "exportAsJsonFile").mockImplementation(() => undefined);
        const storeWrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}>
                <I18nextProvider i18n={translationUtil}>{children}</I18nextProvider>
            </Provider>
        );
        const { result } = renderHook(() => useProjectExport(), { wrapper: storeWrapper });

        await result.current.exportProject({ id: 1, name: "My Project" });

        expect(jsonSpy).not.toHaveBeenCalled();
        expect(store.getState().error.message).toBe(
            "This project contains inconsistent data and cannot be exported. Please contact your administrator. (Error ID: 0f6c7d1e-4a8b-4c3d-9e2f-1a2b3c4d5e6f)"
        );
    });
});
