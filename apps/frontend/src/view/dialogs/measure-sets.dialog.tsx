/**
 * @module measure-sets.dialog - Defines the dialog to
 *     manage the measure sets of a project.
 */

import ArrowDownward from "@mui/icons-material/ArrowDownward";
import ArrowUpward from "@mui/icons-material/ArrowUpward";
import Delete from "@mui/icons-material/Delete";
import { Box, Chip, DialogActions, DialogTitle, TextField, Typography } from "@mui/material";
import type { DialogProps } from "@mui/material/Dialog";
import { useMemo, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { checkUserRole, USER_ROLES } from "#api/types/user-roles.types.ts";
import { useAppSelector } from "#application/hooks/use-app-redux.hook.ts";
import { useConfirm } from "#application/hooks/use-confirm.hook.ts";
import { useMeasureSets, type MeasureSetMoveDirection } from "#application/hooks/use-measure-sets.hook.ts";
import { useMeasures } from "#application/hooks/use-measures.hook.ts";
import { Button } from "#view/components/button.component.tsx";
import { Dialog } from "#view/components/dialog.component.tsx";
import { IconButton } from "#view/components/icon-button.component.tsx";
import { MAX_NAME_LENGTH } from "#view/dialogs/validation-constants.ts";

interface MeasureSetsDialogProps extends DialogProps {
    projectId: number;
}

const textFieldSx = {
    "& .MuiOutlinedInput-notchedOutline": {
        borderRadius: 5,
        borderColor: "primary.main",
    },
    "& .MuiOutlinedInput-input": {
        paddingLeft: 3,
        fontSize: "0.875rem",
    },
    "& .MuiFormHelperText-root": {
        marginLeft: 2,
    },
};

/**
 * Validates the name of a measure set.
 *
 * @param name - The name as typed by the user.
 * @param otherNames - The names of the other measure sets of the project.
 * @param t - Translation function.
 * @returns The error message or undefined if the name is valid.
 */
const validateName = (name: string, otherNames: string[], t: TFunction): string | undefined => {
    const trimmed = name.trim();
    if (trimmed === "") {
        return t("errorMessages.nameRequired");
    }
    if (trimmed.length > MAX_NAME_LENGTH) {
        return t("errorMessages.nameTooLong");
    }
    if (otherNames.includes(trimmed)) {
        return t("errorMessages.nameNotUnique");
    }
    return undefined;
};

interface MeasureSetRowProps {
    measureSet: MeasureSet;
    measureCount: number;
    otherNames: string[];
    isFirst: boolean;
    isLast: boolean;
    canEdit: boolean;
    onRename: (measureSet: MeasureSet, name: string) => void;
    onMove: (measureSet: MeasureSet, direction: MeasureSetMoveDirection) => void;
    onDelete: (measureSet: MeasureSet, measureCount: number) => void;
}

const MeasureSetRow = ({
    measureSet,
    measureCount,
    otherNames,
    isFirst,
    isLast,
    canEdit,
    onRename,
    onMove,
    onDelete,
}: MeasureSetRowProps) => {
    const { t } = useTranslation("measuresPage");

    // `null` while the user is not editing. The field then shows the stored name.
    const [draft, setDraft] = useState<string | null>(null);
    // The edit ends as soon as the stored name changes, e.g. after the rename was saved.
    const [syncedName, setSyncedName] = useState(measureSet.name);
    if (syncedName !== measureSet.name) {
        setSyncedName(measureSet.name);
        setDraft(null);
    }

    const error = draft === null ? undefined : validateName(draft, otherNames, t);

    const commit = () => {
        if (draft === null) {
            return;
        }
        if (draft.trim() === measureSet.name) {
            setDraft(null);
            return;
        }
        if (error !== undefined) {
            return;
        }
        onRename(measureSet, draft.trim());
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === "Enter") {
            event.preventDefault();
            commit();
        } else if (event.key === "Escape" && draft !== null) {
            // Only reverts the edit; the dialog itself stays open.
            event.stopPropagation();
            setDraft(null);
        }
    };

    return (
        <Box
            data-testid="measure-sets-dialog_entry"
            sx={{ display: "flex", alignItems: "flex-start", gap: 1, paddingY: 0.5 }}
        >
            <TextField
                size="small"
                fullWidth
                autoComplete="off"
                disabled={!canEdit}
                value={draft ?? measureSet.name}
                error={error !== undefined}
                helperText={error ?? ""}
                onChange={(event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.value)}
                onBlur={commit}
                onKeyDown={handleKeyDown}
                sx={textFieldSx}
                slotProps={{
                    htmlInput: {
                        "aria-label": t("name"),
                        "data-testid": "measure-sets-dialog_entry_name-input",
                    },
                }}
            />
            <Box sx={{ display: "flex", alignItems: "center", height: 40, gap: 1, flexShrink: 0 }}>
                {measureSet.isDefault && (
                    <Chip
                        size="small"
                        color="primary"
                        label={t("measureSets.defaultBadge")}
                        data-testid="measure-sets-dialog_entry_default-badge"
                    />
                )}
                <Typography
                    data-testid="measure-sets-dialog_entry_measure-count"
                    sx={{ fontSize: "0.75rem", minWidth: 80, textAlign: "right" }}
                >
                    {t("measureSets.measureCount", { count: measureCount })}
                </Typography>
                {canEdit && (
                    <>
                        <IconButton
                            title={t("measureSets.moveUp")}
                            disabled={isFirst}
                            onClick={() => onMove(measureSet, "up")}
                            data-testid="measure-sets-dialog_entry_move-up-button"
                        >
                            <ArrowUpward sx={{ fontSize: 18 }} />
                        </IconButton>
                        <IconButton
                            title={t("measureSets.moveDown")}
                            disabled={isLast}
                            onClick={() => onMove(measureSet, "down")}
                            data-testid="measure-sets-dialog_entry_move-down-button"
                        >
                            <ArrowDownward sx={{ fontSize: 18 }} />
                        </IconButton>
                        <IconButton
                            title={
                                measureSet.isDefault ? t("measureSets.deleteDefaultDisabled") : t("measureSets.delete")
                            }
                            hoverColor="error"
                            disabled={measureSet.isDefault}
                            onClick={() => onDelete(measureSet, measureCount)}
                            data-testid="measure-sets-dialog_entry_delete-button"
                        >
                            <Delete sx={{ fontSize: 18 }} />
                        </IconButton>
                    </>
                )}
            </Box>
        </Box>
    );
};

