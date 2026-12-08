import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MeasureDetailsDialog from "./measure-details.dialog";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import type { Measure } from "#api/types/measure.types.ts";
import { createMeasure, createMeasureSet, createProject } from "#test-utils/builders.ts";
import {
    mockUseAssets,
    mockUseConfirm,
    mockUseDialog,
    mockUseMeasureImpacts,
    mockUseMeasures,
    mockUseMeasureSets,
    mockUseThreats,
} from "#test-utils/mock-hooks.ts";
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

/** The measures page opens the dialog with just the project for a new measure. */
const newMeasure = { active: false, projectId: 1 } as unknown as Measure;
const existingMeasure = createMeasure({ id: 5, name: "Encrypt backups", measureSetId: 3 });

interface SetupOptions {
    sets?: MeasureSet[];
    measure?: Measure;
}

const renderDialog = ({ sets = measureSets, measure = existingMeasure }: SetupOptions = {}) => {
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
    mockUseThreats();
    mockUseMeasureImpacts();
    mockUseConfirm();
    mockUseDialog({ confirmDialog });

    const { rerender } = renderWithProviders(<MeasureDetailsDialog project={project} measure={measure} open />, {
        preloadedState: {
            projects: {
                ids: [project.id],
                entities: { [project.id]: project },
                isPending: false,
                isLoadingAll: false,
                current: project,
                deletingProjectId: undefined,
                lineOfToleranceDraft: undefined,
            },
        },
    });

    return {
        loadMeasureSets,
        confirmDialog,
        user: userEvent.setup(),
        /** Makes the hook return other sets, as after a load came back from the server. */
        updateSets: (updatedSets: MeasureSet[]) => {
            mockHooks(updatedSets);
            // A new element, as React skips re-rendering an element it has already rendered.
            rerender(<MeasureDetailsDialog project={project} measure={measure} open />);
        },
    };
};

/** The text MUI shows for the selected option, without its zero-width placeholder. */
const displayedSet = () => screen.getByRole("combobox").textContent?.replaceAll("\u200B", "");

describe("MeasureDetailsDialog — measure set", () => {
    beforeEach(() => {
        navigate.mockClear();
    });

    it("loads the measure sets of the project", () => {
        const { loadMeasureSets } = renderDialog();

        expect(loadMeasureSets).toHaveBeenCalled();
    });

    it("shows the set the measure is in", () => {
        renderDialog();

        expect(displayedSet()).toBe("Quarter 2");
    });

    it("starts a new measure in the default set", () => {
        renderDialog({ measure: newMeasure });

        expect(displayedSet()).toBe("Default");
    });

    it("preselects once the default set has loaded", () => {
        const { updateSets } = renderDialog({ sets: [], measure: newMeasure });
        expect(displayedSet()).toBe("");

        updateSets(measureSets);

        expect(displayedSet()).toBe("Default");
    });

    it("does not move an existing measure into the default set when the sets are loaded again", () => {
        const { updateSets } = renderDialog();

        updateSets(measureSets.map((measureSet) => ({ ...measureSet })));

        expect(displayedSet()).toBe("Quarter 2");
    });

    it("saves the measure in the chosen set, with its id as a number", async () => {
        const { confirmDialog, user } = renderDialog();

        await user.click(screen.getByRole("combobox"));
        await user.click(screen.getByRole("option", { name: "Quarter 1" }));
        await user.click(screen.getByTestId("save-button"));

        await waitFor(() => expect(confirmDialog).toHaveBeenCalledOnce());
        expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ id: 5, measureSetId: 2 }));
    });

    it("saves an unchanged measure in its own set", async () => {
        const { confirmDialog, user } = renderDialog();

        await user.click(screen.getByTestId("save-button"));

        await waitFor(() => expect(confirmDialog).toHaveBeenCalledOnce());
        expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ id: 5, measureSetId: 3 }));
    });

    it("requires a measure set", async () => {
        const { confirmDialog, user } = renderDialog({ sets: [], measure: { ...newMeasure, name: "Encrypt backups" } });

        await user.click(screen.getByTestId("save-button"));

        expect(await screen.findByText("Measure set required")).toBeInTheDocument();
        expect(confirmDialog).not.toHaveBeenCalled();
    });
});
