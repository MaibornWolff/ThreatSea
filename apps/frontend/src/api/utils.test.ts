import { fetchAPI } from "#api/utils.ts";

describe("fetchAPI", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("describes a non-JSON error body by its status", async () => {
        vi.spyOn(globalThis, "fetch").mockResolvedValue(
            new Response("<html>Bad Gateway</html>", { status: 502, statusText: "Bad Gateway" })
        );

        await expect(fetchAPI("/anything")).rejects.toMatchObject({ message: "502 Bad Gateway", status: 502 });
    });

    it("keeps the validation issues and the upgrade marker on the error", async () => {
        const issues = [{ pointer: "/threats/0/genericThreat", message: "unknown reference" }];
        vi.spyOn(globalThis, "fetch").mockResolvedValue(
            new Response(
                JSON.stringify({
                    type: "ImportError",
                    code: "EIMPORTVALIDATION",
                    message: "Import validation failed",
                    reason: "invalidFile",
                    logId: "log-1",
                    issues,
                    upgradedFrom: "legacy-v3",
                }),
                { status: 400 }
            )
        );

        await expect(fetchAPI("/anything")).rejects.toMatchObject({
            message: "ImportError: Import validation failed | log-1",
            code: "EIMPORTVALIDATION",
            issues,
            upgradedFrom: "legacy-v3",
        });
    });

    it("reads a 400 with a JSON null body as an error without details", async () => {
        vi.spyOn(globalThis, "fetch").mockResolvedValue(
            new Response("null", { status: 400, statusText: "Bad Request" })
        );

        await expect(fetchAPI("/anything")).rejects.toMatchObject({ message: "400 Bad Request", status: 400 });
    });
});
