import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { mockUseAlert } from "#test-utils/mock-hooks.ts";
import { errorDefaultState } from "#application/reducers/error.reducer.ts";
import { Alert } from "./alert.component";

const errorState = (overrides: Partial<typeof errorDefaultState> = {}) => ({ ...errorDefaultState, ...overrides });

const setupError = (error: Partial<typeof errorDefaultState>) => {
    const showErrorMessage = vi.fn();
    mockUseAlert({ visible: false, showErrorMessage });
    const { store } = renderWithProviders(<Alert />, { preloadedState: { error: errorState(error) } });
    return { showErrorMessage, store };
};

describe("Alert — visibility", () => {
    it("renders nothing while not visible", () => {
        mockUseAlert({ visible: false, text: "Saved" });

        renderWithProviders(<Alert />);

        expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    });

    it("renders the message text when visible", () => {
        mockUseAlert({ visible: true, text: "Saved successfully", type: "success" });

        renderWithProviders(<Alert />);

        expect(screen.getByText("Saved successfully")).toBeInTheDocument();
    });

    it("invokes close when the close button is clicked", async () => {
        const close = vi.fn();
        mockUseAlert({ visible: true, text: "Saved", type: "success", close });
        const user = userEvent.setup();

        renderWithProviders(<Alert />);
        await user.click(screen.getByRole("button", { name: /close/i }));

        expect(close).toHaveBeenCalledTimes(1);
    });
});

describe("Alert — error side effects", () => {
    it("does nothing when there is no error", () => {
        const { showErrorMessage } = setupError({});

        expect(showErrorMessage).not.toHaveBeenCalled();
    });

    it("surfaces the message of an API error and clears the error", () => {
        const { showErrorMessage, store } = setupError({ type: "Unauthorized", message: "Session expired" });

        expect(showErrorMessage).toHaveBeenCalledWith({ message: "Session expired" });
        expect(store.getState().error).toEqual(errorDefaultState);
    });
});
