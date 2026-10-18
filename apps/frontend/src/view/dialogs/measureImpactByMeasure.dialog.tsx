/**
 * @module measureImpact.dialog - Defines the dialog
 *     for the measures under risk.
 */

import { formatReference } from "#utils/reference.ts";
import {
    Box,
    Checkbox,
    DialogActions,
    DialogTitle,
    FormControl,
    FormControlLabel,
    FormHelperText,
    InputAdornment,
    InputLabel,
    MenuItem,
    Select,
    Tooltip,
    Typography,
} from "@mui/material";
import type { DialogProps } from "@mui/material/Dialog";
import { useTheme } from "@mui/material/styles";
import Add from "@mui/icons-material/Add";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import SelectBoxCategorySubHeader from "#view/components/selectBox-CategorySubHeader.tsx";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate, useLocation } from "react-router";
import { useDialog } from "#application/hooks/use-dialog.hook.ts";
import { useAppDispatch } from "#application/hooks/use-app-redux.hook.ts";
import { MeasureImpactsActions } from "#application/actions/measureImpacts.actions.ts";
import { Button } from "#view/components/button.component.tsx";
import { Dialog } from "#view/components/dialog.component.tsx";
import { DialogTextField } from "#view/components/dialog.textfield.component.tsx";
import { useMeasureSuggestions } from "#application/hooks/use-measureSuggestions.ts";
import { DescriptionTextField } from "#view/components/description-textfield.component.tsx";
import type { Project } from "#api/types/project.types.ts";
import type { MeasureImpact } from "#api/types/measure-impact.types.ts";
import type { DialogValue } from "#application/reducers/dialogs.reducer.ts";
import type { CatalogMeasure } from "#api/types/catalog-measure.types.ts";
import type { ExtendedThreat } from "#api/types/threat.types.ts";

export type ApplyMeasureThreat = ExtendedThreat & { damage: number };

interface FormValues {
    id: number | undefined;
    measureId: number | "";
    description: string;
    setsOutOfScope: boolean;
    impactsProbability: boolean;
    probability: number | "" | null;
    impactsDamage: boolean;
    damage: number | "" | null;
}

interface MeasureImpactFormValues extends FormValues, Omit<MeasureImpact, keyof FormValues>, DialogValue {}

interface MeasureImpactByMeasureDialogProps extends DialogProps {
    project: Project;
    threat: ApplyMeasureThreat;
    measureImpact: MeasureImpact | null;
    onApplied?: () => void;
}

/**
 * Creates a dialog for the measures.
 *
 * @param {object} project - The current project data.
 * @param {boolean} measureData - The data of the measure.
 * @param {object} props - Dialog properties.
 * @returns React component for the measure dialog.
 */
