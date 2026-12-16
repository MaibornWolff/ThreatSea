import { CatalogsAPI } from "#api/catalogs.api.ts";
import { CatalogsActions } from "#application/actions/catalogs.actions.ts";
import { ERR_TYPE_API } from "#application/reducers/error.reducer.ts";
import { createStore } from "#application/store.ts";

describe("error middleware", () => {
    beforeEach(() => {
        vi.spyOn(CatalogsAPI, "getCatalogs").mockRejectedValue(new Error("Network down"));
    });

    it("shows the failure of an action as a global error", async () => {
        const store = createStore();

        await store.dispatch(CatalogsActions.getCatalogs());

        expect(store.getState().error).toMatchObject({ type: "Error", message: "Network down" });
    });

    it("leaves the failure to the caller of an action that says it shows the failure itself", async () => {
        const store = createStore();

        await store.dispatch(CatalogsActions.getCatalogs({ errorHandledByCaller: true }));

        expect(store.getState().error.type).toBe("");
    });

    it("still shows an expired session as a global error when the caller shows the other failures itself", async () => {
        const sessionExpired = Object.assign(new Error("Not logged in"), { name: ERR_TYPE_API });
        vi.spyOn(CatalogsAPI, "getCatalogs").mockRejectedValue(sessionExpired);
        const store = createStore();

        await store.dispatch(CatalogsActions.getCatalogs({ errorHandledByCaller: true }));

        expect(store.getState().error).toMatchObject({ type: ERR_TYPE_API, message: "Not logged in" });
    });
});
