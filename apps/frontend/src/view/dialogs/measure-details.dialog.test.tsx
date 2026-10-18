import { screen } from "@testing-library/react";
import MeasureDetailsDialog from "./measure-details.dialog";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { createMeasure, createProject } from "#test-utils/builders.ts";
import { mockUseDialog, mockUseMeasureImpacts, mockUseThreats } from "#test-utils/mock-hooks.ts";

beforeEach(() => {
    mockUseDialog();
    mockUseThreats();
    mockUseMeasureImpacts();
});

describe("MeasureDetailsDialog — reference", () => {
    it("shows the measure's reference instead of its database id", () => {
        renderWithProviders(
            <MeasureDetailsDialog
                open={true}
                project={createProject()}
                measure={createMeasure({ id: 90, number: 4 })}
            />
        );

        expect(screen.getByText("ID: M-4")).toBeInTheDocument();
        expect(screen.queryByText("ID: 90")).not.toBeInTheDocument();
    });
});
