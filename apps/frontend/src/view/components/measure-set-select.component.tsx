/**
 * @module measure-set-select.component - Defines the dropdown
 *     to pick the measure set of a measure.
 */
import { useId } from "react";
import { FormControl, FormHelperText, InputLabel, MenuItem, Select } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import type { MeasureSet } from "#api/types/measure-set.types.ts";

interface MeasureSetSelectProps {
    /** The selectable measure sets in display order. */
    measureSets: MeasureSet[];
    /** The id of the selected measure set or an empty string if none is selected. */
    value: number | "";
    onChange: (measureSetId: number) => void;
    label: string;
    /** Validation message. The select is shown in its error state when set. */
    errorMessage?: string | undefined;
    disabled?: boolean | undefined;
    "data-testid"?: string | undefined;
}

/**
 * Dropdown listing the measure sets of a project.
 *
 * @param {object} props - Selected value, options, label and change handler.
 * @returns React component for picking a measure set.
 */
export const MeasureSetSelect = ({
    measureSets,
    value,
    onChange,
    label,
    errorMessage,
    disabled,
    "data-testid": dataTestId,
}: MeasureSetSelectProps) => {
    const theme = useTheme();
    const labelId = useId();

    // The sets load asynchronously. Until the selected one is known, show the select empty
    // instead of handing MUI a value that has no matching option.
    const selectedValue = measureSets.some((measureSet) => measureSet.id === value) ? value : "";

    return (
        <FormControl fullWidth margin="normal" error={errorMessage !== undefined}>
            <InputLabel shrink sx={{ marginLeft: 1, fontSize: "1rem" }} id={labelId}>
                {label}
            </InputLabel>
            <Select
                disabled={disabled}
                labelId={labelId}
                label={label}
                value={selectedValue}
                onChange={(event) => onChange(Number(event.target.value))}
                data-testid={dataTestId}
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
                {measureSets.map((measureSet) => (
                    <MenuItem key={measureSet.id} value={measureSet.id}>
                        {measureSet.name}
                    </MenuItem>
                ))}
            </Select>
            <FormHelperText>{errorMessage}</FormHelperText>
        </FormControl>
    );
};
