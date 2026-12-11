/**
 * @module measure-sets.dialog - Defines the dialog to
 *     manage the measure sets of a project.
 */

import ArrowDownward from "@mui/icons-material/ArrowDownward";
import ArrowUpward from "@mui/icons-material/ArrowUpward";
import Delete from "@mui/icons-material/Delete";
import { Box, Chip, DialogActions, DialogTitle, Typography } from "@mui/material";
import type { DialogProps } from "@mui/material/Dialog";
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { MeasureSet } from "#api/types/measure-set.types.ts";
import { checkUserRole, USER_ROLES } from "#api/types/user-roles.types.ts";
import { useAppSelector } from "#application/hooks/use-app-redux.hook.ts";
import { useConfirm } from "#application/hooks/use-confirm.hook.ts";
import {
    useMeasureSets,
    type MeasureSetDetails,
    type MeasureSetMoveDirection,
} from "#application/hooks/use-measure-sets.hook.ts";
import { useMeasures } from "#application/hooks/use-measures.hook.ts";
import { Button } from "#view/components/button.component.tsx";
import { Dialog } from "#view/components/dialog.component.tsx";
import { DialogTextField } from "#view/components/dialog.textfield.component.tsx";
import { IconButton } from "#view/components/icon-button.component.tsx";
import { MAX_MEASURE_SET_DESCRIPTION_LENGTH, MAX_MEASURE_SET_NAME_LENGTH } from "#view/dialogs/validation-constants.ts";
import { getNameError } from "#utils/validate-name.ts";

interface MeasureSetsDialogProps extends DialogProps {
    projectId: number;
}

const helperTextSx = { "& .MuiFormHelperText-root": { marginLeft: 2 } };
const nameFieldSx = { ...helperTextSx, width: "11rem", flexShrink: 0 };
const descriptionFieldSx = { ...helperTextSx, flex: 1, minWidth: 0 };
// The count has a width of its own whatever its number, so the description fields of all sets
// are equally long. Only the default set has a badge and its field is shorter by that.
const measureCountSx = {
    fontSize: "0.75rem",
    width: "7.5rem",
    flexShrink: 0,
    textAlign: "right",
    whiteSpace: "nowrap",
};

/**
 * Validates the name of a measure set with the rules of the `NameTextField`.
 * The fields of this dialog are edited inline and saved on blur or enter instead of
 * on submit of a react-hook-form form, so they cannot use the `NameTextField` itself.
 *
 * @param name - The name as typed by the user. Surrounding whitespace is stored trimmed.
 * @param otherNames - The names of the other measure sets of the project.
 * @param t - Translation function.
 * @returns The error message or undefined if the name is valid.
 */
const validateName = (name: string, otherNames: string[], t: TFunction): string | undefined => {
    const nameError = getNameError(
        name.trim(),
        (trimmedName) => otherNames.includes(trimmedName),
        MAX_MEASURE_SET_NAME_LENGTH
    );
    return nameError === undefined
        ? undefined
        : t(`errorMessages.${nameError}`, { maxLength: MAX_MEASURE_SET_NAME_LENGTH });
};

