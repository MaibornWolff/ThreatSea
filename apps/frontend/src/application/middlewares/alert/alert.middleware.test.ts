import { configureStore, type Middleware } from "@reduxjs/toolkit";
import { AlertActions } from "#application/actions/alert.actions.ts";
import { alertReducer } from "#application/reducers/alert.reducer.ts";
import alertMiddlewares from "./alert.middleware.ts";

const makeStore = () =>
    configureStore({
        reducer: { alert: alertReducer },
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware().concat(alertMiddlewares as unknown as Middleware[]),
    });

describe("alert middleware timeout", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    it("closes an alert after its duration", () => {
        const store = makeStore();

        store.dispatch(AlertActions.openSuccessAlert({ text: "Saved" }));
        vi.advanceTimersByTime(3000);

        expect(store.getState().alert.visible).toBe(false);
    });

    it("does not let the timer of an earlier alert close a newer alert with details", () => {
        const store = makeStore();

        store.dispatch(AlertActions.openSuccessAlert({ text: "Saved" }));
        vi.advanceTimersByTime(2000);
        store.dispatch(AlertActions.openErrorAlert({ text: "Invalid", details: ["/a: b"] }));
        vi.advanceTimersByTime(5000);

        expect(store.getState().alert).toMatchObject({ visible: true, text: "Invalid" });
    });

    it("does not let the timer of a closed alert close the next one", () => {
        const store = makeStore();

        store.dispatch(AlertActions.openSuccessAlert({ text: "Saved" }));
        store.dispatch(AlertActions.closeAlert());
        vi.advanceTimersByTime(1000);
        store.dispatch(AlertActions.openErrorAlert({ text: "Other", duration: 3000 }));
        vi.advanceTimersByTime(2500);

        expect(store.getState().alert.visible).toBe(true);
    });
});
