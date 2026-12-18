import Type, { type TLiteral, type TUnion } from "typebox";

/**
 * A union of literal schemas whose Static type is the union of the values. `Type.Union` over a mapped array infers a
 * non-tuple union, whose Static collapses to never; the single-member tuple in the return type restores it.
 */
export function literalUnion<const Values extends readonly (string | number)[]>(
    values: Values
): TUnion<[TLiteral<Values[number]>]> {
    return Type.Union(values.map((value) => Type.Literal(value))) as unknown as TUnion<[TLiteral<Values[number]>]>;
}
