import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MeasureSetsDialog from "./measure-sets.dialog";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { USER_ROLES } from "#api/types/user-roles.types.ts";
import { createMeasureSet, createProject } from "#test-utils/builders.ts";
import { mockUseConfirm, mockUseMeasures, mockUseMeasureSets } from "#test-utils/mock-hooks.ts";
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

interface SetupOptions {
    role?: USER_ROLES;
    sets?: MeasureSet[];
    /** The number of measures per measure set id, as `[measureSetId, count]` pairs. */
    measureCounts?: [number, number][];
}

const renderDialog = ({ role = USER_ROLES.EDITOR, sets = measureSets, measureCounts = [] }: SetupOptions) => {
    const actions = {
        createMeasureSet: vi.fn(),
        renameMeasureSet: vi.fn(),
        moveMeasureSet: vi.fn(),
        deleteMeasureSet: vi.fn(),
    };
    const openConfirm = vi.fn();

    const mockHooks = (currentSets: MeasureSet[]) => {
        mockUseMeasureSets({
            items: currentSets,
            defaultMeasureSet: currentSets.find((measureSet) => measureSet.isDefault),
            ...actions,
        });
    };
    mockHooks(sets);
    mockUseMeasures({ measureCountByMeasureSetId: new Map(measureCounts) });
    mockUseConfirm({ openConfirm });

    const project = createProject({ id: 1, role });
    const { rerender } = renderWithProviders(<MeasureSetsDialog projectId={1} open />, {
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
        ...actions,
        openConfirm,
        user: userEvent.setup(),
        /** Makes the hook return other sets, as after a save came back from the server. */
        updateSets: (updatedSets: MeasureSet[]) => {
            mockHooks(updatedSets);
            // A new element, as React skips re-rendering an element it has already rendered.
            rerender(<MeasureSetsDialog projectId={1} open />);
        },
    };
};

const entries = () => screen.getAllByTestId("measure-sets-dialog_entry");
const nameInput = (index: number) => within(entries()[index]!).getByRole<HTMLInputElement>("textbox", { name: "Name" });
const entryButton = (index: number, button: "move-up" | "move-down" | "delete") =>
    within(entries()[index]!).getByTestId(`measure-sets-dialog_entry_${button}-button`);
const newNameInput = () => screen.getByRole("textbox", { name: "New measure set" });

describe("MeasureSetsDialog", () => {
    beforeEach(() => {
        navigate.mockClear();
    });

    describe("list", () => {
        it("shows the title", () => {
            renderDialog({});

            expect(screen.getByText("Measure sets")).toBeInTheDocument();
        });

        it("lists the measure sets in the given order", () => {
            renderDialog({});

            expect(entries().map((_entry, index) => nameInput(index).value)).toEqual([
                "Default",
                "Quarter 1",
                "Quarter 2",
            ]);
        });

        it("shows how many measures each set holds", () => {
            renderDialog({
                measureCounts: [
                    [2, 2],
                    [3, 1],
                ],
            });

            expect(
                screen.getAllByTestId("measure-sets-dialog_entry_measure-count").map((count) => count.textContent)
            ).toEqual(["0 measures", "2 measures", "1 measure"]);
        });

        it("marks the default set, and only that one", () => {
            renderDialog({});

            const badges = screen.getAllByTestId("measure-sets-dialog_entry_default-badge");
            expect(badges).toHaveLength(1);
            expect(within(entries()[0]!).getByTestId("measure-sets-dialog_entry_default-badge")).toHaveTextContent(
                "Default"
            );
        });

        it("lists nothing while the project has no measure sets yet", () => {
            renderDialog({ sets: [] });

            expect(screen.queryByTestId("measure-sets-dialog_entry")).not.toBeInTheDocument();
        });
    });

    describe("moving", () => {
        it("reports moving a set up", async () => {
            const { moveMeasureSet, user } = renderDialog({});

            await user.click(entryButton(1, "move-up"));

            expect(moveMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, "up");
        });

        it("reports moving a set down", async () => {
            const { moveMeasureSet, user } = renderDialog({});

            await user.click(entryButton(1, "move-down"));

            expect(moveMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, "down");
        });

        it("cannot move the first set up", () => {
            renderDialog({});

            expect(entryButton(0, "move-up")).toBeDisabled();
            expect(entryButton(0, "move-down")).toBeEnabled();
        });

        it("cannot move the last set down", () => {
            renderDialog({});

            expect(entryButton(2, "move-down")).toBeDisabled();
            expect(entryButton(2, "move-up")).toBeEnabled();
        });

        it("moves the default set like any other", async () => {
            const { moveMeasureSet, user } = renderDialog({});

            await user.click(entryButton(0, "move-down"));

            expect(moveMeasureSet).toHaveBeenCalledExactlyOnceWith(defaultSet, "down");
        });
    });

    describe("renaming", () => {
        it("renames the set when enter is pressed", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Q1 2026{Enter}");

            expect(renameMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, "Q1 2026");
        });

        it("renames the set when the field loses focus", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Q1 2026");
            await user.tab();

            expect(renameMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, "Q1 2026");
        });

        it("renames the default set, too", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(0));
            await user.type(nameInput(0), "Baseline{Enter}");

            expect(renameMeasureSet).toHaveBeenCalledExactlyOnceWith(defaultSet, "Baseline");
        });

        it("trims the name", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "  Q1 2026  {Enter}");

            expect(renameMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, "Q1 2026");
        });

        it("does not rename when the name is unchanged", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.click(nameInput(1));
            await user.type(nameInput(1), "{Enter}");
            await user.tab();

            expect(renameMeasureSet).not.toHaveBeenCalled();
        });

        it("does not treat the own name as taken", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Quarter 1{Enter}");

            expect(renameMeasureSet).not.toHaveBeenCalled();
            expect(screen.queryByText("Name is already taken")).not.toBeInTheDocument();
            expect(nameInput(1)).toHaveValue("Quarter 1");
        });

        it("rejects an empty name", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "   {Enter}");

            expect(screen.getByText("Name required")).toBeInTheDocument();
            expect(renameMeasureSet).not.toHaveBeenCalled();
        });

        it("rejects the name of another set", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Quarter 2{Enter}");

            expect(screen.getByText("Name is already taken")).toBeInTheDocument();
            expect(renameMeasureSet).not.toHaveBeenCalled();
        });

        it("rejects a name that is too long", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.paste("x".repeat(256));
            await user.type(nameInput(1), "{Enter}");

            expect(screen.getByText("Name must be at most 256 characters long")).toBeInTheDocument();
            expect(renameMeasureSet).not.toHaveBeenCalled();
        });

        it("reverts the edit when escape is pressed", async () => {
            const { renameMeasureSet, user } = renderDialog({});

            await user.type(nameInput(1), " draft");
            expect(nameInput(1)).toHaveValue("Quarter 1 draft");
            await user.type(nameInput(1), "{Escape}");
            await user.tab();

            expect(nameInput(1)).toHaveValue("Quarter 1");
            expect(renameMeasureSet).not.toHaveBeenCalled();
        });

        it("keeps the dialog open when escape only reverts an edit", async () => {
            const { user } = renderDialog({});

            await user.type(nameInput(1), " draft");
            await user.type(nameInput(1), "{Escape}");

            expect(screen.getByText("Measure sets")).toBeInTheDocument();
            expect(navigate).not.toHaveBeenCalled();
        });

        it("shows the saved name once the stored name changes", async () => {
            const { updateSets, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Q1{Enter}");
            expect(nameInput(1)).toHaveValue("Q1");

            updateSets([defaultSet, { ...quarterOne, name: "Q1 (saved)" }, quarterTwo]);

            expect(nameInput(1)).toHaveValue("Q1 (saved)");
        });
    });

    describe("deleting", () => {
        it("asks for confirmation before deleting a set without measures", async () => {
            const { deleteMeasureSet, openConfirm, user } = renderDialog({});

            await user.click(entryButton(1, "delete"));

            expect(openConfirm).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({
                    message: "Do you really want to delete the measure set 'Quarter 1'?",
                    state: quarterOne,
                    cancelText: "Cancel",
                    acceptText: "Delete",
                })
            );
            expect(deleteMeasureSet).not.toHaveBeenCalled();
        });

        it("tells how many measures move to the default set", async () => {
            const { openConfirm, user } = renderDialog({
                measureCounts: [
                    [2, 2],
                    [3, 1],
                ],
            });

            await user.click(entryButton(1, "delete"));

            expect(openConfirm).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({
                    message:
                        "Do you really want to delete the measure set 'Quarter 1'? Its 2 measures will be moved to the default measure set 'Default'.",
                })
            );
        });

        it("uses the singular for a single measure", async () => {
            const { openConfirm, user } = renderDialog({ measureCounts: [[3, 1]] });

            await user.click(entryButton(2, "delete"));

            expect(openConfirm).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({
                    message:
                        "Do you really want to delete the measure set 'Quarter 2'? Its 1 measure will be moved to the default measure set 'Default'.",
                })
            );
        });

        it("names the renamed default set in the confirmation", async () => {
            const renamedDefault = { ...defaultSet, name: "Baseline" };
            const { openConfirm, user } = renderDialog({
                sets: [renamedDefault, quarterOne, quarterTwo],
                measureCounts: [[2, 1]],
            });

            await user.click(entryButton(1, "delete"));

            expect(openConfirm).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({
                    message: expect.stringContaining("to the default measure set 'Baseline'"),
                })
            );
        });

        it("deletes the set once the confirmation is accepted", async () => {
            const { deleteMeasureSet, openConfirm, user } = renderDialog({});

            await user.click(entryButton(1, "delete"));
            openConfirm.mock.lastCall![0].onAccept(quarterOne);

            expect(deleteMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne);
        });

        it("cannot delete the default set", () => {
            renderDialog({});

            const defaultDelete = within(entries()[0]!).getByRole("button", {
                name: "The default measure set cannot be deleted",
            });
            expect(defaultDelete).toBeDisabled();
            expect(defaultDelete).toBe(entryButton(0, "delete"));
            expect(within(entries()[1]!).getByRole("button", { name: "Delete measure set" })).toBeEnabled();
        });
    });

    describe("adding", () => {
        it("adds a set with the entered name and clears the field", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "Quarter 3");
            await user.click(screen.getByTestId("measure-sets-dialog_add-button"));

            expect(create).toHaveBeenCalledExactlyOnceWith("Quarter 3");
            expect(newNameInput()).toHaveValue("");
        });

        it("adds the set when enter is pressed in the field", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "Quarter 3{Enter}");

            expect(create).toHaveBeenCalledExactlyOnceWith("Quarter 3");
        });

        it("trims the name", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "  Quarter 3  {Enter}");

            expect(create).toHaveBeenCalledExactlyOnceWith("Quarter 3");
        });

        it("rejects an empty name", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.click(screen.getByTestId("measure-sets-dialog_add-button"));

            expect(screen.getByText("Name required")).toBeInTheDocument();
            expect(create).not.toHaveBeenCalled();
        });

        it("rejects the name of an existing set", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "Quarter 1{Enter}");

            expect(screen.getByText("Name is already taken")).toBeInTheDocument();
            expect(create).not.toHaveBeenCalled();
            expect(newNameInput()).toHaveValue("Quarter 1");
        });

        it("treats names as case-sensitive", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "quarter 1{Enter}");

            expect(create).toHaveBeenCalledExactlyOnceWith("quarter 1");
        });

        it("clears the error as soon as the name is edited", async () => {
            const { user } = renderDialog({});
            await user.click(screen.getByTestId("measure-sets-dialog_add-button"));
            expect(screen.getByText("Name required")).toBeInTheDocument();

            await user.type(newNameInput(), "Q");

            expect(screen.queryByText("Name required")).not.toBeInTheDocument();
        });
    });

    describe("closing", () => {
        it("navigates back to the measures", async () => {
            const { user } = renderDialog({});

            await user.click(screen.getByTestId("measure-sets-dialog_close-button"));

            expect(navigate).toHaveBeenCalledExactlyOnceWith("/projects/1/measures");
        });
    });

    describe("as a viewer", () => {
        it("still lists the sets and their measure counts", () => {
            renderDialog({ role: USER_ROLES.VIEWER, measureCounts: [[2, 1]] });

            expect(entries()).toHaveLength(3);
            expect(screen.getAllByTestId("measure-sets-dialog_entry_measure-count")[1]).toHaveTextContent("1 measure");
        });

        it("cannot rename the sets", () => {
            renderDialog({ role: USER_ROLES.VIEWER });

            expect(entries().map((_entry, index) => nameInput(index))).toSatisfy((inputs: HTMLInputElement[]) =>
                inputs.every((input) => input.disabled)
            );
        });

        it("offers neither moving nor deleting", () => {
            renderDialog({ role: USER_ROLES.VIEWER });

            expect(screen.queryByTestId("measure-sets-dialog_entry_move-up-button")).not.toBeInTheDocument();
            expect(screen.queryByTestId("measure-sets-dialog_entry_move-down-button")).not.toBeInTheDocument();
            expect(screen.queryByTestId("measure-sets-dialog_entry_delete-button")).not.toBeInTheDocument();
        });

        it("offers no way to add a set", () => {
            renderDialog({ role: USER_ROLES.VIEWER });

            expect(screen.queryByRole("textbox", { name: "New measure set" })).not.toBeInTheDocument();
            expect(screen.queryByTestId("measure-sets-dialog_add-button")).not.toBeInTheDocument();
        });

        it("can still close the dialog", async () => {
            const { user } = renderDialog({ role: USER_ROLES.VIEWER });

            await user.click(screen.getByTestId("measure-sets-dialog_close-button"));

            expect(navigate).toHaveBeenCalledExactlyOnceWith("/projects/1/measures");
        });
    });
});
