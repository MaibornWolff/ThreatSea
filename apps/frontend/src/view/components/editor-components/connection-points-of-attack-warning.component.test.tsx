import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { ConnectionPointsOfAttackWarning } from "./connection-points-of-attack-warning.component";

describe("ConnectionPointsOfAttackWarning", () => {
    it("shows the warning when the project has a point of attack on a connection", () => {
        renderWithProviders(<ConnectionPointsOfAttackWarning show />);

        expect(screen.getByRole("alert")).toHaveTextContent(/points of attack on connections/i);
    });

    it("shows nothing otherwise", () => {
        renderWithProviders(<ConnectionPointsOfAttackWarning show={false} />);

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("hides the warning once closed", async () => {
        const user = userEvent.setup();
        renderWithProviders(<ConnectionPointsOfAttackWarning show />);

        await user.click(screen.getByRole("button", { name: /close/i }));

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
});
