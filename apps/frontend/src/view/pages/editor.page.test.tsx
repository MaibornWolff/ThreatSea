import { useEffect, useImperativeHandle, type Ref } from "react";
import { screen, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Stage as KonvaStage } from "konva/lib/Stage";
import type { KonvaEventObject } from "konva/lib/Node";
import { Route, Routes } from "react-router";
import { EditorPage } from "./editor.page";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { createAsset } from "#test-utils/builders.ts";
import { mockUseConfirm, mockUseAlert, mockUseEditor, mockUseAssets } from "#test-utils/mock-hooks.ts";
import type { useEditor } from "#application/hooks/use-editor.hook.ts";
import { EditorSidebar } from "#view/components/editor-components/editor-sidebar.component.tsx";
import { EditorStage } from "#view/components/editor-components/editor-stage.component.tsx";
import { EditorActions } from "#application/actions/editor.actions.ts";
import { SystemComponent } from "#view/components/editor-components/system-component.component.tsx";
import { ConnectionEditHandles } from "#view/components/editor-components/connection-edit-handles.component.tsx";
import { USER_ROLES } from "#api/types/user-roles.types.ts";
import systemReducer from "#application/reducers/system.reducer.ts";
import editorReducer from "#application/reducers/editor.reducer.ts";
import type { RootState } from "#application/store.ts";
import { editCommit, useDebouncedEdit } from "#view/components/editor-components/contexts/PendingEditsContext.tsx";

// --- Hook spies ---
//
// Installed per test rather than once at module load. These are `vi.spyOn`
// instances on shared hook modules, and `restoreMocks: true` tears them down
// after every test — a module-level install would only survive the first one.

let editorSpy: ReturnType<typeof mockUseEditor>;

beforeEach(() => {
    editorSpy = mockUseEditor();
    mockUseAssets();
    mockUseConfirm();
    mockUseAlert();
});

// --- Child component mocks (isolate page from canvas/sidebar internals) ---

vi.mock("../components/create-page.component", () => ({
    CreatePage: (_Header: unknown, Body: unknown) => Body,
}));

vi.mock("../components/header-utility-controls.component", () => ({
    HeaderUtilityControls: () => null,
}));

vi.mock("../components/editor-components/editor-sidebar.component", () => ({
    EditorSidebar: vi.fn(({ sidebarRef }: { sidebarRef?: React.RefObject<HTMLDivElement | null> }) => (
        <div data-testid="editor-sidebar" ref={sidebarRef} />
    )),
}));

// A test can set this to give the page a Konva stage stand-in (e.g. for the pointer position on a click).
let stageStandIn: Partial<KonvaStage> | null = null;

vi.mock("../components/editor-components/editor-stage.component", () => ({
    EditorStage: vi.fn(({ children, ref }: { children: React.ReactNode; ref?: Ref<KonvaStage> }) => {
        useImperativeHandle(ref, () => stageStandIn as KonvaStage);
        return <div data-testid="editor-stage">{children}</div>;
    }),
}));

vi.mock("../components/editor-components/system-component.component", () => ({
    SystemComponent: vi.fn(() => null),
}));

vi.mock("../components/editor-components/connection-edit-handles.component", () => ({
    ConnectionEditHandles: vi.fn(() => null),
}));

vi.mock("../components/editor-components/system-component-connection.component", () => ({
    SystemComponentConnection: () => null,
}));

vi.mock("../components/editor-components/connection-preview.component", () => ({
    ConnectionPreview: () => null,
}));

vi.mock("../components/editor-components/editor-communication-interface-context-menu.component", () => ({
    CommunicationContextMenu: () => null,
}));

vi.mock("../dialogs/add-communication-interface.dialog", () => ({
    default: () => null,
}));

vi.mock("./asset-dialog.page", () => ({
    default: () => <div data-testid="asset-dialog-page" />,
}));

