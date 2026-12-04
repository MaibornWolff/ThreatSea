/**
 * Returns a shallow copy of a value without the listed keys.
 *
 * @param {Type} value - The value to copy.
 * @param {readonly Key[]} keys - The keys to leave out.
 * @returns {Omit<Type, Key>} The copy without the keys.
 */
export function omitKeys<Type extends object, Key extends PropertyKey>(
    value: Type,
    keys: readonly Key[]
): Omit<Type, Key> {
    const omitted = new Set<PropertyKey>(keys);
    return Object.fromEntries(Object.entries(value).filter(([key]) => !omitted.has(key))) as Omit<Type, Key>;
}
