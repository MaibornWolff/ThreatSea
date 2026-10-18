import { View, Link } from "@react-pdf/renderer";
import { Page } from "#view/report/components/page.report.component.tsx";
import { Text } from "#view/report/components/text.report.component.tsx";
import { useTranslation } from "react-i18next";
import { s1, backgroundColor, s5 } from "#view/report/report.style.ts";
import { MATRIX_COLOR } from "#view/colors/matrix.ts";
import type { MatrixColorKey } from "#view/colors/matrix.ts";
import type { IndexCallback, ProjectReport, ThreatReport } from "#api/types/project.types.ts";
import { formatReference } from "#utils/reference.ts";
import { colors } from "#view/wrappers/color-tokens.ts";

interface ThreatsListPageProps {
    indexCallback: IndexCallback;
    threats: ThreatReport[];
    threatGroups: ProjectReport["threatGroups"];
    project: ProjectReport["project"];
    logo: string | undefined;
    language: string;
    date: string;
}

interface IndexThreatRowProps {
    reportId: string;
    reference: string;
    name: string;
    componentName: string | null;
    nettoColor: MatrixColorKey;
    /** Deprecated positional index within the generic threat group. */
    number: number;
}

export const ThreatsListPage = ({
    indexCallback,
    threats,
    threatGroups,
    project,
    logo,
    language,
    date,
}: ThreatsListPageProps) => {
    const linkId = "riskList";
    const { t } = useTranslation("report", {
        lng: language,
    });
    const threatsById = new Map(threats.map((threat) => [threat.id, threat]));
    return (
        <Page
            logo={logo}
            projectName={project.name}
            date={date}
            confidentialityLevel={t("confidentialityLevels." + project.confidentialityLevel)}
        >
            <View
                render={({ pageNumber }) => {
                    indexCallback(pageNumber, t("riskList"), linkId);
                    return null;
                }}
            />
            <Text
                id={`chapter-${linkId}`}
                size="header"
                style={{
                    marginBottom: s1,
                }}
            >
                {t("riskList")}
            </Text>
            <View
                style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "stretch",
                    backgroundColor: backgroundColor,
                    borderRadius: 10,
                }}
            >
                <View
                    style={{
                        display: "flex",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                    }}
                >
                    <Text size="small" style={{ width: s5, padding: s1 }}>
                        ID
                    </Text>
                    <Text size="small" style={{ flex: 4, padding: s1, paddingLeft: s1 + 2 }}>
                        {t("name")}
                    </Text>
                    <Text size="small" style={{ flex: 2, padding: s1, paddingLeft: s1 + 2 }}>
                        {t("component")}
                    </Text>
                </View>
                <View
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        backgroundColor: colors.surface.paperWhite,
                    }}
                >
                    {threatGroups.map((group) => (
                        <View key={group.reportId}>
                            <IndexGenericThreatRow
                                reportId={group.reportId}
                                name={group.name}
                                componentName={group.componentName}
                            />
                            {group.threatIds
                                .map((id) => threatsById.get(id))
                                .filter((threat): threat is ThreatReport => threat !== undefined)
                                .map((threat, i) => (
                                    <IndexThreatRow
                                        key={threat.id}
                                        reportId={threat.reportId}
                                        reference={formatReference("threat", threat.number)}
                                        name={threat.name}
                                        componentName={threat.componentName}
                                        nettoColor={threat.nettoColor}
                                        number={i + 1}
                                    />
                                ))}
                        </View>
                    ))}
                </View>
                <View
                    style={{
                        height: 30,
                        width: "100%",
                        borderTop: `2px solid ${colors.border.divider}`,
                    }}
                ></View>
            </View>
        </Page>
    );
};

// A generic threat rendered as a bold, unlinked heading row above its threats.
const IndexGenericThreatRow = ({
    reportId,
    name,
    componentName,
}: {
    reportId: string;
    name: string;
    componentName: string | null;
}) => {
    return (
        <View
            style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "stretch",
                justifyContent: "space-between",
                borderTop: `2px solid ${colors.border.divider}`,
                backgroundColor: backgroundColor,
            }}
            wrap={false}
        >
            <View style={{ display: "flex", flexDirection: "row", alignItems: "center", padding: s1 }}>
                <Text size="small" style={{ textAlign: "left", width: 25 }}>
                    {reportId}
                </Text>
            </View>
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    flex: 4,
                    padding: s1,
                    borderLeft: `2px solid ${colors.border.divider}`,
                }}
            >
                <Text size="small" style={{ fontWeight: 600 }}>
                    {name}
                </Text>
            </View>
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    flex: 2,
                    padding: s1,
                    borderLeft: `2px solid ${colors.border.divider}`,
                }}
            >
                <Text size="small">{componentName}</Text>
            </View>
        </View>
    );
};

const IndexThreatRow = ({ reportId, reference, name, componentName, nettoColor }: IndexThreatRowProps) => {
    return (
        <Link
            src={`#threat-${reportId}`}
            style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "stretch",
                justifyContent: "space-between",
                textDecoration: "none",
                borderTop: `2px solid ${colors.border.divider}`,
                backgroundColor: MATRIX_COLOR[nettoColor].light,
            }}
            wrap={false}
        >
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    padding: s1,
                }}
            >
                <Text
                    size="small"
                    style={{
                        textAlign: "left",
                        width: 25,
                    }}
                >
                    {reference}
                </Text>
            </View>
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    flex: 4,
                    padding: s1,
                    borderLeft: `2px solid ${colors.border.divider}`,
                }}
            >
                <Text size="small">{name}</Text>
            </View>
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    flex: 2,
                    padding: s1,
                    borderLeft: `2px solid ${colors.border.divider}`,
                }}
            >
                <Text size="small">{componentName}</Text>
            </View>
        </Link>
    );
};