vi.mock("./component-dialog.page", () => ({
    default: () => <div data-testid="component-dialog-page" />,
}));

vi.mock("../components/editor-components/contexts/LineDrawingProvider", () => ({
    LineDrawingProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../components/page.component", () => ({
    Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

// --- Helpers ---

/**
 * Returns the mock object from the last useEditor() call (populated after render).
 * Since mockImplementation creates fresh vi.fn() per call and clearMocks: true
 * resets spy results between tests, each test gets independent fn instances.
 */
const getEditorMock = () => {
    const { results } = editorSpy.mock;
    return results[results.length - 1]!.value as ReturnType<typeof useEditor>;
};

const getStageProps = () => {
    const calls = vi.mocked(EditorStage).mock.calls;
    return calls[calls.length - 1]![0];
};

const getSidebarProps = () => {
    const calls = vi.mocked(EditorSidebar).mock.calls;
    return calls[calls.length - 1]![0];
};

interface RenderEditorPageOptions {
    initialEntries?: string[];
    role?: USER_ROLES;
    loadedProjectId?: number | null;
    editorState?: Partial<RootState["editor"]>;
}

const renderEditorPage = ({
    initialEntries = ["/projects/1/system"],
    role = USER_ROLES.EDITOR,
    loadedProjectId = null,
    editorState = {},
}: RenderEditorPageOptions = {}) => {
    return renderWithProviders(
        <Routes>
            <Route path="/projects/:projectId/system/*" element={<EditorPage />} />
        </Routes>,
        {
            initialEntries,
            preloadedState: {
                projects: { ids: [], entities: {}, current: { role } } as never,
                editor: { ...editorState, stageScale: 1, stagePosition: { x: 0, y: 0 } } as never,
                system: { ...systemReducer(undefined, { type: "@@INIT" }), loadedProjectId },
            },
        }
    );
};

// --- Tests ---

describe("EditorPage", () => {
    describe("sidebar handler orchestration", () => {
        describe("handlePointOfAttackLabelClick", () => {
            it("clears search and selects the point of attack", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handlePointOfAttackLabelClick("poa-1", "comp-1");
                });

                expect(mockEditor.setAssetSearchValue).toHaveBeenCalledWith("");
                expect(mockEditor.selectPointOfAttack).toHaveBeenCalledWith("poa-1");
            });

            it("with componentId: selects component, deselects connection/connectionPoint, opens sidebar", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handlePointOfAttackLabelClick("poa-1", "comp-1");
                });

                expect(mockEditor.deselectConnection).toHaveBeenCalledOnce();
                expect(mockEditor.deselectConnectionPoint).toHaveBeenCalledOnce();
                expect(mockEditor.selectComponent).toHaveBeenCalledWith("comp-1");
                expect(screen.getByTestId("editor-sidebar").style.right).toBe("40px");
            });

            it("without componentId: does not select a component", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handlePointOfAttackLabelClick("poa-1");
                });

                expect(mockEditor.selectComponent).not.toHaveBeenCalled();
                expect(screen.getByTestId("editor-sidebar").style.right).not.toBe("40px");
            });
        });

        describe("handleAssetNameClick", () => {
            it("navigates to the asset edit route", () => {
                renderEditorPage();
                const props = getSidebarProps();
                const asset = createAsset({ id: 5, name: "My Asset" });

                act(() => {
                    props.handleAssetNameClick(asset);
                });

                expect(screen.getByTestId("asset-dialog-page")).toBeInTheDocument();
            });
        });

        describe("handleAddAssetClick", () => {
            it("navigates to the asset create route", () => {
                renderEditorPage();
                const props = getSidebarProps();

                act(() => {
                    props.handleAddAssetClick();
                });

                expect(screen.getByTestId("asset-dialog-page")).toBeInTheDocument();
            });
        });

        describe("handleComponentBreadcrumbClick", () => {
            it("deselects the point of attack", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handleComponentBreadcrumbClick();
                });

                expect(mockEditor.deselectPointOfAttack).toHaveBeenCalledOnce();
            });
        });

        describe("handleSelectConnectedComponent", () => {
            it("clears search and deselects connection", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handleSelectConnectedComponent("comp-2", "ci-1");
                });

                expect(mockEditor.setAssetSearchValue).toHaveBeenCalledWith("");
                expect(mockEditor.deselectConnection).toHaveBeenCalledOnce();
            });

            it("with communicationInterfaceId: selects connectionPoint and POA, deselects component", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handleSelectConnectedComponent("comp-2", "ci-1");
                });

                expect(mockEditor.selectConnectionPoint).toHaveBeenCalledWith("ci-1");
                expect(mockEditor.selectPointOfAttack).toHaveBeenCalledWith("ci-1");
                expect(mockEditor.deselectComponent).toHaveBeenCalledOnce();
                expect(mockEditor.selectComponent).not.toHaveBeenCalled();
                expect(screen.getByTestId("editor-sidebar").style.right).toBe("40px");
            });

            it("without communicationInterfaceId: selects component, deselects POA/connectionPoint", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handleSelectConnectedComponent("comp-2");
                });

                expect(mockEditor.deselectPointOfAttack).toHaveBeenCalledOnce();
                expect(mockEditor.selectComponent).toHaveBeenCalledWith("comp-2");
                expect(mockEditor.deselectConnectionPoint).toHaveBeenCalledOnce();
                expect(mockEditor.selectConnectionPoint).not.toHaveBeenCalled();
                expect(screen.getByTestId("editor-sidebar").style.right).toBe("40px");
            });

            it("treats null communicationInterfaceId same as undefined", () => {
                renderEditorPage();
                const mockEditor = getEditorMock();
                const props = getSidebarProps();

                act(() => {
                    props.handleSelectConnectedComponent("comp-2", null);
                });

                expect(mockEditor.deselectPointOfAttack).toHaveBeenCalledOnce();
                expect(mockEditor.selectComponent).toHaveBeenCalledWith("comp-2");
                expect(mockEditor.deselectConnectionPoint).toHaveBeenCalledOnce();
            });
        });
    });

    describe("routing", () => {
        it("renders AssetDialogPage at assets/:assetId/edit", () => {
            renderEditorPage({ initialEntries: ["/projects/1/system/assets/5/edit"] });

            expect(screen.getByTestId("asset-dialog-page")).toBeInTheDocument();
        });
    });

    describe("ConnectionEditHandles overlay", () => {
        it("renders ConnectionEditHandles for the selected connection that has waypoints", () => {
            const connection = {
                id: "conn-1",
                name: "Test Connection",
                from: { id: "comp-1", anchor: "right" as const, type: 1, name: "Comp 1" },
                to: { id: "comp-2", anchor: "left" as const, type: 1, name: "Comp 2" },
                connectionPoints: [],
                connectionPointsMeta: [],
                waypoints: [0, 0, 100, 0, 100, 100],
                recalculate: false,
                projectId: 1,
                visible: true,
            };
            const component1 = {
                id: "comp-1",
                name: "Comp 1",
                x: 0,
                y: 0,
                type: 1,
                projectId: 1,
                pointsOfAttack: [],
                description: "",
            };
            const component2 = {
                id: "comp-2",
                name: "Comp 2",
                x: 200,
                y: 0,
                type: 1,
                projectId: 1,
                pointsOfAttack: [],
                description: "",
            };

            mockUseEditor({
                connections: [connection] as never,
                components: [component1, component2] as never,
                selectedConnectionId: "conn-1",
                connectionEdited: vi.fn() as never,
                resetConnectionRouting: vi.fn() as never,
            });

            renderEditorPage();

            const calls = vi.mocked(ConnectionEditHandles).mock.calls;
            expect(calls.length).toBeGreaterThan(0);
            expect(calls[calls.length - 1]![0]).toMatchObject({
                connectionId: "conn-1",
                waypoints: [0, 0, 100, 0, 100, 100],
                selected: true,
            });
        });

        it("renders ConnectionEditHandles for an unselected connection that has waypoints", () => {
            const connection = {
                id: "conn-1",
                name: "Test Connection",
                from: { id: "comp-1", anchor: "right" as const, type: 1, name: "Comp 1" },
                to: { id: "comp-2", anchor: "left" as const, type: 1, name: "Comp 2" },
                connectionPoints: [],
                connectionPointsMeta: [],
                waypoints: [0, 0, 100, 0, 100, 100],
                recalculate: false,
                projectId: 1,
                visible: true,
            };
            const component1 = {
                id: "comp-1",
                name: "Comp 1",
                x: 0,
                y: 0,
                type: 1,
                projectId: 1,
                pointsOfAttack: [],
                description: "",
            };
            const component2 = {
                id: "comp-2",
                name: "Comp 2",
                x: 200,
                y: 0,
                type: 1,
                projectId: 1,
                pointsOfAttack: [],
                description: "",
            };

            mockUseEditor({
                connections: [connection] as never,
                components: [component1, component2] as never,
                selectedConnectionId: null,
                connectionEdited: vi.fn() as never,
                resetConnectionRouting: vi.fn() as never,
            });

            renderEditorPage();

            const calls = vi.mocked(ConnectionEditHandles).mock.calls;
            expect(calls.length).toBeGreaterThan(0);
            expect(calls[calls.length - 1]![0]).toMatchObject({
                connectionId: "conn-1",
                selected: false,
            });
        });

        it("does not render ConnectionEditHandles for a viewer", () => {
            const connection = {
                id: "conn-1",
                name: "Test Connection",
                from: { id: "comp-1", anchor: "right" as const, type: 1, name: "Comp 1" },
                to: { id: "comp-2", anchor: "left" as const, type: 1, name: "Comp 2" },
                connectionPoints: [],
                connectionPointsMeta: [],
                waypoints: [0, 0, 100, 0, 100, 100],
                recalculate: false,
                projectId: 1,
                visible: true,
            };
            const component1 = {
                id: "comp-1",
                name: "Comp 1",
                x: 0,
                y: 0,
                type: 1,
                projectId: 1,
                pointsOfAttack: [],
                description: "",
            };
            const component2 = {
                id: "comp-2",
                name: "Comp 2",
                x: 200,
                y: 0,
                type: 1,
                projectId: 1,
                pointsOfAttack: [],
                description: "",
            };

            mockUseEditor({
                connections: [connection] as never,
                components: [component1, component2] as never,
                selectedConnectionId: "conn-1",
                connectionEdited: vi.fn() as never,
                resetConnectionRouting: vi.fn() as never,
            });

            renderEditorPage({ role: USER_ROLES.VIEWER });

            expect(vi.mocked(ConnectionEditHandles)).not.toHaveBeenCalled();
        });
    });

    describe("handleComponentDragEnd", () => {
        it("calls updateConnectionsOfComponent with the component ID", () => {
            const component = {
                id: "comp-abc",
                name: "My Component",
                x: 10,
                y: 10,
                type: 1,
                projectId: 1,
                pointsOfAttack: [],
                description: "",
            };
            const updateConnectionsOfComponent = vi.fn();

            mockUseEditor({
                components: [component] as never,
                connections: [] as never,
                updateConnectionsOfComponent,
                connectionEdited: vi.fn() as never,
                resetConnectionRouting: vi.fn() as never,
            });

            renderEditorPage();

            // Find the onDragEnd prop passed to the SystemComponent for comp-abc
            const systemComponentCalls = vi.mocked(SystemComponent).mock.calls;
            const compCall = systemComponentCalls.find((call) => call[0].id === "comp-abc");
            expect(compCall).toBeDefined();

            const onDragEnd = compCall![0].onDragEnd as (e: unknown) => void;
            act(() => {
                onDragEnd({ evt: undefined } as never);
            });

            expect(updateConnectionsOfComponent).toHaveBeenCalledWith("comp-abc");
        });
    });

    describe("component placement", () => {
        afterEach(() => {
            stageStandIn = null;
        });

        it("adds one component when a type is picked in the toolbar and then in a still open context menu", async () => {
            const user = userEvent.setup();
            stageStandIn = {
                getRelativePointerPosition: () => ({ x: 500, y: 500 }),
                x: () => 0,
                y: () => 0,
                scale: () => ({ x: 1, y: 1 }),
            } as Partial<KonvaStage>;
            const addComponent = vi.fn();
            mockUseEditor({ addComponent });
            const { store } = renderEditorPage({
                loadedProjectId: 1,
                editorState: editorReducer(undefined, { type: "@@INIT" }),
            });

            // Right-click on the canvas opens the context menu.
            act(() => {
                store.dispatch(EditorActions.setOpenContextMenu(true));
                getStageProps().onContextMenuOpen();
            });

            // Picking a type in the toolbar closes the context menu.
            await user.click(screen.getByRole("button", { name: "Components" }));
            await user.click(within(screen.getByTestId("ComponentListItem0")).getByRole("button"));
            const pickedType = store.getState().editor.componentTypeToPlace;
            expect(pickedType).not.toBeNull();
            expect(store.getState().editor.openContextMenu).toBe(false);

            // Picking a type in the context menu anyway leaves no placement pending.
            act(() => {
                getStageProps().onContextMenuAction(pickedType!, { x: 100, y: 100 });
            });
            expect(store.getState().editor.componentTypeToPlace).toBeNull();

            // So the next left click on the canvas adds nothing.
            act(() => {
                getStageProps().onClick?.({
                    evt: { button: 0, preventDefault: vi.fn() },
                } as unknown as KonvaEventObject<MouseEvent>);
            });
            expect(addComponent).toHaveBeenCalledOnce();
        });
    });

    describe("pending sidebar edits", () => {
        it("writes an edit the sidebar still has pending before the force-save on unmount", () => {
            const calls: string[] = [];
            const commitName = vi.fn((name: string) => calls.push(`commit ${name}`));
            const saveCurrentSystem = vi.fn(() => calls.push("save"));
            const originalSidebar = vi.mocked(EditorSidebar).getMockImplementation()!;
            vi.mocked(EditorSidebar).mockImplementation((props) => {
                const debouncedNameChange = useDebouncedEdit(editCommit(commitName));
                useEffect(() => {
                    debouncedNameChange("Browser");
                }, [debouncedNameChange]);
                return originalSidebar(props);
            });
            mockUseEditor({ saveCurrentSystem });

            const { unmount } = renderEditorPage({ loadedProjectId: 1 });
            unmount();
            vi.mocked(EditorSidebar).mockImplementation(originalSidebar);

            expect(calls).toEqual(["commit Browser", "save"]);
        });
    });

    describe("force-save on unmount", () => {
        it("saves when the route's project is the one loaded in the store", () => {
            const { unmount } = renderEditorPage({ loadedProjectId: 1 });
            const mockEditor = getEditorMock();

            unmount();

            expect(mockEditor.saveCurrentSystem).toHaveBeenCalledOnce();
        });

        it("does not save while another project's system is still in the store", () => {
            const { unmount } = renderEditorPage({ loadedProjectId: 2 });
            const mockEditor = getEditorMock();

            unmount();

            expect(mockEditor.saveCurrentSystem).not.toHaveBeenCalled();
        });

        it("does not save before any system has been loaded", () => {
            const { unmount } = renderEditorPage({ loadedProjectId: null });
            const mockEditor = getEditorMock();

            unmount();

            expect(mockEditor.saveCurrentSystem).not.toHaveBeenCalled();
        });
    });
});
