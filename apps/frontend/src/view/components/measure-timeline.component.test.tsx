import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MeasureSetToggle, TimelineData } from "#application/hooks/use-matrix.hook.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { MeasureTimeline } from "./measure-timeline.component";

const timelineAt = (sliderIndex: number): TimelineData => ({
    marks: [
        { value: -1, tooltipText: "Start", measureSetId: null },
        { value: 0, tooltipText: "Quarter 1", measureSetId: 1 },
        { value: 1, tooltipText: "Quarter 2", measureSetId: 2 },
    ],
    minValue: -1,
    maxValue: 1,
    sliderIndex,
});

const measureSets: MeasureSetToggle[] = [
    { id: 1, name: "Quarter 1", description: "", measureCount: 1, enabled: true },
    { id: 2, name: "Quarter 2", description: "Roll-out to all teams", measureCount: 4, enabled: false },
];

const renderTimeline = (timeline: TimelineData, toggles: MeasureSetToggle[] = measureSets, isExpanded = true) => {
    const onChange = vi.fn();
    const onToggleMeasureSet = vi.fn();
    const onChangeExpanded = vi.fn();
    const view = renderWithProviders(
        <MeasureTimeline
            timeline={timeline}
            measureSets={toggles}
            isExpanded={isExpanded}
            onChange={onChange}
            onToggleMeasureSet={onToggleMeasureSet}
            onChangeExpanded={onChangeExpanded}
        />
    );
    return { ...view, onChange, onToggleMeasureSet, onChangeExpanded };
};

/** jsdom has no layout; give every element a 100px wide box starting at 0 so a press maps to a mark. */
const giveElementsAWidthOf100 = () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 100,
        height: 2,
        top: 0,
        left: 0,
        right: 100,
        bottom: 2,
        x: 0,
        y: 0,
        toJSON: () => ({}),
    });
};

