import type { MeasureSetToggle, TimelineData } from "#application/hooks/use-matrix.hook.ts";
import { Tooltip } from "#view/components/tooltip.component.tsx";
import ExpandLess from "@mui/icons-material/ExpandLess";
import ExpandMore from "@mui/icons-material/ExpandMore";
import {
    Box,
    Checkbox,
    FormControlLabel,
    IconButton,
    Slider,
    Typography,
    type BoxProps,
    type SxProps,
    type Theme,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

/** The widest a measure set name may get below its mark. Longer names are cut off. */
const MARK_LABEL_MAX_WIDTH = "6rem";

const TimeSlider = styled(Slider)(({ theme }) => ({
    height: 2,
    // The room below the slider is made by the container; this drops the margin MUI adds to sliders with mark labels.
    marginBottom: 0,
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

interface MeasureSetTooltipTitleProps {
    measureSet: MeasureSetToggle;
    /** The name and the measure count of the set, as one text. */
    optionText: string;
}

/** The hover text of a measure set: its name and measure count, followed by its description if it has one. */
const MeasureSetTooltipTitle = ({ measureSet, optionText }: MeasureSetTooltipTitleProps) => (
    <>
        <Box component="span" sx={{ display: "block" }}>
            {optionText}
        </Box>
        {measureSet.description !== "" && (
            <Box component="span" sx={{ display: "block" }} data-testid="risk-page_measure-set-description">
                {measureSet.description}
            </Box>
        )}
    </>
);

interface MeasureSetNameLabelProps {
    measureSet: MeasureSetToggle;
}

/**
 * The name of a measure set without its checkbox, shown while the checkboxes are hidden. The
 * slider renders it as the label of the set's mark, so it is centered below the mark. The name
 * is cut off when it gets too long for the room below the mark; the tooltip carries the full
 * text, including the measure count and the description.
 */
const MeasureSetNameLabel = ({ measureSet }: MeasureSetNameLabelProps) => {
    const { t } = useTranslation("riskPage");
    const optionText = t("measureSetToggles.option", { name: measureSet.name, count: measureSet.measureCount });

    return (
        <Tooltip title={<MeasureSetTooltipTitle measureSet={measureSet} optionText={optionText} />}>
            <Typography
                component="span"
                variant="body2"
                noWrap
                data-testid="risk-page_measure-set-name"
                sx={{ display: "block", maxWidth: "100%" }}
            >
                {measureSet.name}
            </Typography>
        </Tooltip>
    );
};

interface MeasureSetCheckboxLabelProps {
    measureSet: MeasureSetToggle;
    onToggle: (measureSetId: number) => void;
}

/**
 * The checkbox of a measure set with its name below. The slider renders it as the label of the
 * set's mark, so it is centered below the mark. The name is cut off when it gets too long for
 * the room below the mark; the tooltip carries the full text, including the measure count and
 * the description, and the accessible name carries the name and the measure count.
 */
const MeasureSetCheckboxLabel = ({ measureSet, onToggle }: MeasureSetCheckboxLabelProps) => {
    const { t } = useTranslation("riskPage");
    const optionText = t("measureSetToggles.option", { name: measureSet.name, count: measureSet.measureCount });

    return (
        <Tooltip title={<MeasureSetTooltipTitle measureSet={measureSet} optionText={optionText} />}>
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
                        slotProps={{ input: { "aria-label": optionText } }}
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
    /** The measure sets. A set gets its name below its mark, and its checkbox next to it while expanded. */
    measureSets: MeasureSetToggle[];
    /** Whether the checkboxes are shown next to the names below the marks. */
    isExpanded: boolean;
    /** Called with the id of the measure set whose checkbox was clicked. */
    onToggleMeasureSet: (measureSetId: number) => void;
    /** Called with the new state when the arrow next to the slider was clicked. */
    onChangeExpanded: (isExpanded: boolean) => void;
    /** Called with the index of the mark the slider was moved to; `-1` is Start. */
    onChange: (event: Event, index: number) => void;
    sx?: SxProps<Theme>;
}

export const MeasureTimeline = ({
    timeline,
    measureSets,
    isExpanded,
    onChange,
    onToggleMeasureSet,
    onChangeExpanded,
    sx = {},
    ...props
}: MeasureTimelineProps) => {
    const { t } = useTranslation("riskPage");
    const { marks = [], minValue = 0, maxValue = 0, sliderIndex } = timeline;

    const measureSetsById = new Map(measureSets.map((measureSet) => [measureSet.id, measureSet]));
    const sliderMarks = marks.map((mark) => {
        const measureSet = mark.measureSetId === null ? undefined : measureSetsById.get(mark.measureSetId);
        if (!measureSet) {
            return { value: mark.value };
        }
        return {
            value: mark.value,
            label: isExpanded ? (
                <MeasureSetCheckboxLabel measureSet={measureSet} onToggle={onToggleMeasureSet} />
            ) : (
                <MeasureSetNameLabel measureSet={measureSet} />
            ),
        };
    });
    const expandButtonLabel = t(isExpanded ? "measureSetToggles.collapse" : "measureSetToggles.expand");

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
                // Room for the names of the measure sets, which hang below the marks, and for their checkboxes while shown.
                paddingBottom: isExpanded ? 9 : 3,
                ...sx,
            }}
            data-testid="risk-page_measure-timeline-slider"
            {...props}
        >
            <TimeSlider
                // The last label is centered on the end of the slider, so half of it hangs over.
                sx={{ marginRight: `calc(${MARK_LABEL_MAX_WIDTH} / 2)` }}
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
                        // The slider hides its mark labels from assistive technology, but the checkboxes must stay reachable.
                        "aria-hidden": !isExpanded,
                        // Neighboring marks are 1 / (maxValue - minValue) of the slider width apart; a label gets no more room.
                        sx: { maxWidth: `min(calc(100% / ${maxValue - minValue}), ${MARK_LABEL_MAX_WIDTH})` },
                    },
                }}
            />
            {measureSets.length > 0 && (
                <Tooltip title={expandButtonLabel}>
                    <IconButton
                        size="small"
                        aria-label={expandButtonLabel}
                        data-testid="risk-page_measure-set-toggles-expand-button"
                        onClick={() => onChangeExpanded(!isExpanded)}
                    >
                        {isExpanded ? <ExpandLess color="primary" /> : <ExpandMore color="primary" />}
                    </IconButton>
                </Tooltip>
            )}
        </Box>
    );
};
