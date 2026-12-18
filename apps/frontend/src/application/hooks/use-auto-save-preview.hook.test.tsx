import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import type { ReactNode } from "react";
import type { Layer as KonvaLayer } from "konva/lib/Layer";
import { useAutoSavePreview, type UseAutoSavePreviewArgs } from "./use-auto-save-preview.hook";
import { createStore } from "#application/store.ts";
import { EditorActions } from "#application/actions/editor.actions.ts";
import { USER_ROLES } from "#api/types/user-roles.types.ts";

const buildLayerMock = () => ({
    find: vi.fn(() => []),
    getClientRect: vi.fn(() => ({ x: 0, y: 0, width: 100, height: 100 })),
    toDataURL: vi.fn(() => "data:image/png;base64,abc"),
});

const buildArgs = (overrides: Partial<UseAutoSavePreviewArgs> = {}) => ({
    componentLayerRef: { current: buildLayerMock() as unknown as KonvaLayer },
    flushPendingEdits: vi.fn(),
    updateAutoSaveOnClick: vi.fn(),
    saveCurrentSystem: vi.fn(),
    autoSaveBlocked: vi.fn(),
    setAutoSaveStatus: vi.fn(),
    userRole: USER_ROLES.EDITOR,
    systemPending: false,
    isCurrentProjectLoaded: true,
    isAnyComponentInUse: false,
    systemHasImage: true,
    hasComponents: true,
    autoSaveStatus: "upToDate",
    blockAutoSave: false,
    makeScreenshot: false,
    ...overrides,
});

const renderUseAutoSavePreview = <P extends UseAutoSavePreviewArgs>(initialProps: P) => {
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
    return renderHook((props: P) => useAutoSavePreview(props), { initialProps, wrapper });
};