describe("MeasureTimeline", () => {
    it("rests the slider on the given index", () => {
        renderTimeline(timelineAt(0));

        expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "0");
    });

    it("spans from Start (-1) to the last measure set", () => {
        renderTimeline(timelineAt(-1));

        const slider = screen.getByRole("slider");
        expect(slider).toHaveAttribute("aria-valuemin", "-1");
        expect(slider).toHaveAttribute("aria-valuemax", "1");
    });

    it("shows the name of the current mark above the thumb", () => {
        renderTimeline(timelineAt(1));

        const thumb = screen.getByRole("slider").parentElement as HTMLElement;
        expect(within(thumb).getByText("Quarter 2")).toBeInTheDocument();
    });

    it("shows Start above the thumb when it rests on Start", () => {
        renderTimeline(timelineAt(-1));

        const thumb = screen.getByRole("slider").parentElement as HTMLElement;
        expect(within(thumb).getByText("Start")).toBeInTheDocument();
        expect(screen.getAllByText("Start")).toHaveLength(1);
    });

    it("reports the index of the mark the slider was moved to", () => {
        const { onChange } = renderTimeline(timelineAt(-1));

        fireEvent.change(screen.getByRole("slider"), { target: { value: "1" } });

        expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.anything(), 1);
    });

    it("reports -1 when the slider is moved back to Start", () => {
        const { onChange } = renderTimeline(timelineAt(1));

        fireEvent.change(screen.getByRole("slider"), { target: { value: "-1" } });

        expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.anything(), -1);
    });

    it("snaps to the nearest mark", () => {
        const { onChange } = renderTimeline(timelineAt(-1));

        // 0.4 is closer to the mark at 0 than to the one at 1.
        fireEvent.change(screen.getByRole("slider"), { target: { value: "0.4" } });

        expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.anything(), 0);
    });

    it("is controlled: the slider stays where the timeline says", () => {
        renderTimeline(timelineAt(-1));

        fireEvent.change(screen.getByRole("slider"), { target: { value: "1" } });

        expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "-1");
    });

    it("renders the slider test id on its container", () => {
        renderTimeline(timelineAt(0));

        expect(screen.getByTestId("risk-page_measure-timeline-slider")).toContainElement(screen.getByRole("slider"));
    });

    describe("measure set checkboxes", () => {
        it("has one checkbox per measure set, named with the set and its measure count", () => {
            renderTimeline(timelineAt(-1));

            expect(screen.getAllByRole("checkbox")).toHaveLength(2);
            expect(screen.getByRole("checkbox", { name: "Quarter 1 (1 measure)" })).toBeInTheDocument();
            expect(screen.getByRole("checkbox", { name: "Quarter 2 (4 measures)" })).toBeInTheDocument();
        });

        it("shows the name of the set as the visible label", () => {
            renderTimeline(timelineAt(-1));

            const toggles = screen.getAllByTestId("risk-page_measure-set-toggle");
            expect(toggles.map((toggle) => toggle.textContent)).toEqual(["Quarter 1", "Quarter 2"]);
        });

        it("checks the checkboxes of the enabled sets", () => {
            renderTimeline(timelineAt(-1));

            expect(screen.getByRole("checkbox", { name: "Quarter 1 (1 measure)" })).toBeChecked();
            expect(screen.getByRole("checkbox", { name: "Quarter 2 (4 measures)" })).not.toBeChecked();
        });

        it("has no checkbox for the Start mark", () => {
            const { container } = renderTimeline(timelineAt(-1));

            // Start is a mark but no measure set: only the two sets get a label below their mark.
            expect(container.querySelectorAll(".MuiSlider-mark")).toHaveLength(3);
            expect(container.querySelectorAll(".MuiSlider-markLabel")).toHaveLength(2);
        });

        it("places each checkbox below the mark of its set", () => {
            renderTimeline(timelineAt(-1));

            // Marks -1, 0 and 1 sit at 0%, 50% and 100% of the slider.
            const labelOf = (name: string) =>
                screen.getByRole("checkbox", { name }).closest<HTMLElement>(".MuiSlider-markLabel");

            expect(labelOf("Quarter 1 (1 measure)")?.style.left).toBe("50%");
            expect(labelOf("Quarter 2 (4 measures)")?.style.left).toBe("100%");
        });

        it("reports the id of the set whose checkbox was clicked", async () => {
            const user = userEvent.setup();
            const { onToggleMeasureSet } = renderTimeline(timelineAt(-1));

            await user.click(screen.getByRole("checkbox", { name: "Quarter 2 (4 measures)" }));

            expect(onToggleMeasureSet).toHaveBeenCalledExactlyOnceWith(2);
        });

        it("toggles when the visible name is clicked", async () => {
            const user = userEvent.setup();
            const { onToggleMeasureSet } = renderTimeline(timelineAt(-1));

            await user.click(screen.getByText("Quarter 1"));

            expect(onToggleMeasureSet).toHaveBeenCalledExactlyOnceWith(1);
        });

        it("is controlled: a checkbox stays as the toggles say", async () => {
            const user = userEvent.setup();
            renderTimeline(timelineAt(-1));

            await user.click(screen.getByRole("checkbox", { name: "Quarter 2 (4 measures)" }));

            expect(screen.getByRole("checkbox", { name: "Quarter 2 (4 measures)" })).not.toBeChecked();
        });

        it("shows the name and measure count in a tooltip", async () => {
            const user = userEvent.setup();
            renderTimeline(timelineAt(-1));

            await user.hover(screen.getByText("Quarter 2"));

            expect(await screen.findByRole("tooltip")).toHaveTextContent("Quarter 2 (4 measures)");
        });

        it("shows the description of the set in the tooltip", async () => {
            const user = userEvent.setup();
            renderTimeline(timelineAt(-1));

            await user.hover(screen.getByText("Quarter 2"));

            const tooltip = await screen.findByRole("tooltip");
            expect(within(tooltip).getByTestId("risk-page_measure-set-description")).toHaveTextContent(
                "Roll-out to all teams"
            );
        });

        it("shows no description line in the tooltip of a set without a description", async () => {
            const user = userEvent.setup();
            renderTimeline(timelineAt(-1));

            await user.hover(screen.getByText("Quarter 1"));

            const tooltip = await screen.findByRole("tooltip");
            expect(tooltip).toHaveTextContent("Quarter 1 (1 measure)");
            expect(within(tooltip).queryByTestId("risk-page_measure-set-description")).not.toBeInTheDocument();
        });

        it("moves the slider when it is pressed on the slider itself", () => {
            giveElementsAWidthOf100();
            const { onChange, container } = renderTimeline(timelineAt(-1));

            fireEvent.pointerDown(container.querySelector(".MuiSlider-rail") as HTMLElement, {
                button: 0,
                clientX: 100,
            });

            expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.anything(), 1);
        });

        it("does not move the slider when a checkbox is pressed", () => {
            giveElementsAWidthOf100();
            const { onChange, onToggleMeasureSet } = renderTimeline(timelineAt(-1));
            const checkbox = screen.getByRole("checkbox", { name: "Quarter 2 (4 measures)" });

            fireEvent.pointerDown(checkbox, { button: 0, clientX: 100 });
            fireEvent.click(checkbox);

            expect(onChange).not.toHaveBeenCalled();
            expect(onToggleMeasureSet).toHaveBeenCalledExactlyOnceWith(2);
        });

        it("does not move the slider when the name of a set is pressed", () => {
            giveElementsAWidthOf100();
            const { onChange } = renderTimeline(timelineAt(-1));

            fireEvent.pointerDown(screen.getByText("Quarter 2"), { button: 0, clientX: 100 });

            expect(onChange).not.toHaveBeenCalled();
        });
    });

    describe("expansion arrow", () => {
        it("offers to hide the checkboxes while they are shown", () => {
            renderTimeline(timelineAt(-1), measureSets, true);

            expect(screen.getByRole("button", { name: "Hide measure set checkboxes" })).toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Show measure set checkboxes" })).not.toBeInTheDocument();
        });

        it("offers to show the checkboxes while they are hidden", () => {
            renderTimeline(timelineAt(-1), measureSets, false);

            expect(screen.getByRole("button", { name: "Show measure set checkboxes" })).toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Hide measure set checkboxes" })).not.toBeInTheDocument();
        });

        it("reports false when it is clicked while the checkboxes are shown", async () => {
            const user = userEvent.setup();
            const { onChangeExpanded } = renderTimeline(timelineAt(-1), measureSets, true);

            await user.click(screen.getByRole("button", { name: "Hide measure set checkboxes" }));

            expect(onChangeExpanded).toHaveBeenCalledExactlyOnceWith(false);
        });

        it("reports true when it is clicked while the checkboxes are hidden", async () => {
            const user = userEvent.setup();
            const { onChangeExpanded } = renderTimeline(timelineAt(-1), measureSets, false);

            await user.click(screen.getByRole("button", { name: "Show measure set checkboxes" }));

            expect(onChangeExpanded).toHaveBeenCalledExactlyOnceWith(true);
        });

        it("sits to the right of the slider", () => {
            renderTimeline(timelineAt(-1));

            const slider = screen.getByRole("slider");
            const arrow = screen.getByRole("button", { name: "Hide measure set checkboxes" });
            expect(slider.compareDocumentPosition(arrow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it("is not there when the project has no measure sets", () => {
            renderTimeline({ marks: [], minValue: -1, maxValue: 0, sliderIndex: -1 }, []);

            expect(screen.queryByRole("button")).not.toBeInTheDocument();
        });
    });

    describe("hidden measure set checkboxes", () => {
        it("renders no checkbox", () => {
            renderTimeline(timelineAt(-1), measureSets, false);

            expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
            expect(screen.queryAllByTestId("risk-page_measure-set-toggle")).toHaveLength(0);
        });

        it("still shows the name of every set below its mark", () => {
            renderTimeline(timelineAt(-1), measureSets, false);

            const names = screen.getAllByTestId("risk-page_measure-set-name");
            expect(names.map((name) => name.textContent)).toEqual(["Quarter 1", "Quarter 2"]);
        });

        it("places each name below the mark of its set", () => {
            renderTimeline(timelineAt(-1), measureSets, false);

            // Marks -1, 0 and 1 sit at 0%, 50% and 100% of the slider.
            const labelOf = (name: string) => screen.getByText(name).closest<HTMLElement>(".MuiSlider-markLabel");

            expect(labelOf("Quarter 1")?.style.left).toBe("50%");
            expect(labelOf("Quarter 2")?.style.left).toBe("100%");
        });

        it("keeps every mark on the slider, but labels only the ones of the sets", () => {
            const { container } = renderTimeline(timelineAt(-1), measureSets, false);

            expect(container.querySelectorAll(".MuiSlider-mark")).toHaveLength(3);
            expect(container.querySelectorAll(".MuiSlider-markLabel")).toHaveLength(2);
        });

        it("shows the name and measure count in a tooltip", async () => {
            const user = userEvent.setup();
            renderTimeline(timelineAt(-1), measureSets, false);

            await user.hover(screen.getByText("Quarter 2"));

            expect(await screen.findByRole("tooltip")).toHaveTextContent("Quarter 2 (4 measures)");
        });

        it("shows the description of the set in the tooltip", async () => {
            const user = userEvent.setup();
            renderTimeline(timelineAt(-1), measureSets, false);

            await user.hover(screen.getByText("Quarter 2"));

            const tooltip = await screen.findByRole("tooltip");
            expect(within(tooltip).getByTestId("risk-page_measure-set-description")).toHaveTextContent(
                "Roll-out to all teams"
            );
        });

        it("shows no description line in the tooltip of a set without a description", async () => {
            const user = userEvent.setup();
            renderTimeline(timelineAt(-1), measureSets, false);

            await user.hover(screen.getByText("Quarter 1"));

            const tooltip = await screen.findByRole("tooltip");
            expect(tooltip).toHaveTextContent("Quarter 1 (1 measure)");
            expect(within(tooltip).queryByTestId("risk-page_measure-set-description")).not.toBeInTheDocument();
        });

        it("still shows the current mark above the thumb", () => {
            renderTimeline(timelineAt(1), measureSets, false);

            const thumb = screen.getByRole("slider").parentElement as HTMLElement;
            expect(within(thumb).getByText("Quarter 2")).toBeInTheDocument();
        });

        it("shows the checkboxes with the names again once expanded", () => {
            const { rerender } = renderTimeline(timelineAt(-1), measureSets, false);
            expect(screen.queryAllByRole("checkbox")).toHaveLength(0);

            rerender(
                <MeasureTimeline
                    timeline={timelineAt(-1)}
                    measureSets={measureSets}
                    isExpanded
                    onChange={vi.fn()}
                    onToggleMeasureSet={vi.fn()}
                    onChangeExpanded={vi.fn()}
                />
            );

            expect(screen.getAllByRole("checkbox")).toHaveLength(2);
            expect(screen.getAllByTestId("risk-page_measure-set-toggle").map((toggle) => toggle.textContent)).toEqual([
                "Quarter 1",
                "Quarter 2",
            ]);
            expect(screen.queryAllByTestId("risk-page_measure-set-name")).toHaveLength(0);
        });

        it("still reports the mark the slider was moved to", () => {
            const { onChange } = renderTimeline(timelineAt(-1), measureSets, false);

            fireEvent.change(screen.getByRole("slider"), { target: { value: "1" } });

            expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.anything(), 1);
        });
    });
});
