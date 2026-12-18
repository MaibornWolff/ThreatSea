import { CUSTOM_COMPONENT_TYPE_POINTS_OF_ATTACK, IMAGE_DATA_URL_PATTERN } from "./constraints.js";
import type { ProjectFileV1ComponentType } from "./project/v1.schema.js";

type ComponentTypePointsOfAttack = ProjectFileV1ComponentType["pointsOfAttack"];

/** The name of a component type rebuilt for components whose type was deleted. */
export const DELETED_COMPONENT_TYPE_NAME = "Deleted component type";

function isCustomComponentTypePointOfAttack(type: unknown): type is ComponentTypePointsOfAttack[number] {
    return (CUSTOM_COMPONENT_TYPE_POINTS_OF_ATTACK as readonly unknown[]).includes(type);
}

/**
 * The points of attack a component type may list, in their first order: keeps the allowed types once each and falls
 * back to processing infrastructure when none is left, as a component type lists at least one.
 */
export function customComponentTypePointsOfAttack(types: readonly unknown[]): ComponentTypePointsOfAttack {
    const allowed = [...new Set(types.filter(isCustomComponentTypePointOfAttack))];
    return allowed.length > 0 ? allowed : ["PROCESSING_INFRASTRUCTURE"];
}

/**
 * The point-of-attack types of the components of each deleted component type, in point-of-attack order and each
 * once. One pass over each list, so the work grows with the file and not with types times points of attack.
 */
export function pointOfAttackTypesByDeletedTypeId(
    components: { id: string; typeId: number }[],
    pointsOfAttack: { componentId: unknown; type: unknown }[],
    deletedTypeIds: Set<number>
): Map<number, string[]> {
    const deletedTypeIdByComponentId = new Map<unknown, number>();
    for (const component of components) {
        if (deletedTypeIds.has(component.typeId)) {
            deletedTypeIdByComponentId.set(component.id, component.typeId);
        }
    }
    const typesByDeletedTypeId = new Map<number, Set<string>>();
    for (const pointOfAttack of pointsOfAttack) {
        const deletedTypeId = deletedTypeIdByComponentId.get(pointOfAttack.componentId);
        if (deletedTypeId === undefined || typeof pointOfAttack.type !== "string") {
            continue;
        }
        const types = typesByDeletedTypeId.get(deletedTypeId) ?? new Set<string>();
        types.add(pointOfAttack.type);
        typesByDeletedTypeId.set(deletedTypeId, types);
    }
    return new Map([...typesByDeletedTypeId].map(([deletedTypeId, types]) => [deletedTypeId, [...types]]));
}

/**
 * A component type can be deleted while components still use it; such a type is rebuilt from the point-of-attack
 * types of those components and, when it is an uploaded image, the symbol of one of them.
 */
export function deletedComponentType(
    key: string,
    pointOfAttackTypes: string[],
    symbol?: string
): ProjectFileV1ComponentType {
    const componentType: ProjectFileV1ComponentType = {
        key,
        name: DELETED_COMPONENT_TYPE_NAME,
        pointsOfAttack: customComponentTypePointsOfAttack(pointOfAttackTypes).sort(),
    };
    if (symbol !== undefined && IMAGE_DATA_URL_PATTERN.test(symbol)) {
        componentType.symbol = symbol;
    }
    return componentType;
}
