import { MAX_NAME_LENGTH } from "#view/dialogs/validation-constants.ts";
import { getNameError } from "#utils/validate-name.ts";

const notTaken = () => false;

describe("getNameError", () => {
    it("accepts a name that is neither blank, too long nor taken", () => {
        expect(getNameError("Quarter 1", notTaken)).toBeUndefined();
    });

    it("requires a name", () => {
        expect(getNameError("", notTaken)).toBe("nameRequired");
    });

    it("treats a name of only whitespace as missing", () => {
        expect(getNameError("   ", notTaken)).toBe("nameRequired");
    });

    it("accepts a name of exactly the maximum length", () => {
        expect(getNameError("a".repeat(MAX_NAME_LENGTH), notTaken)).toBeUndefined();
    });

    it("rejects a name longer than the maximum length", () => {
        expect(getNameError("a".repeat(MAX_NAME_LENGTH + 1), notTaken)).toBe("nameTooLong");
    });

    it("asks whether the trimmed name is taken", () => {
        const isTaken = vi.fn(() => true);

        expect(getNameError("  Quarter 1  ", isTaken)).toBe("nameNotUnique");
        expect(isTaken).toHaveBeenCalledWith("Quarter 1");
    });

    it("reports a missing name before asking whether it is taken", () => {
        const isTaken = vi.fn(() => true);

        expect(getNameError(" ", isTaken)).toBe("nameRequired");
        expect(isTaken).not.toHaveBeenCalled();
    });

    it("reports a name that is too long before asking whether it is taken", () => {
        const isTaken = vi.fn(() => true);

        expect(getNameError("a".repeat(MAX_NAME_LENGTH + 1), isTaken)).toBe("nameTooLong");
        expect(isTaken).not.toHaveBeenCalled();
    });
});