interface MeasureSetRowProps {
    measureSet: MeasureSet;
    measureCount: number;
    otherNames: string[];
    isFirst: boolean;
    isLast: boolean;
    canEdit: boolean;
    onUpdate: (measureSet: MeasureSet, details: MeasureSetDetails) => void;
    /** Reports whether the name being typed is invalid, so the dialog does not close over it. */
    onNameInvalidChange: (measureSetId: number, isInvalid: boolean) => void;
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
    onUpdate,
    onNameInvalidChange,
    onMove,
    onDelete,
}: MeasureSetRowProps) => {
    const { t } = useTranslation("measuresPage");

    // `null` while the user is not editing. The field then shows the stored value.
    const [nameDraft, setNameDraft] = useState<string | null>(null);
    const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null);
    // An edit ends as soon as its stored value changes, e.g. after the update was saved.
    const [syncedName, setSyncedName] = useState(measureSet.name);
    if (syncedName !== measureSet.name) {
        setSyncedName(measureSet.name);
        setNameDraft(null);
    }
    const [syncedDescription, setSyncedDescription] = useState(measureSet.description);
    if (syncedDescription !== measureSet.description) {
        setSyncedDescription(measureSet.description);
        setDescriptionDraft(null);
    }

    const nameError = nameDraft === null ? undefined : validateName(nameDraft, otherNames, t);

    const isNameInvalid = nameError !== undefined;
    useEffect(() => {
        onNameInvalidChange(measureSet.id, isNameInvalid);
        return () => onNameInvalidChange(measureSet.id, false);
    }, [measureSet.id, isNameInvalid, onNameInvalidChange]);

    // Saves the whole row, so a field that is not being edited keeps the value the user last saw.
    const commit = () => {
        if (nameDraft === null && descriptionDraft === null) {
            return;
        }
        const name = (nameDraft ?? measureSet.name).trim();
        const description = (descriptionDraft ?? measureSet.description).trim();
        if (name === measureSet.name && description === measureSet.description) {
            setNameDraft(null);
            setDescriptionDraft(null);
            return;
        }
        if (nameError !== undefined) {
            return;
        }
        onUpdate(measureSet, { name, description });
    };

    const createKeyDownHandler = (isEditing: boolean, revert: () => void) => (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === "Enter") {
            event.preventDefault();
            commit();
        } else if (event.key === "Escape" && isEditing) {
            // Only reverts the edit; the dialog itself stays open.
            event.stopPropagation();
            revert();
        }
    };

    return (
        <Box
            data-testid="measure-sets-dialog_entry"
            sx={{ display: "flex", alignItems: "flex-start", gap: 1, paddingY: 0.5 }}
        >
            <DialogTextField
                size="small"
                autoComplete="off"
                disabled={!canEdit}
                value={nameDraft ?? measureSet.name}
                error={nameError !== undefined}
                helperText={nameError ?? ""}
                onChange={(event: ChangeEvent<HTMLInputElement>) => setNameDraft(event.target.value)}
                onBlur={commit}
                onKeyDown={createKeyDownHandler(nameDraft !== null, () => setNameDraft(null))}
                sx={nameFieldSx}
                slotProps={{
                    htmlInput: {
                        "aria-label": t("name"),
                        "data-testid": "measure-sets-dialog_entry_name-input",
                    },
                }}
            />
            <DialogTextField
                size="small"
                autoComplete="off"
                disabled={!canEdit}
                value={descriptionDraft ?? measureSet.description}
                onChange={(event: ChangeEvent<HTMLInputElement>) => setDescriptionDraft(event.target.value)}
                onBlur={commit}
                onKeyDown={createKeyDownHandler(descriptionDraft !== null, () => setDescriptionDraft(null))}
                sx={descriptionFieldSx}
                slotProps={{
                    htmlInput: {
                        "aria-label": t("measureSets.descriptionLabel"),
                        "data-testid": "measure-sets-dialog_entry_description-input",
                        maxLength: MAX_MEASURE_SET_DESCRIPTION_LENGTH,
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
                <Typography data-testid="measure-sets-dialog_entry_measure-count" sx={measureCountSx}>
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
 * Creates a dialog to add, edit, reorder and delete the measure sets of a project.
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
        updateMeasureSet,
        moveMeasureSet,
        deleteMeasureSet,
    } = useMeasureSets({ projectId });
    const { measureCountByMeasureSetId } = useMeasures({ projectId });

    const [newName, setNewName] = useState("");
    const [newNameError, setNewNameError] = useState<string | undefined>(undefined);
    const [newDescription, setNewDescription] = useState("");

    // The sets whose typed name is rejected. Closing the dialog would silently drop what was typed,
    // so it stays open until each of them is corrected or reverted.
    const [invalidNameIds, setInvalidNameIds] = useState<ReadonlySet<number>>(new Set());
    const hasInvalidName = invalidNameIds.size > 0;
    const handleNameInvalidChange = useCallback((measureSetId: number, isInvalid: boolean) => {
        setInvalidNameIds((current) => {
            if (current.has(measureSetId) === isInvalid) {
                return current;
            }
            const next = new Set(current);
            if (isInvalid) {
                next.add(measureSetId);
            } else {
                next.delete(measureSetId);
            }
            return next;
        });
    }, []);

    const closeDialog = () => {
        if (hasInvalidName) {
            return;
        }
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
        createMeasureSet({ name: newName.trim(), description: newDescription.trim() });
        setNewName("");
        setNewNameError(undefined);
        setNewDescription("");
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
            maxWidth="md"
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
                        measureCount={measureCountByMeasureSetId.get(measureSet.id) ?? 0}
                        otherNames={measureSets
                            .filter((other) => other.id !== measureSet.id)
                            .map((other) => other.name)}
                        isFirst={index === 0}
                        isLast={index === measureSets.length - 1}
                        canEdit={canEdit}
                        onUpdate={updateMeasureSet}
                        onNameInvalidChange={handleNameInvalidChange}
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
                    <DialogTextField
                        size="small"
                        autoComplete="off"
                        label={t("measureSets.newName")}
                        value={newName}
                        error={newNameError !== undefined}
                        helperText={newNameError ?? ""}
                        onChange={handleChangeNewName}
                        sx={nameFieldSx}
                        slotProps={{ htmlInput: { "data-testid": "measure-sets-dialog_new-name-input" } }}
                    />
                    <DialogTextField
                        size="small"
                        autoComplete="off"
                        label={t("measureSets.newDescription")}
                        value={newDescription}
                        onChange={(event: ChangeEvent<HTMLInputElement>) => setNewDescription(event.target.value)}
                        sx={descriptionFieldSx}
                        slotProps={{
                            htmlInput: {
                                "data-testid": "measure-sets-dialog_new-description-input",
                                maxLength: MAX_MEASURE_SET_DESCRIPTION_LENGTH,
                            },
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
                    disabled={hasInvalidName}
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
