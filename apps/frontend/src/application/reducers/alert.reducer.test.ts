import { AlertActions } from "#application/actions/alert.actions.ts";
import { ProjectsActions } from "#application/actions/projects.actions.ts";
import { alertReducer } from "./alert.reducer";

const alertWithDetails = { text: "Invalid file", details: ["/a: first"], type: "error", visible: true };

describe("alertReducer", () => {
    it("shows the alert it is given", () => {
        const state = alertReducer(undefined, AlertActions.setAlert(alertWithDetails));

        expect(state).toEqual(alertWithDetails);
    });

    it("hides the alert on close", () => {
        const shown = alertReducer(undefined, AlertActions.setAlert(alertWithDetails));

        expect(alertReducer(shown, AlertActions.closeAlert())).toEqual({ text: null, type: null, visible: false });
    });

    it("leaves the alert to the import thunk when an import starts", () => {
        const shown = alertReducer(undefined, AlertActions.setAlert(alertWithDetails));

        const state = alertReducer(shown, ProjectsActions.importProjectFromJson.pending("request", { file: {} }));

        expect(state).toEqual(alertWithDetails);
    });
});
