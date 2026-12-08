import type { MeasureSetToggle, TimelineData } from "#application/hooks/use-matrix.hook.ts";
import { Tooltip } from "#view/components/tooltip.component.tsx";
import { Box, Checkbox, FormControlLabel, Slider, type BoxProps, type SxProps, type Theme } from "@mui/material";
import { styled } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

/** The widest a measure set name may get below its mark. Longer names are cut off. */
const MARK_LABEL_MAX_WIDTH = "6rem";

const TimeSlider = styled(Slider)(({ theme }) => ({
    height: 2,
    // Room for the checkboxes of the measure sets, which hang below the marks.
    marginBottom: theme.spacing(9),
    "& .MuiSlider-thumb": {
        height: 25,
        width: 3,
        backgroundColor: theme.vars.palette.primary.main,
        boxShadow: "none",
        borderRadius: 2,
    },
    "& .MuiSlider-valueLabel": {
        fontSize: 16,
        fontWeight: "normal",
        backgroundColor: "unset",
        color: theme.vars.palette.text.primary,
        "&:before": {
            display: "none",
        },
        "& *": {
            background: "transparent",
            color: "text.primary",
        },
    },
    "& .MuiSlider-track": {
        border: "none",
    },
    "& .MuiSlider-rail": {
        opacity: 1, // 0.5,
        height: 2,
        backgroundColor: theme.vars.palette.primary.main,
        borderRadius: 2,
    },
    "& .MuiSlider-mark": {
        backgroundColor: theme.vars.palette.primary.main,
        height: 24,
        width: 2,
        "::before": {
            display: "inline-block",
            content: '" "',
            width: 22,
            height: 35,
            backgroundColor: "transparent",
            opacity: 0.5,
            marginLeft: "-10px",
            marginTop: "-5px",
        },
        "&.MuiSlider-markActive": {
            opacity: 1,
            backgroundColor: theme.vars.palette.primary.main,
        },
        "&:hover + .MuiSlider-valueLabel": {
            color: theme.vars.palette.errorBold,
            backgroundColor: theme.vars.palette.errorBold,
        },
    },
}));

interface MeasureSetMarkLabelProps {
    measureSet: MeasureSetToggle;
    onToggle: (measureSetId: number) => void;
}

/**
 * The checkbox of a measure set. The slider renders it as the label of the set's mark, so it
 * is centered below the mark. The name is cut off when it gets too long for the room below the
 * mark; the tooltip and the accessible name carry the full text, including the measure count.
 */
const MeasureSetMarkLabel = ({ measureSet, onToggle }: MeasureSetMarkLabelProps) => {
    const { t } = useTranslation("riskPage");
    const description = t("measureSetToggles.option", { name: measureSet.name, count: measureSet.measureCount });

    return (
        <Tooltip title={description}>
            <FormControlLabel
                data-testid="risk-page_measure-set-toggle"
                labelPlacement="bottom"
                // The slider moves its thumb on every press inside of it. It skips presses that
                // were prevented, so the checkbox toggles the set without moving the slider.
                onPointerDown={(event) => event.preventDefault()}
                control={
                    <Checkbox
                        size="small"
                        checked={measureSet.enabled}
                        onChange={() => onToggle(measureSet.id)}
                        slotProps={{ input: { "aria-label": description } }}
                    />
                }
                label={measureSet.name}
                sx={{
                    margin: 0,
                    maxWidth: "100%",
                    ".MuiFormControlLabel-label": {
                        maxWidth: "100%",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontSize: "0.875rem",
                    },
                }}
            />
        </Tooltip>
    );
};

interface MeasureTimelineProps extends Omit<BoxProps, "onChange"> {
    timeline: TimelineData;
    /** The measure sets with their checkboxes. A set gets its checkbox below its mark. */
    measureSets: MeasureSetToggle[];
    /** Called with the index of the mark the slider was moved to; `-1` is Start. */
    onChange: (event: Event, index: number) => void;
    /** Called with the id of the measure set whose checkbox was clicked. */
    onToggleMeasureSet: (measureSetId: number) => void;
    sx?: SxProps<Theme>;
}

export const MeasureTimeline = ({
    timeline,
    measureSets,
    onChange,
    onToggleMeasureSet,
    sx = {},
    ...props
}: MeasureTimelineProps) => {
    const { marks = [], minValue = 0, maxValue = 0, sliderIndex } = timeline;

    const measureSetsById = new Map(measureSets.map((measureSet) => [measureSet.id, measureSet]));
    const sliderMarks = marks.map((mark) => {
        const measureSet = mark.measureSetId === null ? undefined : measureSetsById.get(mark.measureSetId);
        return measureSet
            ? {
                  value: mark.value,
                  label: <MeasureSetMarkLabel measureSet={measureSet} onToggle={onToggleMeasureSet} />,
              }
            : { value: mark.value };
    });

    function valueLabelFormat(value: number) {
        return marks.find((mark) => mark.value === value)?.tooltipText ?? null;
    }

    const handleChange = (event: Event, value: number | number[]) => {
        if (typeof value === "number") {
            onChange(event, value);
        }
    };

    return (
        <Box
            sx={{
                display: "flex",
                alignItems: "center",
                paddingLeft: "2px",
                // The last label is centered on the end of the slider, so half of it hangs over.
                paddingRight: `calc(${MARK_LABEL_MAX_WIDTH} / 2)`,
                ...sx,
            }}
            data-testid="risk-page_measure-timeline-slider"
            {...props}
        >
            <TimeSlider
                value={sliderIndex}
                valueLabelFormat={valueLabelFormat}
                valueLabelDisplay="on"
                marks={sliderMarks}
                min={minValue}
                max={maxValue}
                step={null}
                track={false}
                onChange={handleChange}
                slotProps={{
                    markLabel: {
                        // The slider hides its mark labels from assistive technology, but these hold checkboxes.
                        "aria-hidden": false,
                        // Neighboring marks are 1 / (maxValue - minValue) of the slider width apart; a label gets no more room.
                        style: { maxWidth: `min(calc(100% / ${maxValue - minValue}), ${MARK_LABEL_MAX_WIDTH})` },
                    },
                }}
            />
        </Box>
    );
};
