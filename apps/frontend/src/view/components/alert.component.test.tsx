import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExportsApi } from "#api/export.api.ts";
import { AlertActions } from "#application/actions/alert.actions.ts";
import { ProjectsActions } from "#application/actions/projects.actions.ts";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { mockUseAlert } from "#test-utils/mock-hooks.ts";
import {
    errorDefaultState,
    ERR_TYPE_API,
    ERR_TYPE_PROJECT_CATALOG_EXISTANCE,
} from "#application/reducers/error.reducer.ts";

import { useLocation, useNavigate, useNavigationType } from "react-router";
import { Alert } from "./alert.component";

// Shows where the router ended up. Mocking react-router cannot work here: under isolate: false another test file
// may already have loaded the Alert module with the real useNavigate.
const CurrentLocation = () => {
    const location = useLocation();
    const navigationType = useNavigationType();
    return <output data-testid="current-location">{`${navigationType} ${location.pathname}`}</output>;
};

const currentLocation = () => screen.getByTestId("current-location").textContent;

const errorState = (overrides: Partial<typeof errorDefaultState> = {}) => ({ ...errorDefaultState, ...overrides });

const setupError = (error: Partial<typeof errorDefaultState>, initialEntries?: string[]) => {
    const showErrorMessage = vi.fn();
    mockUseAlert({ visible: false, showErrorMessage });
    renderWithProviders(
        <>
            <Alert />
            <CurrentLocation />
        </>,
        {
            preloadedState: { error: errorState(error) },
            ...(initialEntries && { initialEntries }),
        }
    );
    return { showErrorMessage };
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

describe("Alert — details", () => {
    it("reveals the details after clicking the Details button", async () => {
        mockUseAlert({ visible: true, text: "Invalid file", type: "error", details: ["/a: first", "/b: second"] });
        const user = userEvent.setup();

        renderWithProviders(<Alert />);
        await user.click(screen.getByRole("button", { name: "Details" }));

        expect(screen.getByRole("button", { name: "Details" })).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByText("/a: first")).toBeVisible();
        expect(screen.getByText("/b: second")).toBeVisible();
    });

    it("shows no Details button without details", () => {
        mockUseAlert({ visible: true, text: "Saved", type: "success" });

        renderWithProviders(<Alert />);

        expect(screen.queryByRole("button", { name: "Details" })).not.toBeInTheDocument();
    });

    it("passes the details of an error to the alert", () => {
        const { showErrorMessage } = setupError({ type: "ImportError", message: "Invalid", details: ["/a: first"] });

        expect(showErrorMessage).toHaveBeenCalledWith({ message: "Invalid", details: ["/a: first"] });
    });

    it("passes the note on the details of an error to the alert", () => {
        const { showErrorMessage } = setupError({
            type: "ImportError",
            message: "Invalid",
            details: ["/a: first"],
            detailsNote: "A note",
        });

        expect(showErrorMessage).toHaveBeenCalledWith({
            message: "Invalid",
            details: ["/a: first"],
            detailsNote: "A note",
        });
    });
});