/**
 * Creates a dialog to add, rename, reorder and delete the measure sets of a project.
 *
 * @param {number} projectId - The id of the current project.
 * @param {object} props - Dialog properties.
 * @returns React component for the measure sets dialog.
 */
const MeasureSetsDialog = ({ projectId, ...props }: MeasureSetsDialogProps) => {
    const navigate = useNavigate();
    const { t } = useTranslation("measuresPage");
    const { openConfirm } = useConfirm<MeasureSet>();
    const userRole = useAppSelector((state) => state.projects.current?.role);
    const canEdit = checkUserRole(userRole, USER_ROLES.EDITOR);

    const {
        items: measureSets,
        defaultMeasureSet,
        createMeasureSet,
        renameMeasureSet,
        moveMeasureSet,
        deleteMeasureSet,
    } = useMeasureSets({ projectId });
    const { items: measures } = useMeasures({ projectId });

    const measureCounts = useMemo(() => {
        const counts = new Map<number, number>();
        for (const measure of measures) {
            counts.set(measure.measureSetId, (counts.get(measure.measureSetId) ?? 0) + 1);
        }
        return counts;
    }, [measures]);

    const [newName, setNewName] = useState("");
    const [newNameError, setNewNameError] = useState<string | undefined>(undefined);

    const closeDialog = () => {
        navigate(`/projects/${projectId}/measures`);
    };

    const handleAdd = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const error = validateName(
            newName,
            measureSets.map((measureSet) => measureSet.name),
            t
        );
        if (error !== undefined) {
            setNewNameError(error);
            return;
        }
        createMeasureSet(newName.trim());
        setNewName("");
        setNewNameError(undefined);
    };

    const handleChangeNewName = (event: ChangeEvent<HTMLInputElement>) => {
        setNewName(event.target.value);
        setNewNameError(undefined);
    };

    const handleDelete = (measureSet: MeasureSet, measureCount: number) => {
        openConfirm({
            state: measureSet,
            message:
                measureCount > 0
                    ? t("measureSets.deleteMessageWithMeasures", {
                          count: measureCount,
                          name: measureSet.name,
                          defaultName: defaultMeasureSet?.name ?? "",
                      })
                    : t("measureSets.deleteMessage", { name: measureSet.name }),
            cancelText: t("cancelBtn"),
            acceptText: t("deleteBtn"),
            onAccept: (measureSetToDelete) => {
                deleteMeasureSet(measureSetToDelete);
            },
        });
    };

    return (
        <Dialog
            onClose={(_event, reason) => {
                if (reason === "backdropClick") {
                    closeDialog();
                }
            }}
            maxWidth="sm"
            fullWidth
            {...props}
            open={true}
        >
            <DialogTitle
                sx={{
                    padding: 0,
                    fontSize: "0.875rem",
                    marginBottom: 1,
                    fontWeight: "bold",
                }}
            >
                {t("measureSets.title")}
            </DialogTitle>
            <Typography sx={{ fontSize: "0.75rem", marginBottom: 2 }}>{t("measureSets.description")}</Typography>
            <Box data-testid="measure-sets-dialog_list" sx={{ display: "flex", flexDirection: "column" }}>
                {measureSets.map((measureSet, index) => (
                    <MeasureSetRow
                        key={measureSet.id}
                        measureSet={measureSet}
                        measureCount={measureCounts.get(measureSet.id) ?? 0}
                        otherNames={measureSets
                            .filter((other) => other.id !== measureSet.id)
                            .map((other) => other.name)}
                        isFirst={index === 0}
                        isLast={index === measureSets.length - 1}
                        canEdit={canEdit}
                        onRename={renameMeasureSet}
                        onMove={moveMeasureSet}
                        onDelete={handleDelete}
                    />
                ))}
            </Box>
            {canEdit && (
                <Box
                    component="form"
                    onSubmit={handleAdd}
                    noValidate
                    sx={{ display: "flex", alignItems: "flex-start", gap: 1, marginTop: 2 }}
                >
                    <TextField
                        size="small"
                        fullWidth
                        autoComplete="off"
                        label={t("measureSets.newName")}
                        value={newName}
                        error={newNameError !== undefined}
                        helperText={newNameError ?? ""}
                        onChange={handleChangeNewName}
                        sx={textFieldSx}
                        slotProps={{
                            inputLabel: { shrink: true, sx: { marginLeft: 1 } },
                            htmlInput: { "data-testid": "measure-sets-dialog_new-name-input" },
                        }}
                    />
                    <Button
                        type="submit"
                        sx={{ marginRight: 0, height: 40 }}
                        data-testid="measure-sets-dialog_add-button"
                    >
                        {t("addBtn")}
                    </Button>
                </Box>
            )}
            <DialogActions sx={{ padding: 0, paddingTop: 1.5 }}>
                <Button
                    variant="contained"
                    sx={{ marginRight: 0 }}
                    onClick={closeDialog}
                    data-testid="measure-sets-dialog_close-button"
                >
                    {t("measureSets.closeBtn")}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default MeasureSetsDialog;
