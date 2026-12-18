import { useEffect, useMemo } from "react";
import type { USER_ROLES } from "#api/types/user-roles.types.ts";
import { useMembers } from "./use-addedMember.hook";

/** Loads the members once `canLoad` is true, so a user without access sends no request. */
export const useMembersList = (
    projectCatalogId: number,
    memberPath: string,
    memberRole: USER_ROLES | null,
    canLoad: boolean
) => {
    const { isAddedPending, items, loadAddedMembers, onConfirmDeleteMember } = useMembers();

    useEffect(() => {
        if (canLoad) {
            loadAddedMembers(projectCatalogId, memberPath);
        }
    }, [canLoad, projectCatalogId, memberPath, loadAddedMembers]);

    const filteredItems = useMemo(
        () => (memberRole != null ? items.filter((item) => item.role === memberRole) : items),
        [items, memberRole]
    );

    // Deterministic initial order; searching and per-column sorting are handled by the data grid.
    const sortedItems = useMemo(
        () => filteredItems.toSorted((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
        [filteredItems]
    );

    return {
        isPending: isAddedPending,
        onConfirmDeleteMember,
        members: sortedItems,
        // The unfiltered membership: ownership/emptiness rules must not change their
        // verdict just because a role filter hides rows from the list.
        allMembers: items,
    };
};
