import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMeasureSet } from "#test-utils/builders.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { MeasureSetSelect } from "./measure-set-select.component";

const measureSets = [
    createMeasureSet({ id: 1, name: "Default", position: 0, isDefault: true }),
    createMeasureSet({ id: 2, name: "Quarter 1", position: 1 }),
    createMeasureSet({ id: 3, name: "Quarter 2", position: 2 }),
];

const renderSelect = (props: Partial<React.ComponentProps<typeof MeasureSetSelect>> = {}) => {
    const onChange = vi.fn();
    renderWithProviders(
        <MeasureSetSelect
            measureSets={measureSets}
            value={""}
            onChange={onChange}
            label="Measure set"
            data-testid="measure-set-select"
            {...props}
        />
    );
    return { onChange, user: userEvent.setup() };
};

/** The text MUI shows for the selected option, without its zero-width placeholder. */
const displayedValue = () => screen.getByRole("combobox").textContent?.replaceAll("\u200B", "");

describe("MeasureSetSelect", () => {
    it("labels the select", () => {
        renderSelect();

        expect(screen.getByRole("combobox", { name: "Measure set" })).toBeInTheDocument();
    });

    it("shows the name of the selected measure set", () => {
        renderSelect({ value: 2 });

        expect(displayedValue()).toBe("Quarter 1");
    });

    it("shows nothing while no measure set is selected", () => {
        renderSelect({ value: "" });

        expect(displayedValue()).toBe("");
    });

    it("shows nothing while the selected measure set is not loaded yet", () => {
        renderSelect({ measureSets: [], value: 2 });

        expect(displayedValue()).toBe("");
    });

    it("lists the measure sets in the given order", async () => {
        const { user } = renderSelect();

        await user.click(screen.getByRole("combobox"));

        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
            "Default",
            "Quarter 1",
            "Quarter 2",
        ]);
    });

    it("reports the id of the picked measure set as a number", async () => {
        const { onChange, user } = renderSelect({ value: 1 });

        await user.click(screen.getByRole("combobox"));
        await user.click(screen.getByRole("option", { name: "Quarter 2" }));

        expect(onChange).toHaveBeenCalledExactlyOnceWith(3);
    });

    it("shows the error message", () => {
        renderSelect({ errorMessage: "Measure set is required" });

        expect(screen.getByText("Measure set is required")).toBeInTheDocument();
    });

    it("cannot be opened while disabled", async () => {
        const { user } = renderSelect({ disabled: true });

        await user.click(screen.getByRole("combobox"));

        expect(screen.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
        expect(screen.queryByRole("option")).not.toBeInTheDocument();
    });
});
