import { MAX_NAME_LENGTH } from "#view/dialogs/validation-constants.ts";

/** The key below `errorMessages` of the translation that describes the violated rule. */
export type NameError = "nameRequired" | "nameTooLong" | "nameNotUnique";

/**
 * Checks a name against the rules that every named entity shares: it must not be blank,
 * must not exceed `maxLength` and must not be taken by another entity.
 *
 * @param name - The name as it will be stored.
 * @param isTaken - Whether another entity already uses the given trimmed name.
 * @param maxLength - The longest allowed name. Defaults to `MAX_NAME_LENGTH`.
 * @returns The first violated rule or undefined if the name is valid.
 */
export const getNameError = (
    name: string,
    isTaken: (trimmedName: string) => boolean,
    maxLength: number = MAX_NAME_LENGTH
): NameError | undefined => {
    const trimmedName = name.trim();
    if (trimmedName === "") {
        return "nameRequired";
    }
    if (name.length > maxLength) {
        return "nameTooLong";
    }
    if (isTaken(trimmedName)) {
        return "nameNotUnique";
    }
    return undefined;
};