const MeasureImpactByMeasureDialog = ({
    project,
    threat,
    measureImpact,
    onApplied,
    ...props
}: MeasureImpactByMeasureDialogProps) => {
    const navigate = useNavigate();
    const location = useLocation();
    const dispatch = useAppDispatch();
    const { values: preselectedValues, cancelDialog } = useDialog<MeasureImpactFormValues | null>("measureImpacts");
    const { suggestedMeasures, appliedMeasures, filteredCatalogMeasures, remainingMeasures } = useMeasureSuggestions({
        selectedThreat: threat,
        projectId: project.id,
        catalogId: project.catalogId,
    });

    const disableSelect = !!measureImpact;
    const referencedMeasure = [...appliedMeasures, ...suggestedMeasures, ...remainingMeasures].find(
        (measure) => measure.id === measureImpact?.measureId
    );
    const [measureSelectOpen, setMeasureSelectOpen] = useState(false);

    const {
        register,
        getValues,
        setValue,
        handleSubmit,
        control,
        formState: { errors },
    } = useForm<MeasureImpactFormValues>({
        defaultValues: {
            ...measureImpact,
            id: measureImpact?.id,
            measureId: measureImpact?.measureId ?? "",
            description: measureImpact?.description ?? "",
            setsOutOfScope: measureImpact?.setsOutOfScope ?? false,
            impactsProbability: measureImpact?.impactsProbability ?? false,
            probability: measureImpact?.probability ?? "",
            impactsDamage: measureImpact?.impactsDamage ?? false,
            damage: measureImpact?.damage ?? "",
        },
    });

    //update when the new preselect is set
    useEffect(() => {
        if (preselectedValues?.measureId) {
            setValue("measureId", preselectedValues.measureId);
        }
    }, [setValue, preselectedValues]);

    const [outOfScopeCheckbox, setOutOfScopeCheckbox] = useState(getValues("setsOutOfScope"));
    const [probabilityCheckbox, setProbabilityCheckbox] = useState(getValues("impactsProbability"));
    const [damageCheckbox, setDamageCheckbox] = useState(getValues("impactsDamage"));

    const { t } = useTranslation("applyMeasureDialogPage");
    const theme = useTheme();

    /**
     * Cancel a dialog and closes it.
     * @event Button#onClick
     */
    const handleCancelDialog = () => {
        closeDialog();
    };

    /**
     * Lets the user edit a measureImpact
     *
     * @event Box#onSubmit
     * @param {object} data - Data of the measure.
     */
    const handleConfirmDialog = async (data: MeasureImpactFormValues) => {
        const payload = {
            ...data,
            probability: data.setsOutOfScope || !data.impactsProbability ? null : data.probability,
            damage: data.setsOutOfScope || !data.impactsDamage ? null : data.damage,
            threatId: threat.id,
            projectId: project.id,
        };
        try {
            if (payload.id != null) {
                await dispatch(
                    MeasureImpactsActions.updateMeasureImpact(
                        payload as Parameters<typeof MeasureImpactsActions.updateMeasureImpact>[0]
                    )
                ).unwrap();
            } else {
                await dispatch(
                    MeasureImpactsActions.createMeasureImpact(
                        payload as Parameters<typeof MeasureImpactsActions.createMeasureImpact>[0]
                    )
                ).unwrap();
            }
            onApplied?.();
            closeDialog();
        } catch {
            // handled globally; keep the dialog open so the user can retry
        }
    };

    /**
     * Closes the dialog. Clears the measureImpacts dialog namespace first — the
     * save-measure flow preselects a measureId there, and a leftover value would
     * pre-fill the next dialog open from any path.
     */
    const closeDialog = () => {
        cancelDialog();
        navigate(-1);
    };

    const measuresAddRoute = `${location.pathname}/measures/add`;

    const handleImplementCatalogMeasure = (event: React.MouseEvent<HTMLElement>, catalogMeasure: CatalogMeasure) => {
        event.preventDefault();
        event.stopPropagation();
        navigate(measuresAddRoute, {
            state: {
                measure: {
                    active: false,
                    name: catalogMeasure.name,
                    catalogMeasureId: catalogMeasure.id,
                    description: catalogMeasure.description,
                    scheduledAt: undefined,
                    projectId: project.id,
                },
                project,
            },
        });
    };

    const handleNewBlankMeasure = (event: React.MouseEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setMeasureSelectOpen(false);
        navigate(measuresAddRoute, {
            state: {
                measure: {
                    active: false,
                    scheduledAt: undefined,
                    projectId: project.id,
                },
                project,
            },
        });
    };

    return (
        <Dialog
            onClose={(_event, reason) => {
                if (reason === "backdropClick") {
                    handleCancelDialog?.();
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
                {t("applyMeasure")} {threat.name}
            </DialogTitle>
            <Box
                component="form"
                sx={{ display: "flex", flexDirection: "column" }}
                onSubmit={handleSubmit(handleConfirmDialog)}
            >
                {referencedMeasure && (
                    <Typography
                        style={{
                            fontSize: "small",
                            fontStyle: "italic",
                            textAlign: "right",
                        }}
                    >
                        ID: {formatReference("measure", referencedMeasure.number)}
                    </Typography>
                )}
                <Box sx={{ display: "flex", alignItems: "center", mt: 2, mb: 1 }}>
                    <FormControl fullWidth error={!!errors?.measureId} data-testid="measureIdError">
                        <InputLabel shrink sx={{ marginLeft: 1, fontSize: "1rem" }} id="select-measureId-label">
                            {t("measure")}
                        </InputLabel>
                        <Controller
                            name="measureId"
                            control={control}
                            rules={{
                                required: t("errorMessages.measureRequired"),
                            }}
                            render={({ field: { onChange, value } }) => (
                                <Select
                                    disabled={disableSelect}
                                    labelId="select-measureId-label"
                                    id="select-measure"
                                    label={t("measure")}
                                    multiple={false}
                                    value={value}
                                    data-testid="apply-measure-modal_measure-select"
                                    open={measureSelectOpen}
                                    onOpen={() => setMeasureSelectOpen(true)}
                                    onClose={() => setMeasureSelectOpen(false)}
                                    {...register("measureId", {
                                        validate: (value) => value != null,
                                        valueAsNumber: true,
                                    })}
                                    onChange={onChange}
                                    MenuProps={{
                                        slotProps: {
                                            paper: {
                                                sx: {
                                                    bgcolor: "background.mainIntransparent",
                                                    borderRadius: 5,
                                                    "*": {
                                                        fontSize: "0.875rem !important",
                                                    },
                                                },
                                            },
                                        },
                                    }}
                                    sx={{
                                        fieldset: {
                                            borderRadius: 5,
                                            borderColor: "primary.main",
                                        },
                                        legend: {
                                            marginLeft: 1,
                                            maxWidth: "100%",
                                        },
                                        ".MuiSelect-select": {
                                            paddingLeft: 3,
                                            fontSize: "0.875rem",
                                            "&:focus + input + svg + fieldset": {
                                                borderWidth: "1px !important",
                                            },
                                        },
                                        ".MuiSelect-iconOpen + fieldset": {
                                            borderWidth: "1px !important",
                                            borderColor: `${theme.vars.palette.secondary.main} !important`,
                                        },
                                    }}
                                >
                                    <SelectBoxCategorySubHeader>
                                        <Button
                                            endIcon={<Add />}
                                            onClick={(event) => handleNewBlankMeasure(event)}
                                            data-testid="apply-measure-modal_add-new-measure-button"
                                        >
                                            {t("newMeasure")}
                                        </Button>
                                    </SelectBoxCategorySubHeader>
                                    <SelectBoxCategorySubHeader>{t("suggestedMeasures")}:</SelectBoxCategorySubHeader>
                                    {suggestedMeasures.map((measure) => {
                                        return (
                                            <MenuItem key={measure.id} value={measure.id}>
                                                {measure.name}
                                            </MenuItem>
                                        );
                                    })}
                                    <SelectBoxCategorySubHeader>{t("catalogMeasures")}:</SelectBoxCategorySubHeader>
                                    {filteredCatalogMeasures.map((catalogMeasure) => (
                                        <MenuItem
                                            key={catalogMeasure.id}
                                            onClick={(event) => handleImplementCatalogMeasure(event, catalogMeasure)}
                                        >
                                            {catalogMeasure.name}
                                        </MenuItem>
                                    ))}
                                    <SelectBoxCategorySubHeader>{t("otherMeasures")}:</SelectBoxCategorySubHeader>
                                    {remainingMeasures.map((measure) => {
                                        return (
                                            <MenuItem key={measure.id} value={measure.id}>
                                                {measure.name}
                                            </MenuItem>
                                        );
                                    })}
                                    <SelectBoxCategorySubHeader>{t("appliedMeasures")}:</SelectBoxCategorySubHeader>
                                    {appliedMeasures.map((measure) => {
                                        return (
                                            <MenuItem key={measure.id} value={measure.id} disabled={true}>
                                                {measure.name}
                                            </MenuItem>
                                        );
                                    })}
                                </Select>
                            )}
                        />
                        <FormHelperText>{errors?.measureId?.message}</FormHelperText>
                    </FormControl>
                </Box>

                <DescriptionTextField
                    register={register}
                    error={errors?.description}
                    placeholder={t("placeholder-description")}
                    rows={2}
                    data-testid="apply-measure-modal_description-input"
                />
                <Box
                    sx={{
                        display: "flex",
                        alignItems: "flex-start",
                    }}
                >
                    <FormControlLabel
                        control={
                            <Controller
                                name={"setsOutOfScope"}
                                control={control}
                                render={({ field: props }) => (
                                    <Checkbox
                                        {...props}
                                        checked={props.value}
                                        data-testid="apply-measure-modal_out-of-scope-checkbox"
                                        onChange={(event) => {
                                            props.onChange(event.target.checked);
                                            setOutOfScopeCheckbox(!outOfScopeCheckbox);
                                            if (event.target.checked) {
                                                setValue("damage", "");
                                                setValue("probability", "");
                                                setValue("impactsDamage", false);
                                                setDamageCheckbox(false);
                                                setValue("impactsProbability", false);
                                                setProbabilityCheckbox(false);
                                            }
                                        }}
                                    />
                                )}
                            />
                        }
                        sx={{
                            marginBottom: 3,
                            ".MuiFormControlLabel-label": {
                                fontSize: "0.875rem",
                            },
                        }}
                        label={t("setsOutOfScope")}
                    />
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                    <FormControlLabel
                        control={
                            <Controller
                                name={"impactsProbability"}
                                control={control}
                                render={({ field: props }) => (
                                    <Checkbox
                                        {...props}
                                        checked={props.value}
                                        disabled={outOfScopeCheckbox}
                                        data-testid="apply-measure-modal_impacts-probability-checkbox"
                                        onChange={(event) => {
                                            props.onChange(event.target.checked);
                                            setProbabilityCheckbox(!probabilityCheckbox);
                                        }}
                                    />
                                )}
                            />
                        }
                        sx={{
                            marginBottom: 3,
                            ".MuiFormControlLabel-label": {
                                fontSize: "0.875rem",
                            },
                        }}
                        label={t("impactsProbability")}
                    />
                    <DialogTextField
                        sx={{
                            marginLeft: 1,
                            width: 300,
                            "& .info-adornment": {
                                opacity: 0,
                                visibility: "hidden",
                                color: outOfScopeCheckbox || !probabilityCheckbox ? "grey.400" : "primary.main",
                            },
                            "&:hover .info-adornment, & .MuiOutlinedInput-root.Mui-focused .info-adornment": {
                                visibility: "visible",
                                opacity: 1,
                            },
                        }}
                        disabled={outOfScopeCheckbox || !probabilityCheckbox}
                        placeholder={String(threat.probability)}
                        label={t("probability") + " (" + t("gross") + " " + threat.probability + ")"}
                        type="number"
                        margin="normal"
                        data-testid="apply-measure-modal_probability-input"
                        {...register("probability", {
                            required: {
                                value: !outOfScopeCheckbox && probabilityCheckbox,
                                message: t("errorMessages.probabilityRequired"),
                            },
                            valueAsNumber: true,
                            min: {
                                value: 1,
                                message: t("errorMessages.probabilityMin"),
                            },
                            max: {
                                value: 5,
                                message: t("errorMessages.probabilityMax"),
                            },
                        })}
                        error={!!errors?.probability}
                        helperText={errors?.probability?.message}
                        slotProps={{
                            input: {
                                endAdornment: (
                                    <InputAdornment position="end">
                                        <Tooltip
                                            title={
                                                <>
                                                    1 - {t("probabilities.1.name")} <br />{" "}
                                                    {t("probabilities.1.description")} <br />
                                                    <br />2 - {t("probabilities.2.name")} <br />{" "}
                                                    {t("probabilities.2.description")} <br />
                                                    <br />3 - {t("probabilities.3.name")} <br />{" "}
                                                    {t("probabilities.3.description")} <br />
                                                    <br />4 - {t("probabilities.4.name")} <br />{" "}
                                                    {t("probabilities.4.description")} <br />
                                                    <br />5 - {t("probabilities.5.name")} <br />{" "}
                                                    {t("probabilities.5.description")} <br />
                                                </>
                                            }
                                        >
                                            <InfoOutlined
                                                className="info-adornment"
                                                sx={{
                                                    "&:hover": {
                                                        color: `${theme.vars.palette.secondary.main} !important`,
                                                    },
                                                }}
                                            />
                                        </Tooltip>
                                    </InputAdornment>
                                ),
                            },
                        }}
                    />
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                    <FormControlLabel
                        control={
                            <Controller
                                name={"impactsDamage"}
                                control={control}
                                render={({ field: props }) => (
                                    <Checkbox
                                        {...props}
                                        checked={props.value}
                                        disabled={outOfScopeCheckbox}
                                        data-testid="apply-measure-modal_impacts-damage-checkbox"
                                        onChange={(event) => {
                                            props.onChange(event.target.checked);
                                            setDamageCheckbox(!damageCheckbox);
                                        }}
                                    />
                                )}
                            />
                        }
                        sx={{
                            marginBottom: 3,
                            ".MuiFormControlLabel-label": {
                                fontSize: "0.875rem",
                            },
                        }}
                        label={t("impactsDamage")}
                    />
                    <DialogTextField
                        sx={{
                            marginLeft: 1,
                            width: 300,
                            "& .info-adornment": {
                                opacity: 0,
                                visibility: "hidden",
                                color: outOfScopeCheckbox || !damageCheckbox ? "grey.400" : "primary.main",
                            },
                            "&:hover .info-adornment, & .MuiOutlinedInput-root.Mui-focused .info-adornment": {
                                visibility: "visible",
                                opacity: 1,
                            },
                        }}
                        disabled={outOfScopeCheckbox || !damageCheckbox}
                        placeholder={String(threat.damage)}
                        label={t("damage") + " (" + t("gross") + " " + threat.damage + ")"}
                        type="number"
                        margin="normal"
                        data-testid="apply-measure-modal_damage-input"
                        {...register("damage", {
                            required: {
                                value: !outOfScopeCheckbox && damageCheckbox,
                                message: t("errorMessages.damageRequired"),
                            },
                            valueAsNumber: true,
                            min: {
                                value: 1,
                                message: t("errorMessages.damageMin"),
                            },
                            max: {
                                value: 5,
                                message: t("errorMessages.damageMax"),
                            },
                        })}
                        error={!!errors?.damage}
                        helperText={errors?.damage?.message}
                        slotProps={{
                            input: {
                                endAdornment: (
                                    <InputAdornment position="end">
                                        <Tooltip
                                            title={
                                                <>
                                                    1 - {t("damages.1.name")}
                                                    <br />
                                                    {t("damages.1.description")}
                                                    <br />
                                                    <br />2 - {t("damages.2.name")}
                                                    <br />
                                                    {t("damages.2.description")}
                                                    <br />
                                                    <br />3 - {t("damages.3.name")}
                                                    <br />
                                                    {t("damages.3.description")}
                                                    <br />
                                                    <br />4 - {t("damages.4.name")}
                                                    <br />
                                                    {t("damages.4.description")}
                                                    <br />
                                                    <br />5 - {t("damages.5.name")}
                                                    <br />
                                                    {t("damages.5.description")}
                                                    <br />
                                                </>
                                            }
                                        >
                                            <InfoOutlined
                                                className="info-adornment"
                                                sx={{
                                                    "&:hover": {
                                                        color: `${theme.vars.palette.secondary.main} !important`,
                                                    },
                                                }}
                                            />
                                        </Tooltip>
                                    </InputAdornment>
                                ),
                            },
                        }}
                    />
                </Box>
                <DialogActions
                    sx={{
                        paddingRight: 0,
                        paddingBottom: 0,
                        paddingTop: 1.5,
                        paddingLeft: 0,
                    }}
                >
                    <Button
                        variant="contained"
                        sx={{ marginRight: 0 }}
                        onClick={handleCancelDialog}
                        data-testid="apply-measure-modal_cancel-button"
                    >
                        {t("cancelBtn")}
                    </Button>
                    <Button
                        type="submit"
                        sx={{ marginRight: 0 }}
                        variant="contained"
                        color="success"
                        data-testid="apply-measure-modal_save-button"
                    >
                        {t("saveBtn")}
                    </Button>
                </DialogActions>
            </Box>
        </Dialog>
    );
};

export default MeasureImpactByMeasureDialog;
