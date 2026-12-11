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
const quarterOne = createMeasureSet({ id: 2, name: "Quarter 1", description: "First quarter", position: 1 });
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
        updateMeasureSet: vi.fn(),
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
const descriptionInput = (index: number) =>
    within(entries()[index]!).getByRole<HTMLInputElement>("textbox", { name: "Description" });
const entryButton = (index: number, button: "move-up" | "move-down" | "delete") =>
    within(entries()[index]!).getByTestId(`measure-sets-dialog_entry_${button}-button`);
const newNameInput = () => screen.getByRole("textbox", { name: "New measure set" });
const newDescriptionInput = () => screen.getByRole("textbox", { name: "Description (optional)" });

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

        it("shows the description of each set", () => {
            renderDialog({});

            expect(entries().map((_entry, index) => descriptionInput(index).value)).toEqual(["", "First quarter", ""]);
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
        // The description is saved together with the name, so it must stay what the user last saw.
        it("renames the set when enter is pressed and keeps its description", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Q1 2026{Enter}");

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, {
                name: "Q1 2026",
                description: "First quarter",
            });
        });

        it("renames the set when the field loses focus", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Q1 2026");
            await user.tab();

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, {
                name: "Q1 2026",
                description: "First quarter",
            });
        });

        it("renames the default set, too", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(0));
            await user.type(nameInput(0), "Baseline{Enter}");

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(defaultSet, {
                name: "Baseline",
                description: "",
            });
        });

        it("trims the name", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "  Q1 2026  {Enter}");

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, {
                name: "Q1 2026",
                description: "First quarter",
            });
        });

        it("does not rename when the name is unchanged", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.click(nameInput(1));
            await user.type(nameInput(1), "{Enter}");
            await user.tab();

            expect(updateMeasureSet).not.toHaveBeenCalled();
        });

        it("does not treat the own name as taken", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Quarter 1{Enter}");

            expect(updateMeasureSet).not.toHaveBeenCalled();
            expect(screen.queryByText("Name is already taken")).not.toBeInTheDocument();
            expect(nameInput(1)).toHaveValue("Quarter 1");
        });

        it("rejects an empty name", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "   {Enter}");

            expect(screen.getByText("Name required")).toBeInTheDocument();
            expect(updateMeasureSet).not.toHaveBeenCalled();
        });

        it("rejects the name of another set", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Quarter 2{Enter}");

            expect(screen.getByText("Name is already taken")).toBeInTheDocument();
            expect(updateMeasureSet).not.toHaveBeenCalled();
        });

        it("accepts a name of 20 characters", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.paste("x".repeat(20));
            await user.type(nameInput(1), "{Enter}");

            expect(screen.queryByText(/at most/)).not.toBeInTheDocument();
            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, {
                name: "x".repeat(20),
                description: "First quarter",
            });
        });

        it("rejects a name of more than 20 characters", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.paste("x".repeat(21));
            await user.type(nameInput(1), "{Enter}");

            expect(screen.getByText("Name must be at most 20 characters long")).toBeInTheDocument();
            expect(updateMeasureSet).not.toHaveBeenCalled();
        });

        it("reverts the edit when escape is pressed", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.type(nameInput(1), " draft");
            expect(nameInput(1)).toHaveValue("Quarter 1 draft");
            await user.type(nameInput(1), "{Escape}");
            await user.tab();

            expect(nameInput(1)).toHaveValue("Quarter 1");
            expect(updateMeasureSet).not.toHaveBeenCalled();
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

    describe("editing the description", () => {
        it("saves the description when enter is pressed and keeps the name", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.type(descriptionInput(2), "Roll-out to all teams{Enter}");

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterTwo, {
                name: "Quarter 2",
                description: "Roll-out to all teams",
            });
        });

        it("saves the description when the field loses focus", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(descriptionInput(1));
            await user.type(descriptionInput(1), "Q1 goals");
            await user.tab();

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, {
                name: "Quarter 1",
                description: "Q1 goals",
            });
        });

        it("trims the description", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.type(descriptionInput(2), "  Roll-out  {Enter}");

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterTwo, {
                name: "Quarter 2",
                description: "Roll-out",
            });
        });

        it("can remove the description", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(descriptionInput(1));
            await user.type(descriptionInput(1), "{Enter}");

            expect(updateMeasureSet).toHaveBeenCalledExactlyOnceWith(quarterOne, {
                name: "Quarter 1",
                description: "",
            });
        });

        it("does not save when the description is unchanged", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.click(descriptionInput(1));
            await user.type(descriptionInput(1), "{Enter}");
            await user.tab();

            expect(updateMeasureSet).not.toHaveBeenCalled();
        });

        it("limits the description to 255 characters", () => {
            renderDialog({});

            expect(descriptionInput(1)).toHaveAttribute("maxlength", "255");
        });

        it("does not save a description while the name of the set is invalid", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.clear(nameInput(1));
            await user.type(nameInput(1), "Quarter 2");
            await user.type(descriptionInput(1), " and more{Enter}");

            expect(screen.getByText("Name is already taken")).toBeInTheDocument();
            expect(updateMeasureSet).not.toHaveBeenCalled();
        });

        it("reverts the edit when escape is pressed", async () => {
            const { updateMeasureSet, user } = renderDialog({});

            await user.type(descriptionInput(1), " draft");
            expect(descriptionInput(1)).toHaveValue("First quarter draft");
            await user.type(descriptionInput(1), "{Escape}");
            await user.tab();

            expect(descriptionInput(1)).toHaveValue("First quarter");
            expect(updateMeasureSet).not.toHaveBeenCalled();
        });

        it("keeps the dialog open when escape only reverts an edit", async () => {
            const { user } = renderDialog({});

            await user.type(descriptionInput(1), " draft");
            await user.type(descriptionInput(1), "{Escape}");

            expect(screen.getByText("Measure sets")).toBeInTheDocument();
            expect(navigate).not.toHaveBeenCalled();
        });

        it("shows the saved description once the stored description changes", async () => {
            const { updateSets, user } = renderDialog({});

            await user.type(descriptionInput(2), "Draft{Enter}");
            expect(descriptionInput(2)).toHaveValue("Draft");

            updateSets([defaultSet, quarterOne, { ...quarterTwo, description: "Draft (saved)" }]);

            expect(descriptionInput(2)).toHaveValue("Draft (saved)");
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

            expect(create).toHaveBeenCalledExactlyOnceWith({ name: "Quarter 3", description: "" });
            expect(newNameInput()).toHaveValue("");
        });

        it("adds a set with the entered name and description and clears both fields", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "Quarter 3");
            await user.type(newDescriptionInput(), "Third quarter");
            await user.click(screen.getByTestId("measure-sets-dialog_add-button"));

            expect(create).toHaveBeenCalledExactlyOnceWith({ name: "Quarter 3", description: "Third quarter" });
            expect(newNameInput()).toHaveValue("");
            expect(newDescriptionInput()).toHaveValue("");
        });

        it("adds the set when enter is pressed in the name field", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "Quarter 3{Enter}");

            expect(create).toHaveBeenCalledExactlyOnceWith({ name: "Quarter 3", description: "" });
        });

        it("adds the set when enter is pressed in the description field", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "Quarter 3");
            await user.type(newDescriptionInput(), "Third quarter{Enter}");

            expect(create).toHaveBeenCalledExactlyOnceWith({ name: "Quarter 3", description: "Third quarter" });
        });

        it("trims the name and the description", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "  Quarter 3  ");
            await user.type(newDescriptionInput(), "  Third quarter  {Enter}");

            expect(create).toHaveBeenCalledExactlyOnceWith({ name: "Quarter 3", description: "Third quarter" });
        });

        it("limits the description to 255 characters", () => {
            renderDialog({});

            expect(newDescriptionInput()).toHaveAttribute("maxlength", "255");
        });

        it("rejects a name of more than 20 characters", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "x".repeat(21));
            await user.click(screen.getByTestId("measure-sets-dialog_add-button"));

            expect(screen.getByText("Name must be at most 20 characters long")).toBeInTheDocument();
            expect(create).not.toHaveBeenCalled();
        });

        it("keeps the entered description when the name is rejected", async () => {
            const { createMeasureSet: create, user } = renderDialog({});

            await user.type(newNameInput(), "Quarter 1");
            await user.type(newDescriptionInput(), "Third quarter{Enter}");

            expect(screen.getByText("Name is already taken")).toBeInTheDocument();
            expect(create).not.toHaveBeenCalled();
            expect(newDescriptionInput()).toHaveValue("Third quarter");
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

            expect(create).toHaveBeenCalledExactlyOnceWith({ name: "quarter 1", description: "" });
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

        describe("while the name of a set is rejected", () => {
            const closeButton = () => screen.getByTestId("measure-sets-dialog_close-button");
            const clickBackdrop = async (user: ReturnType<typeof userEvent.setup>) => {
                const backdrop = document.querySelector(".MuiBackdrop-root");
                expect(backdrop).not.toBeNull();
                await user.click(backdrop as Element);
            };

            it("stays open when the name is too long", async () => {
                const { user } = renderDialog({});
                await user.clear(nameInput(1));
                await user.paste("x".repeat(21));

                expect(closeButton()).toBeDisabled();
                await clickBackdrop(user);

                expect(navigate).not.toHaveBeenCalled();
                expect(screen.getByText("Name must be at most 20 characters long")).toBeInTheDocument();
                expect(nameInput(1)).toHaveValue("x".repeat(21));
            });

            it("stays open when the name is empty", async () => {
                const { user } = renderDialog({});
                await user.clear(nameInput(1));

                expect(closeButton()).toBeDisabled();
            });

            it("stays open when the name is taken by another set", async () => {
                const { user } = renderDialog({});
                await user.clear(nameInput(1));
                await user.type(nameInput(1), "Quarter 2");

                expect(closeButton()).toBeDisabled();
            });

            it("stays open after the field lost focus", async () => {
                const { updateMeasureSet, user } = renderDialog({});
                await user.clear(nameInput(1));
                await user.paste("x".repeat(21));
                await user.tab();

                expect(closeButton()).toBeDisabled();
                expect(nameInput(1)).toHaveValue("x".repeat(21));
                expect(updateMeasureSet).not.toHaveBeenCalled();
            });

            it("can be closed again once the edit is reverted with escape", async () => {
                const { user } = renderDialog({});
                await user.clear(nameInput(1));
                await user.type(nameInput(1), "{Escape}");

                expect(nameInput(1)).toHaveValue("Quarter 1");
                expect(closeButton()).toBeEnabled();
                await user.click(closeButton());

                expect(navigate).toHaveBeenCalledExactlyOnceWith("/projects/1/measures");
            });

            it("can be closed again once the name is corrected", async () => {
                const { user } = renderDialog({});
                await user.clear(nameInput(1));
                expect(closeButton()).toBeDisabled();

                await user.type(nameInput(1), "Q1{Enter}");

                expect(closeButton()).toBeEnabled();
            });

            it("can be closed again once the set is gone", async () => {
                const { updateSets, user } = renderDialog({});
                await user.clear(nameInput(1));
                expect(closeButton()).toBeDisabled();

                updateSets([defaultSet, quarterTwo]);

                expect(closeButton()).toBeEnabled();
            });

            it("stays open until the names of all sets are accepted", async () => {
                const { user } = renderDialog({});
                await user.clear(nameInput(1));
                await user.clear(nameInput(2));

                await user.type(nameInput(1), "Q1");
                expect(closeButton()).toBeDisabled();

                await user.type(nameInput(2), "Q2");
                expect(closeButton()).toBeEnabled();
            });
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

        it("cannot edit the descriptions, but still reads them", () => {
            renderDialog({ role: USER_ROLES.VIEWER });

            expect(entries().map((_entry, index) => descriptionInput(index))).toSatisfy((inputs: HTMLInputElement[]) =>
                inputs.every((input) => input.disabled)
            );
            expect(descriptionInput(1)).toHaveValue("First quarter");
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
            expect(screen.queryByRole("textbox", { name: "Description (optional)" })).not.toBeInTheDocument();
            expect(screen.queryByTestId("measure-sets-dialog_add-button")).not.toBeInTheDocument();
        });

        it("can still close the dialog", async () => {
            const { user } = renderDialog({ role: USER_ROLES.VIEWER });

            await user.click(screen.getByTestId("measure-sets-dialog_close-button"));

            expect(navigate).toHaveBeenCalledExactlyOnceWith("/projects/1/measures");
        });
    });
});
