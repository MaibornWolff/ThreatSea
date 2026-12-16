import { ANNOTATION_TYPES, annotationPropertyNames } from "./project/v1.schema.js";

function isAnnotationType(type: unknown): type is (typeof ANNOTATION_TYPES)[number] {
    return (ANNOTATION_TYPES as readonly unknown[]).includes(type);
}

const NULLABLE_BY_EDITOR = new Set(["fill", "rotation", "fontSize", "bold"]);

/**
 * Keeps only the properties of the annotation's type: the 1.x editor stored its own state, such as `selected`, and an
 * empty `fill`, `rotation`, `fontSize` or `bold` as null in an annotation. Of an annotation whose type is unknown nothing is dropped, so
 * the schema check reports it.
 */
export function cleanLegacyAnnotation(annotation: Record<string, unknown>): Record<string, unknown> {
    const type = annotation["type"];
    if (!isAnnotationType(type)) {
        return annotation;
    }
    const propertyNames = annotationPropertyNames(type);
    return Object.fromEntries(
        Object.entries(annotation).filter(
            ([name, value]) => propertyNames.includes(name) && !(NULLABLE_BY_EDITOR.has(name) && value === null)
        )
    );
}
