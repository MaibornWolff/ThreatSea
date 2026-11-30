import { screen } from "@testing-library/react";
import MeasureImpactByMeasureDialog, { type ApplyMeasureThreat } from "./measureImpactByMeasure.dialog";
import { renderWithProviders } from "#test-utils/render-with-providers.tsx";
import { createMeasure, createMeasureImpact, createProject, createThreat } from "#test-utils/builders.ts";
import {
    mockUseCatalogMeasures,
    mockUseDialog,
    mockUseMeasureImpacts,
    mockUseMeasures,
    mockUseThreats,
} from "#test-utils/mock-hooks.ts";

const threat: ApplyMeasureThreat = { ...createThreat({ id: 5 }), damage: 3 };

const renderDialog = (measureId: number) =>
    renderWithProviders(
        <MeasureImpactByMeasureDialog
            open={true}
            project={createProject()}
            threat={threat}
            measureImpact={createMeasureImpact({ id: 1, measureId, threatId: threat.id })}
        />
    );

beforeEach(() => {
    mockUseDialog();
    mockUseThreats();
    mockUseCatalogMeasures();
    mockUseMeasureImpacts();
});

describe("MeasureImpactByMeasureDialog — reference", () => {
    it("shows the reference of the measure being edited instead of its database id", () => {
        mockUseMeasures({ items: [createMeasure({ id: 90, number: 4 })] });

        renderDialog(90);

        expect(screen.getByText("M-4")).toBeInTheDocument();
        expect(screen.queryByText(/^ID:/)).not.toBeInTheDocument();
        expect(screen.queryByText("90")).not.toBeInTheDocument();
    });

    it("omits the reference while the measure is not loaded", () => {
        mockUseMeasures({ items: [createMeasure({ id: 91, number: 9 })] });

        renderDialog(90);

        expect(screen.queryByText(/^M-\d+$/)).not.toBeInTheDocument();
    });

    it("shows the reference of a measure that is not offered for this threat", () => {
        mockUseMeasures({ items: [createMeasure({ id: 90, number: 4, catalogMeasureId: null })] });

        renderDialog(90);

        expect(screen.getByText("M-4")).toBeInTheDocument();
    });
});