describe("Alert — details behaviour", () => {
    it("lists the details as items of a list", async () => {
        mockUseAlert({ visible: true, text: "Invalid file", type: "error", details: ["/a: first", "/b: second"] });
        const user = userEvent.setup();

        renderWithProviders(<Alert />);
        await user.click(screen.getByRole("button", { name: "Details" }));

        const list = screen.getByRole("list");
        expect(list).toBeVisible();
        expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    });

    it("shows the note on the details above the list, not as one of its items", async () => {
        mockUseAlert({
            visible: true,
            text: "Invalid file",
            type: "error",
            details: ["/a: first"],
            detailsNote: "Positions refer to the converted file.",
        });
        const user = userEvent.setup();

        renderWithProviders(<Alert />);
        await user.click(screen.getByRole("button", { name: "Details" }));

        expect(screen.getByText("Positions refer to the converted file.")).toBeVisible();
        expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(1);
        expect(within(screen.getByRole("list")).queryByText("Positions refer to the converted file.")).toBeNull();
    });

    it("takes the label of the details button from the common namespace", () => {
        mockUseAlert({ visible: true, text: "Invalid file", type: "error", details: ["/a: first"] });

        renderWithProviders(<Alert />);

        expect(screen.getByRole("button", { name: "Details" })).toBeInTheDocument();
    });

    const NavigateButton = () => {
        const navigate = useNavigate();
        return <button onClick={() => navigate("/other")}>go</button>;
    };

    it("closes an alert with details when the location changes", async () => {
        const close = vi.fn();
        mockUseAlert({
            visible: true,
            text: "Invalid file",
            type: "error",
            details: ["/a: first"],
            duration: 0,
            close,
        });
        const user = userEvent.setup();

        renderWithProviders(
            <>
                <Alert />
                <NavigateButton />
            </>
        );
        expect(close).not.toHaveBeenCalled();
        await user.click(screen.getByText("go"));

        expect(close).toHaveBeenCalledTimes(1);
    });

    it("closes an alert that stays open without details when the location changes", async () => {
        const close = vi.fn();
        mockUseAlert({ visible: true, text: "Failed (Error ID: log-42)", type: "error", duration: 0, close });
        const user = userEvent.setup();

        renderWithProviders(
            <>
                <Alert />
                <NavigateButton />
            </>
        );
        await user.click(screen.getByText("go"));

        expect(close).toHaveBeenCalledTimes(1);
    });

    it("leaves an alert that closes itself alone when the location changes", async () => {
        const close = vi.fn();
        mockUseAlert({ visible: true, text: "Saved", type: "success", duration: 3000, close });
        const user = userEvent.setup();

        renderWithProviders(
            <>
                <Alert />
                <NavigateButton />
            </>
        );
        await user.click(screen.getByText("go"));

        expect(close).not.toHaveBeenCalled();
    });
});

describe("Alert — error side effects", () => {
    it("does nothing when there is no error", () => {
        const { showErrorMessage } = setupError({});

        expect(currentLocation()).toBe("POP /");
        expect(showErrorMessage).not.toHaveBeenCalled();
    });

    it("redirects to /login and surfaces the message on an authentication error", () => {
        const { showErrorMessage } = setupError({ type: ERR_TYPE_API, message: "Session expired" }, ["/projects"]);

        expect(currentLocation()).toBe("REPLACE /login");
        expect(showErrorMessage).toHaveBeenCalledWith({ message: "Session expired" });
    });

    it("does not redirect again when already on the login page", () => {
        const { showErrorMessage } = setupError({ type: ERR_TYPE_API, message: "Session expired" }, ["/login"]);

        expect(currentLocation()).toBe("POP /login");
        expect(showErrorMessage).toHaveBeenCalledWith({ message: "Session expired" });
    });

    it("redirects to /projects on a project/catalog existence error", () => {
        const { showErrorMessage } = setupError({ type: ERR_TYPE_PROJECT_CATALOG_EXISTANCE, message: "Gone" }, [
            "/projects/1",
        ]);

        expect(currentLocation()).toBe("REPLACE /projects");
        expect(showErrorMessage).toHaveBeenCalledWith({ message: "Gone" });
    });
});

describe("Alert — error with an Error ID", () => {
    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    it("keeps an error alert with an Error ID open", async () => {
        vi.useFakeTimers();
        vi.spyOn(ExportsApi, "exportProject").mockRejectedValue(
            Object.assign(new Error("InternalServerError: boom"), { code: "EPROJECTEXPORT", logId: "log-42" })
        );
        const { store } = renderWithProviders(<Alert />);

        await act(async () => {
            await store.dispatch(ProjectsActions.exportProjectToJson(1));
        });
        expect(screen.getByText(/\(Error ID: log-42\)/)).toBeVisible();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(10_000);
        });

        expect(screen.getByText(/\(Error ID: log-42\)/)).toBeVisible();
    });

    it("closes an error alert without an Error ID after a few seconds", async () => {
        vi.useFakeTimers();
        const { store } = renderWithProviders(<Alert />);

        await act(async () => {
            store.dispatch(AlertActions.openErrorAlert({ text: "Saving failed" }));
        });
        expect(screen.getByText("Saving failed")).toBeVisible();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(10_000);
        });

        expect(screen.queryByText("Saving failed")).not.toBeInTheDocument();
    });
});
