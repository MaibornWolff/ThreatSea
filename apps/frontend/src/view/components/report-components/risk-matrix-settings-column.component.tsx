import { FormControl, FormControlLabel, MenuItem, Switch, Typography, Box } from "@mui/material";
import { useTranslation } from "react-i18next";

import type { MeasureSet } from "#api/types/measure-set.types.ts";
import type { useReport } from "#application/hooks/use-report.hook.ts";
import { DialogTextField } from "#view/components/dialog.textfield.component.tsx";

type ReportMilestones = ReturnType<typeof useReport>["milestones"];
type ReportMilestone = NonNullable<ReportMilestones>[number];

interface RiskMatrixSettingsColumnProps {
    milestones: ReportMilestones;
    onChangeMilestone: (milestone: ReportMilestone, checked: boolean) => void;
    /** The measure sets that bound the report, in set order. */
    measureSets: MeasureSet[];
    fromMeasureSetId: number | null;
    untilMeasureSetId: number | null;
    /** The position of the selected from set, `null` without a lower bound. */
    fromPosition: number | null;
    /** The position of the selected until set, `null` without an upper bound. */
    untilPosition: number | null;
    onChangeFromMeasureSetId: (measureSetId: number | null) => void;
    onChangeUntilMeasureSetId: (measureSetId: number | null) => void;
}

const NO_LIMIT = "";

export const RiskMatrixSettingsColumn = ({
    milestones,
    onChangeMilestone,
    measureSets,
    fromMeasureSetId,
    untilMeasureSetId,
    fromPosition,
    untilPosition,
    onChangeFromMeasureSetId,
    onChangeUntilMeasureSetId,
}: RiskMatrixSettingsColumnProps) => {
    const { t } = useTranslation("reportPage");

    return (
        <Box
            sx={{
                display: "flex",
                flexDirection: "column",
                marginRight: 2,
                width: "35%",
            }}
        >
            <Box
                sx={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "stretch",
                    borderRadius: 5,
                    boxShadow: 1,
                    padding: 4,
                    paddingLeft: 2.5,
                    overflow: "visible",
                    maxHeight: "206px",
                    backgroundColor: "background.paperIntransparent",
                }}
            >
                <Typography
                    sx={{
                        fontSize: "0.875rem",
                        fontWeight: "bold",
                        marginBottom: 1,
                        paddingLeft: 1.5,
                    }}
                >
                    {t("riskMatrixSettings")}
                </Typography>
                <Box
                    sx={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "stretch",
                        overflowY: "auto",
                        paddingLeft: 1.5,
                    }}
                >
                    {milestones?.map((milestone) => {
                        const { measureSetName, active } = milestone;
                        return (
                            <FormControl
                                key={milestone.measureSetId}
                                fullWidth
                                sx={{
                                    margin: 0,
                                    marginBottom: 1,
                                }}
                            >
                                <FormControlLabel
                                    control={
                                        <Switch
                                            checked={!!active}
                                            onChange={(_, value) => onChangeMilestone(milestone, value)}
                                        />
                                    }
                                    label={measureSetName}
                                    labelPlacement="end"
                                    sx={{
                                        marginRight: 0,
                                    }}
                                />
                            </FormControl>
                        );
                    })}
                </Box>
            </Box>

            <Box
                sx={{
                    display: "flex",
                    flexDirection: "column",
                    backgroundColor: "background.paperIntransparent",
                    borderRadius: 5,
                    boxShadow: 1,
                    padding: 4,
                    marginTop: 2,
                }}
            >
                <Typography
                    sx={{
                        fontSize: "0.875rem",
                        fontWeight: "bold",
                    }}
                >
                    {t("measureSetRange")}
                </Typography>
                <Box
                    sx={{
                        display: "flex",
                        flexDirection: "row",
                    }}
                >
                    <DialogTextField
                        select
                        label={t("fromMeasureSet")}
                        data-testid="report-page_from-measure-set"
                        onChange={(event) =>
                            onChangeFromMeasureSetId(
                                event.target.value === NO_LIMIT ? null : Number(event.target.value)
                            )
                        }
                        value={fromMeasureSetId ?? NO_LIMIT}
                        margin="normal"
                        fullWidth
                        slotProps={{ select: { displayEmpty: true } }}
                    >
                        <MenuItem value={NO_LIMIT}>{t("noMeasureSetLimit")}</MenuItem>
                        {measureSets.map((measureSet) => (
                            <MenuItem
                                key={measureSet.id}
                                value={measureSet.id}
                                disabled={untilPosition !== null && measureSet.position > untilPosition}
                            >
                                {measureSet.name}
                            </MenuItem>
                        ))}
                    </DialogTextField>
                    <DialogTextField
                        select
                        sx={{ ml: 1 }}
                        label={t("untilMeasureSet")}
                        data-testid="report-page_until-measure-set"
                        onChange={(event) =>
                            onChangeUntilMeasureSetId(
                                event.target.value === NO_LIMIT ? null : Number(event.target.value)
                            )
                        }
                        value={untilMeasureSetId ?? NO_LIMIT}
                        margin="normal"
                        fullWidth
                        slotProps={{ select: { displayEmpty: true } }}
                    >
                        <MenuItem value={NO_LIMIT}>{t("noMeasureSetLimit")}</MenuItem>
                        {measureSets.map((measureSet) => (
                            <MenuItem
                                key={measureSet.id}
                                value={measureSet.id}
                                disabled={fromPosition !== null && measureSet.position < fromPosition}
                            >
                                {measureSet.name}
                            </MenuItem>
                        ))}
                    </DialogTextField>
                </Box>
            </Box>
        </Box>
    );
};