describe("useAutoSavePreview", () => {
    beforeEach(() => {
        vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
            cb(0);
            return 0;
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("registers a click handler on mount and clears it on unmount", () => {
        const updateAutoSaveOnClick = vi.fn();

        const { unmount } = renderUseAutoSavePreview(buildArgs({ updateAutoSaveOnClick }));

        expect(updateAutoSaveOnClick).toHaveBeenCalledWith(expect.any(Function));

        unmount();

        expect(updateAutoSaveOnClick).toHaveBeenLastCalledWith(undefined);
    });

    it("force-saves on unmount with the captured screenshot reference", () => {
        const saveCurrentSystem = vi.fn();

        const { unmount } = renderUseAutoSavePreview(buildArgs({ saveCurrentSystem }));

        unmount();

        // No screenshot has been captured yet, so image is undefined — the
        // middleware then preserves the backend image.
        expect(saveCurrentSystem).toHaveBeenCalledWith({ image: undefined });
    });

    it("flushes pending edits before force-saving on unmount", () => {
        const storeContents: string[] = [];
        const savedContents: string[][] = [];
        const flushPendingEdits = vi.fn(() => storeContents.push("pending edit"));
        const saveCurrentSystem = vi.fn(() => savedContents.push([...storeContents]));

        const { unmount } = renderUseAutoSavePreview(buildArgs({ flushPendingEdits, saveCurrentSystem }));

        unmount();

        expect(savedContents).toEqual([["pending edit"]]);
    });

    it("flushes pending edits before saving from the click handler", () => {
        const storeContents: string[] = [];
        const savedContents: string[][] = [];
        const flushPendingEdits = vi.fn(() => storeContents.push("pending edit"));
        const saveCurrentSystem = vi.fn(() => savedContents.push([...storeContents]));
        const updateAutoSaveOnClick = vi.fn();

        renderUseAutoSavePreview(buildArgs({ flushPendingEdits, saveCurrentSystem, updateAutoSaveOnClick }));
        const saveOnClick = updateAutoSaveOnClick.mock.calls[0]![0] as () => void;

        act(() => {
            saveOnClick();
        });

        expect(savedContents).toEqual([["pending edit"]]);
    });

    it("does not force-save on unmount when the user is a viewer", () => {
        const saveCurrentSystem = vi.fn();

        const { unmount } = renderUseAutoSavePreview(buildArgs({ saveCurrentSystem, userRole: USER_ROLES.VIEWER }));

        unmount();

        expect(saveCurrentSystem).not.toHaveBeenCalled();
    });

    it("does not force-save on unmount before the current project's system has been hydrated", () => {
        const saveCurrentSystem = vi.fn();

        const { unmount } = renderUseAutoSavePreview(buildArgs({ saveCurrentSystem, isCurrentProjectLoaded: false }));

        unmount();

        expect(saveCurrentSystem).not.toHaveBeenCalled();
    });

    describe("timed saves and captures", () => {
        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.runOnlyPendingTimers();
            vi.useRealTimers();
        });

        it("schedules a save 1 second after blockAutoSave becomes true", () => {
            const saveCurrentSystem = vi.fn();
            const autoSaveBlocked = vi.fn();

            const { rerender } = renderUseAutoSavePreview(
                buildArgs({ saveCurrentSystem, autoSaveBlocked, blockAutoSave: false })
            );

            rerender(buildArgs({ saveCurrentSystem, autoSaveBlocked, blockAutoSave: true }));

            expect(autoSaveBlocked).toHaveBeenCalledOnce();
            expect(saveCurrentSystem).not.toHaveBeenCalled();

            act(() => {
                vi.advanceTimersByTime(1000);
            });

            expect(saveCurrentSystem).toHaveBeenCalled();
        });

        it("captures a screenshot when makeScreenshot toggles after the first mount", () => {
            const layer = buildLayerMock();
            const componentLayerRef = { current: layer as unknown as KonvaLayer };

            const { rerender } = renderUseAutoSavePreview(buildArgs({ componentLayerRef, makeScreenshot: false }));

            // First mount must not trigger a capture (icons aren't loaded yet).
            act(() => {
                vi.advanceTimersByTime(200);
            });
            expect(layer.toDataURL).not.toHaveBeenCalled();

            rerender(buildArgs({ componentLayerRef, makeScreenshot: true }));

            act(() => {
                vi.advanceTimersByTime(150);
            });

            expect(layer.toDataURL).toHaveBeenCalledOnce();
        });
    });

    it("downloadSystemView captures a fresh image and downloads it", async () => {
        const layer = buildLayerMock();
        const componentLayerRef = { current: layer as unknown as KonvaLayer };

        const link = document.createElement("a");
        const clickSpy = vi.spyOn(link, "click").mockReturnValue(undefined);
        const createElementSpy = vi.spyOn(document, "createElement").mockReturnValue(link);

        const { result } = renderUseAutoSavePreview(buildArgs({ componentLayerRef }));

        await act(async () => {
            await result.current.downloadSystemView();
        });

        expect(layer.toDataURL).toHaveBeenCalled();
        expect(createElementSpy).toHaveBeenCalledWith("a");
        expect(link.href).toBe("data:image/png;base64,abc");
        expect(link.download).toBe("systemView.png");
        expect(clickSpy).toHaveBeenCalledOnce();

        createElementSpy.mockRestore();
    });

    it("downloadSystemView does not click a link when capture produces no image", async () => {
        const layer = {
            ...buildLayerMock(),
            toDataURL: vi.fn(() => "data:,"),
        };
        const componentLayerRef = { current: layer as unknown as KonvaLayer };

        const link = document.createElement("a");
        const clickSpy = vi.spyOn(link, "click").mockReturnValue(undefined);
        const createElementSpy = vi.spyOn(document, "createElement").mockReturnValue(link);

        const { result } = renderUseAutoSavePreview(buildArgs({ componentLayerRef }));

        await act(async () => {
            await result.current.downloadSystemView();
        });

        expect(layer.toDataURL).toHaveBeenCalled();
        expect(clickSpy).not.toHaveBeenCalled();

        createElementSpy.mockRestore();
    });

    it("downloadSystemView rejects when toDataURL throws and still clears capturing state", async () => {
        const captureError = new Error("tainted canvas");
        const layer = {
            ...buildLayerMock(),
            toDataURL: vi.fn(() => {
                throw captureError;
            }),
        };
        const componentLayerRef = { current: layer as unknown as KonvaLayer };
        const setIsCapturingSpy = vi.spyOn(EditorActions, "setIsCapturing");

        const { result } = renderUseAutoSavePreview(buildArgs({ componentLayerRef }));

        await expect(result.current.downloadSystemView()).rejects.toBe(captureError);

        expect(layer.toDataURL).toHaveBeenCalled();
        expect(setIsCapturingSpy).toHaveBeenCalledWith(true);
        expect(setIsCapturingSpy).toHaveBeenCalledWith(false);

        setIsCapturingSpy.mockRestore();
    });

    describe("capturing a missing system image", () => {
        it("saves once with a captured image when the loaded system has none", async () => {
            const saveCurrentSystem = vi.fn();
            const layer = buildLayerMock();
            const componentLayerRef = { current: layer as unknown as KonvaLayer };

            const { rerender } = renderUseAutoSavePreview(
                buildArgs({ saveCurrentSystem, componentLayerRef, systemHasImage: false })
            );

            await waitFor(() => expect(saveCurrentSystem).toHaveBeenCalledWith({ image: "data:image/png;base64,abc" }));

            rerender(buildArgs({ saveCurrentSystem, componentLayerRef, systemHasImage: false, makeScreenshot: false }));
            rerender(buildArgs({ saveCurrentSystem, componentLayerRef, systemHasImage: true }));
            await new Promise((resolve) => setTimeout(resolve, 50));

            expect(saveCurrentSystem).toHaveBeenCalledOnce();
            expect(layer.toDataURL).toHaveBeenCalledOnce();
        });

        it("does not capture when the system already has an image", async () => {
            const saveCurrentSystem = vi.fn();
            const layer = buildLayerMock();
            const componentLayerRef = { current: layer as unknown as KonvaLayer };

            renderUseAutoSavePreview(buildArgs({ saveCurrentSystem, componentLayerRef, systemHasImage: true }));
            await new Promise((resolve) => setTimeout(resolve, 50));

            expect(layer.toDataURL).not.toHaveBeenCalled();
            expect(saveCurrentSystem).not.toHaveBeenCalled();
        });

        it("does not capture for viewers", async () => {
            const saveCurrentSystem = vi.fn();
            const layer = buildLayerMock();
            const componentLayerRef = { current: layer as unknown as KonvaLayer };

            renderUseAutoSavePreview(
                buildArgs({ saveCurrentSystem, componentLayerRef, systemHasImage: false, userRole: USER_ROLES.VIEWER })
            );
            await new Promise((resolve) => setTimeout(resolve, 50));

            expect(layer.toDataURL).not.toHaveBeenCalled();
            expect(saveCurrentSystem).not.toHaveBeenCalled();
        });

        it("does not capture an empty system", async () => {
            const saveCurrentSystem = vi.fn();
            const layer = buildLayerMock();
            const componentLayerRef = { current: layer as unknown as KonvaLayer };

            renderUseAutoSavePreview(
                buildArgs({ saveCurrentSystem, componentLayerRef, systemHasImage: false, hasComponents: false })
            );
            await new Promise((resolve) => setTimeout(resolve, 50));

            expect(layer.toDataURL).not.toHaveBeenCalled();
            expect(saveCurrentSystem).not.toHaveBeenCalled();
        });

        it("waits until the project's system is loaded", async () => {
            const saveCurrentSystem = vi.fn();
            const componentLayerRef = { current: buildLayerMock() as unknown as KonvaLayer };

            const { rerender } = renderUseAutoSavePreview(
                buildArgs({
                    saveCurrentSystem,
                    componentLayerRef,
                    systemHasImage: false,
                    isCurrentProjectLoaded: false,
                })
            );
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(saveCurrentSystem).not.toHaveBeenCalled();

            rerender(buildArgs({ saveCurrentSystem, componentLayerRef, systemHasImage: false }));

            await waitFor(() => expect(saveCurrentSystem).toHaveBeenCalledOnce());
        });
    });
});
