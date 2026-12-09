import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { createMeasureSet, createReportMilestone } from "#test-utils/builders.ts";
import { translationUtil } from "#utils/translations.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { RiskMatrixSettingsColumn } from "./risk-matrix-settings-column.component";

type RiskMatrixSettingsColumnProps = ComponentProps<typeof RiskMatrixSettingsColumn>;

const earlySet = createMeasureSet({ id: 100, name: "Early", position: 0 });
const middleSet = createMeasureSet({ id: 101, name: "Middle", position: 1 });
const lateSet = createMeasureSet({ id: 102, name: "Late", position: 2 });

const defaultProps: RiskMatrixSettingsColumnProps = {
    milestones: null,
    onChangeMilestone: vi.fn(),
    measureSets: [earlySet, middleSet, lateSet],
    fromMeasureSetId: null,
    untilMeasureSetId: null,
    fromPosition: null,
    untilPosition: null,
    onChangeFromMeasureSetId: vi.fn(),
    onChangeUntilMeasureSetId: vi.fn(),
};

const renderColumn = (props: Partial<RiskMatrixSettingsColumnProps> = {}) =>
    renderWithProviders(<RiskMatrixSettingsColumn {...defaultProps} {...props} />);

const fromSelect = () => screen.getByRole("combobox", { name: /^From/ });
const untilSelect = () => screen.getByRole("combobox", { name: /^Until/ });

const openedOptions = () => within(screen.getByRole("listbox")).getAllByRole("option");

describe("RiskMatrixSettingsColumn", () => {
    it("renders the risk-matrix and measure-set range headings", () => {
        renderColumn();
        expect(screen.getByText("Risk Matrix for Milestones")).toBeInTheDocument();
        expect(screen.getByText("Measure sets")).toBeInTheDocument();
    });

    it("labels the measure-set range heading in German", () => {
        const translateGerman = translationUtil.getFixedT("de", "reportPage");
        expect(translateGerman("measureSetRange")).toBe("Maßnahmensets");
    });

    it("renders one switch per milestone, labelled by its measure set name", () => {
        const milestones = [
            createReportMilestone({ measureSetId: 100, measureSetName: "Early" }),
            createReportMilestone({ measureSetId: 102, measureSetName: "Late" }),
        ];
        renderColumn({ milestones });

        expect(screen.getByLabelText("Early")).toBeInTheDocument();
        expect(screen.getByLabelText("Late")).toBeInTheDocument();
    });

    it("reflects each milestone's active state", () => {
        const milestones = [
            createReportMilestone({ measureSetId: 100, measureSetName: "Early", active: true }),
            createReportMilestone({ measureSetId: 102, measureSetName: "Late", active: false }),
        ];
        renderColumn({ milestones });

        expect(screen.getByLabelText("Early")).toBeChecked();
        expect(screen.getByLabelText("Late")).not.toBeChecked();
    });

    it("calls onChangeMilestone with the milestone and its new checked value", async () => {
        const onChangeMilestone = vi.fn();
        const milestone = createReportMilestone({ measureSetId: 100, measureSetName: "Early", active: false });
        renderColumn({ milestones: [milestone], onChangeMilestone });

        await userEvent.click(screen.getByLabelText("Early"));

        expect(onChangeMilestone).toHaveBeenCalledTimes(1);
        expect(onChangeMilestone).toHaveBeenCalledWith(milestone, true);
    });

    it("renders no milestone switches when milestones is null", () => {
        renderColumn({ milestones: null });
        expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });

    it("renders no milestone switches when milestones is empty", () => {
        renderColumn({ milestones: [] });
        expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });

    describe("from/until selectors", () => {
        it("show no limit while no measure set is selected", () => {
            renderColumn();

            expect(fromSelect()).toHaveTextContent("No limit");
            expect(untilSelect()).toHaveTextContent("No limit");
        });

        it("show the names of the selected measure sets", () => {
            renderColumn({ fromMeasureSetId: 100, untilMeasureSetId: 102 });

            expect(fromSelect()).toHaveTextContent("Early");
            expect(untilSelect()).toHaveTextContent("Late");
        });

        it("offer no limit and every measure set in set order", async () => {
            renderColumn();

            await userEvent.click(fromSelect());

            expect(openedOptions().map((option) => option.textContent)).toEqual([
                "No limit",
                "Early",
                "Middle",
                "Late",
            ]);
        });

        it("calls onChangeFromMeasureSetId with the id of the chosen measure set", async () => {
            const onChangeFromMeasureSetId = vi.fn();
            renderColumn({ onChangeFromMeasureSetId });

            await userEvent.click(fromSelect());
            await userEvent.click(screen.getByRole("option", { name: "Middle" }));

            expect(onChangeFromMeasureSetId).toHaveBeenCalledTimes(1);
            expect(onChangeFromMeasureSetId).toHaveBeenCalledWith(101);
        });

        it("calls onChangeUntilMeasureSetId with the id of the chosen measure set", async () => {
            const onChangeUntilMeasureSetId = vi.fn();
            renderColumn({ onChangeUntilMeasureSetId });

            await userEvent.click(untilSelect());
            await userEvent.click(screen.getByRole("option", { name: "Late" }));

            expect(onChangeUntilMeasureSetId).toHaveBeenCalledTimes(1);
            expect(onChangeUntilMeasureSetId).toHaveBeenCalledWith(102);
        });

        it("calls the change handler with null when the limit is removed", async () => {
            const onChangeFromMeasureSetId = vi.fn();
            renderColumn({ fromMeasureSetId: 100, onChangeFromMeasureSetId });

            await userEvent.click(fromSelect());
            await userEvent.click(screen.getByRole("option", { name: "No limit" }));

            expect(onChangeFromMeasureSetId).toHaveBeenCalledWith(null);
        });

        it("prevents an inverted range by disabling from-sets after the until set", async () => {
            renderColumn({ untilMeasureSetId: 101, untilPosition: 1 });

            await userEvent.click(fromSelect());

            expect(screen.getByRole("option", { name: "Early" })).not.toHaveAttribute("aria-disabled", "true");
            expect(screen.getByRole("option", { name: "Middle" })).not.toHaveAttribute("aria-disabled", "true");
            expect(screen.getByRole("option", { name: "Late" })).toHaveAttribute("aria-disabled", "true");
        });

        it("prevents an inverted range by disabling until-sets before the from set", async () => {
            renderColumn({ fromMeasureSetId: 101, fromPosition: 1 });

            await userEvent.click(untilSelect());

            expect(screen.getByRole("option", { name: "Early" })).toHaveAttribute("aria-disabled", "true");
            expect(screen.getByRole("option", { name: "Middle" })).not.toHaveAttribute("aria-disabled", "true");
            expect(screen.getByRole("option", { name: "Late" })).not.toHaveAttribute("aria-disabled", "true");
        });

        it("keeps the no-limit option selectable when the other bound is set", async () => {
            renderColumn({ fromMeasureSetId: 101, untilMeasureSetId: 101, fromPosition: 1, untilPosition: 1 });

            await userEvent.click(untilSelect());

            expect(screen.getByRole("option", { name: "No limit" })).not.toHaveAttribute("aria-disabled", "true");
        });
    });
});
