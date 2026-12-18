import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorToolbar, type EditorToolbarProps } from "./editor-toolbar.component";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { DEFAULT_ANNOTATION_COLOR } from "#view/colors/annotation.colors.ts";
import type { AnnotationType } from "#api/types/system.types.ts";
import { EditorActions } from "#application/actions/editor.actions.ts";
import type { EditorComponentType } from "#application/adapters/editor-component-type.adapter.ts";

const setup = (overrides: Partial<EditorToolbarProps> = {}) => {
    const props = {
        onCenterEditor: vi.fn(),
        onDownloadSystemView: vi.fn(),
        showAnnotationTools: true,
        annotationTool: null as AnnotationType | null,
        onSetAnnotationTool: vi.fn(),
        componentTypeToPlace: null as EditorComponentType | null,
        onSetComponentTypeToPlace: vi.fn(),
        annotationColor: DEFAULT_ANNOTATION_COLOR,
        onSetAnnotationColor: vi.fn(),
        ...overrides,
    };
    const { store } = renderWithProviders(<EditorToolbar {...props} />);
    return { ...props, store };
};

describe("EditorToolbar", () => {
    describe("always-visible buttons", () => {
        it("renders the center button and forwards clicks to onCenterEditor", async () => {
            const user = userEvent.setup();
            const onCenterEditor = vi.fn();
            setup({ onCenterEditor });

            await user.click(screen.getByRole("button", { name: "Center editor" }));

            expect(onCenterEditor).toHaveBeenCalledTimes(1);
        });

        it("renders the download button and forwards clicks to onDownloadSystemView", async () => {
            const user = userEvent.setup();
            const onDownloadSystemView = vi.fn();
            setup({ onDownloadSystemView });

            await user.click(screen.getByRole("button", { name: "Export System Image" }));

            expect(onDownloadSystemView).toHaveBeenCalledTimes(1);
        });
    });

    describe("backing panel", () => {
        it("renders an opaque panel behind the button column so canvas elements cannot show or be clicked through", () => {
            setup();

            expect(screen.getByTestId("editor-toolbar-backing-panel")).toBeInTheDocument();
        });

        it("contains the toolbar buttons so it sits behind them", () => {
            setup();
            const panel = screen.getByTestId("editor-toolbar-backing-panel");

            expect(panel).toContainElement(screen.getByRole("button", { name: "Center editor" }));
            expect(panel).toContainElement(screen.getByRole("button", { name: "Shapes" }));
        });
    });

    describe("annotation tools visibility", () => {
        it("hides the shapes button when showAnnotationTools is false", () => {
            setup({ showAnnotationTools: false });

            expect(screen.queryByRole("button", { name: "Shapes" })).not.toBeInTheDocument();
        });

        it("renders the shapes button when showAnnotationTools is true", () => {
            setup({ showAnnotationTools: true });

            expect(screen.getByRole("button", { name: "Shapes" })).toBeInTheDocument();
        });
    });

    describe("shapes popover", () => {
        it("opens the popover with the four shape buttons when shapes is clicked", async () => {
            const user = userEvent.setup();
            setup();

            await user.click(screen.getByRole("button", { name: "Shapes" }));

            for (const name of ["Rectangle", "Circle", "Line", "Arrow"]) {
                expect(screen.getByRole("button", { name })).toBeInTheDocument();
            }
        });

        it("calls onSetAnnotationTool with the selected tool when a tool button is clicked", async () => {
            const user = userEvent.setup();
            const onSetAnnotationTool = vi.fn();
            setup({ onSetAnnotationTool });

            await user.click(screen.getByRole("button", { name: "Shapes" }));
            await user.click(screen.getByRole("button", { name: "Rectangle" }));

            expect(onSetAnnotationTool).toHaveBeenCalledWith("rect");
        });

        it("renders the standalone Pencil button (outside the popover)", () => {
            setup();

            expect(screen.getByRole("button", { name: "Pencil" })).toBeInTheDocument();
        });

        it("renders the standalone Text button and toggles 'text' on click", async () => {
            const user = userEvent.setup();
            const onSetAnnotationTool = vi.fn();
            setup({ onSetAnnotationTool });

            const textButton = screen.getByRole("button", { name: "Text" });
            expect(textButton).toBeInTheDocument();

            await user.click(textButton);

            expect(onSetAnnotationTool).toHaveBeenCalledWith("text");
        });

        it("Pencil button reflects active state via aria-pressed", () => {
            setup({ annotationTool: "freehand" });

            expect(screen.getByRole("button", { name: "Pencil" })).toHaveAttribute("aria-pressed", "true");
            expect(screen.getByRole("button", { name: "Text" })).toHaveAttribute("aria-pressed", "false");
        });

        it("hides Pencil and Text buttons when showAnnotationTools is false", () => {
            setup({ showAnnotationTools: false });

            expect(screen.queryByRole("button", { name: "Pencil" })).not.toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Text" })).not.toBeInTheDocument();
        });

        it("calls onSetAnnotationTool with null when the active shape tool is clicked again (toggle off)", async () => {
            const user = userEvent.setup();
            const onSetAnnotationTool = vi.fn();
            setup({ annotationTool: "rect", onSetAnnotationTool });

            await user.click(screen.getByRole("button", { name: "Shapes" }));
            await user.click(screen.getByRole("button", { name: "Rectangle" }));

            expect(onSetAnnotationTool).toHaveBeenCalledWith(null);
        });

        it("marks the active tool with aria-pressed=true and inactive tools with aria-pressed=false", async () => {
            const user = userEvent.setup();
            setup({ annotationTool: "rect" });

            await user.click(screen.getByRole("button", { name: "Shapes" }));

            expect(screen.getByRole("button", { name: "Rectangle" })).toHaveAttribute("aria-pressed", "true");
            expect(screen.getByRole("button", { name: "Circle" })).toHaveAttribute("aria-pressed", "false");
        });

        it("marks the shapes button as pressed when a popover shape tool is active", () => {
            setup({ annotationTool: "rect" });

            expect(screen.getByRole("button", { name: "Shapes" })).toHaveAttribute("aria-pressed", "true");
        });

        it.each(["freehand", "text"] as const)(
            "does NOT mark the shapes button as pressed when %s is active",
            (tool) => {
                setup({ annotationTool: tool });

                expect(screen.getByRole("button", { name: "Shapes" })).toHaveAttribute("aria-pressed", "false");
            }
        );

        it("does NOT render the color picker inside the shapes popover", async () => {
            const user = userEvent.setup();
            setup();

            await user.click(screen.getByRole("button", { name: "Shapes" }));

            expect(screen.queryByRole("button", { name: DEFAULT_ANNOTATION_COLOR })).not.toBeInTheDocument();
        });

        it("closes the shapes popover when a shape tool is clicked", async () => {
            const user = userEvent.setup();
            setup();

            await user.click(screen.getByRole("button", { name: "Shapes" }));
            expect(screen.getByRole("button", { name: "Rectangle" })).toBeInTheDocument();

            await user.click(screen.getByRole("button", { name: "Rectangle" }));

            expect(screen.queryByRole("button", { name: "Rectangle" })).not.toBeInTheDocument();
        });
    });

    describe("components popover", () => {
        const customComponent: EditorComponentType = {
            id: 42,
            name: "Payment Gateway",
            pointsOfAttack: [],
            symbol: null,
            standardIcon: null,
            isStandard: false,
            projectId: null,
        };

        it("hides the components button when showAnnotationTools is false", () => {
            setup({ showAnnotationTools: false });

            expect(screen.queryByRole("button", { name: "Components" })).not.toBeInTheDocument();
        });

        it("lists the standard components when the components button is clicked", async () => {
            const user = userEvent.setup();
            setup();

            await user.click(screen.getByRole("button", { name: "Components" }));

            const popover = screen.getByRole("presentation");
            for (const name of ["Users", "Client", "Server", "Database"]) {
                expect(within(popover).getByText(name)).toBeInTheDocument();
            }
        });

        it("hands the chosen component type to onSetComponentTypeToPlace and closes the popover", async () => {
            const user = userEvent.setup();
            const onSetComponentTypeToPlace = vi.fn();
            setup({ onSetComponentTypeToPlace });

            await user.click(screen.getByRole("button", { name: "Components" }));
            await user.click(screen.getByText("Server"));

            expect(onSetComponentTypeToPlace).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Server" }));
            expect(screen.queryByRole("presentation")).not.toBeInTheDocument();
        });

        it("offers custom components once the custom section is expanded", async () => {
            const user = userEvent.setup();
            const onSetComponentTypeToPlace = vi.fn();
            const { store } = setup({ onSetComponentTypeToPlace });
            act(() => {
                store.dispatch(EditorActions.addComponentType(customComponent));
            });

            await user.click(screen.getByRole("button", { name: "Components" }));
            await user.click(screen.getByText("Custom"));
            await user.click(await screen.findByText("Payment Gateway"));

            expect(onSetComponentTypeToPlace).toHaveBeenLastCalledWith(
                expect.objectContaining({ id: 42, name: "Payment Gateway" })
            );
        });

        it.each(["freehand", "text", "rect"] as const)(
            "ends the active %s tool as soon as the components button is clicked",
            async (tool) => {
                const user = userEvent.setup();
                const onSetAnnotationTool = vi.fn();
                setup({ annotationTool: tool, onSetAnnotationTool });

                await user.click(screen.getByRole("button", { name: "Components" }));

                expect(onSetAnnotationTool).toHaveBeenCalledWith(null);
            }
        );

        it("cancels a pending placement when the components button is clicked", async () => {
            const user = userEvent.setup();
            const onSetComponentTypeToPlace = vi.fn();
            setup({ componentTypeToPlace: customComponent, onSetComponentTypeToPlace });

            await user.click(screen.getByRole("button", { name: "Components" }));

            expect(onSetComponentTypeToPlace).toHaveBeenCalledWith(null);
        });

        it("marks the components button as pressed only while a component is waiting to be placed", () => {
            setup({ componentTypeToPlace: customComponent });

            expect(screen.getByRole("button", { name: "Components" })).toHaveAttribute("aria-pressed", "true");
        });

        it("does not mark the components button as pressed without a pending placement", () => {
            setup({ componentTypeToPlace: null });

            expect(screen.getByRole("button", { name: "Components" })).toHaveAttribute("aria-pressed", "false");
        });
    });

    describe("tool options popper", () => {
        it("is hidden when no annotation tool is active", () => {
            setup({ annotationTool: null });

            expect(screen.queryByRole("button", { name: DEFAULT_ANNOTATION_COLOR })).not.toBeInTheDocument();
        });

        it.each(["rect", "circle", "line", "arrow", "freehand"] as const)(
            "shows the color picker when %s is the active tool",
            (tool) => {
                setup({ annotationTool: tool });

                expect(screen.getByRole("button", { name: DEFAULT_ANNOTATION_COLOR })).toBeInTheDocument();
            }
        );

        it("does NOT show the color picker when text is the active tool (text uses its own default; recolor via sidebar)", () => {
            setup({ annotationTool: "text" });

            expect(screen.queryByRole("button", { name: DEFAULT_ANNOTATION_COLOR })).not.toBeInTheDocument();
        });

        it("forwards a color preset click to onSetAnnotationColor", async () => {
            const user = userEvent.setup();
            const onSetAnnotationColor = vi.fn();
            setup({ annotationTool: "freehand", annotationColor: "#000000", onSetAnnotationColor });

            await user.click(screen.getByRole("button", { name: DEFAULT_ANNOTATION_COLOR }));

            expect(onSetAnnotationColor).toHaveBeenCalledWith(DEFAULT_ANNOTATION_COLOR);
        });

        it.each([["rect"], ["freehand"]] as const)(
            "hides the color picker while the shapes-list popover is open (%s active)",
            async (tool) => {
                const user = userEvent.setup();
                setup({ annotationTool: tool });

                expect(screen.getByRole("button", { name: DEFAULT_ANNOTATION_COLOR })).toBeInTheDocument();

                await user.click(screen.getByRole("button", { name: "Shapes" }));

                expect(screen.queryByRole("button", { name: DEFAULT_ANNOTATION_COLOR })).not.toBeInTheDocument();
                expect(screen.getByRole("button", { name: "Rectangle" })).toBeInTheDocument();
            }
        );

        it("deselects freehand when the active freehand button is clicked again", async () => {
            const user = userEvent.setup();
            const onSetAnnotationTool = vi.fn();
            setup({ annotationTool: "freehand", onSetAnnotationTool });

            await user.click(screen.getByRole("button", { name: "Pencil" }));

            expect(onSetAnnotationTool).toHaveBeenCalledWith(null);
        });
    });
});
