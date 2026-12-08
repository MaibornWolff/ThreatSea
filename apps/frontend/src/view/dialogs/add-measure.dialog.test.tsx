import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddMeasureDialog from "./add-measure.dialog";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import type { Measure } from "#api/types/measure.types.ts";
import { createMeasureSet, createProject } from "#test-utils/builders.ts";
import { mockUseAssets, mockUseDialog, mockUseMeasures, mockUseMeasureSets } from "#test-utils/mock-hooks.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";

const navigate = vi.fn();
vi.mock("react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("react-router")>();
    return { ...actual, useNavigate: () => navigate };
});

const defaultSet = createMeasureSet({ id: 1, name: "Default", position: 0, isDefault: true });
const quarterOne = createMeasureSet({ id: 2, name: "Quarter 1", position: 1 });
const quarterTwo = createMeasureSet({ id: 3, name: "Quarter 2", position: 2 });
const measureSets = [defaultSet, quarterOne, quarterTwo];

const project = createProject({ id: 1 });

interface SetupOptions {
    sets?: MeasureSet[];
    measure?: Partial<Measure>;
}

const renderDialog = ({ sets = measureSets, measure }: SetupOptions = {}) => {
    const loadMeasureSets = vi.fn();
    const confirmDialog = vi.fn();

    const mockHooks = (currentSets: MeasureSet[]) => {
        mockUseMeasureSets({
            items: currentSets,
            defaultMeasureSet: currentSets.find((measureSet) => measureSet.isDefault),
            loadMeasureSets,
        });
    };
    mockHooks(sets);
    mockUseMeasures();
    mockUseAssets();
    mockUseDialog({ confirmDialog });

    const { rerender } = renderWithProviders(<AddMeasureDialog project={project} measure={measure} open />);

    return {
        loadMeasureSets,
        confirmDialog,
        user: userEvent.setup(),
        /** Makes the hook return other sets, as after a load came back from the server. */
        updateSets: (updatedSets: MeasureSet[]) => {
            mockHooks(updatedSets);
            // A new element, as React skips re-rendering an element it has already rendered.
            rerender(<AddMeasureDialog project={project} measure={measure} open />);
        },
    };
};

/** The text MUI shows for the selected option, without its zero-width placeholder. */
const displayedSet = () => screen.getByRole("combobox").textContent?.replaceAll("\u200B", "");

describe("AddMeasureDialog — measure set", () => {
    beforeEach(() => {
        navigate.mockClear();
    });

    it("loads the measure sets of the project", () => {
        const { loadMeasureSets } = renderDialog();

        expect(loadMeasureSets).toHaveBeenCalled();
    });

    it("labels the select", () => {
        renderDialog();

        expect(screen.getByRole("combobox", { name: /^Measure set\b/ })).toBeInTheDocument();
    });

    it("lists the measure sets in the given order", async () => {
        const { user } = renderDialog();

        await user.click(screen.getByRole("combobox"));

        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
            "Default",
            "Quarter 1",
            "Quarter 2",
        ]);
    });

    describe("preselection", () => {
        it("starts a new measure in the default set", () => {
            renderDialog();

            expect(displayedSet()).toBe("Default");
        });

        it("starts a measure without a set in the default set, e.g. one taken over from the catalog", () => {
            renderDialog({ measure: { name: "Encrypt backups", catalogMeasureId: 7 } });

            expect(displayedSet()).toBe("Default");
        });

        it("starts in the renamed default set, wherever it sits in the order", () => {
            const renamedDefault = { ...defaultSet, name: "Baseline", position: 2 };
            renderDialog({ sets: [quarterOne, quarterTwo, renamedDefault] });

            expect(displayedSet()).toBe("Baseline");
        });

        it("keeps the set a measure already has, e.g. when duplicating it", () => {
            renderDialog({ measure: { name: "Copy of Encrypt backups", measureSetId: 3 } });

            expect(displayedSet()).toBe("Quarter 2");
        });

        it("preselects once the default set has loaded", () => {
            const { updateSets } = renderDialog({ sets: [] });
            expect(displayedSet()).toBe("");

            updateSets(measureSets);

            expect(displayedSet()).toBe("Default");
        });

        it("does not override the set the user picked when the sets are loaded again", async () => {
            const { updateSets, user } = renderDialog();
            await user.click(screen.getByRole("combobox"));
            await user.click(screen.getByRole("option", { name: "Quarter 2" }));
            expect(displayedSet()).toBe("Quarter 2");

            updateSets(measureSets.map((measureSet) => ({ ...measureSet })));

            expect(displayedSet()).toBe("Quarter 2");
        });
    });

    describe("saving", () => {
        const fillName = (user: ReturnType<typeof userEvent.setup>) =>
            user.type(screen.getByRole("textbox", { name: "Name" }), "Encrypt backups");

        it("saves the measure in the default set when the user did not choose one", async () => {
            const { confirmDialog, user } = renderDialog();

            await fillName(user);
            await user.click(screen.getByTestId("save-button"));

            await waitFor(() => expect(confirmDialog).toHaveBeenCalledOnce());
            expect(confirmDialog).toHaveBeenCalledWith(
                expect.objectContaining({ name: "Encrypt backups", measureSetId: 1, projectId: 1 })
            );
        });

        it("saves the measure in the chosen set, with its id as a number", async () => {
            const { confirmDialog, user } = renderDialog();

            await fillName(user);
            await user.click(screen.getByRole("combobox"));
            await user.click(screen.getByRole("option", { name: "Quarter 1" }));
            await user.click(screen.getByTestId("save-button"));

            await waitFor(() => expect(confirmDialog).toHaveBeenCalledOnce());
            expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ measureSetId: 2 }));
        });

        it("requires a measure set", async () => {
            const { confirmDialog, user } = renderDialog({ sets: [] });

            await fillName(user);
            await user.click(screen.getByTestId("save-button"));

            expect(await screen.findByText("Measure set required")).toBeInTheDocument();
            expect(confirmDialog).not.toHaveBeenCalled();
        });
    });
});
