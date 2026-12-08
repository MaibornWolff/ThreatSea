import { View } from "@react-pdf/renderer";
import { Page } from "#view/report/components/page.report.component.tsx";
import { Text } from "#view/report/components/text.report.component.tsx";
import { useTranslation } from "react-i18next";
import { Matrix } from "#view/report/components/matrix.report.component.tsx";
import { s1, s2, backgroundColor } from "#view/report/report.style.ts";
import type { IndexCallback, ProjectReport } from "#api/types/project.types.ts";
import type { Milestone, RiskMatrix } from "#utils/report-risk.ts";

type ProjectDataProps = Partial<ProjectReport> & { project: ProjectReport["project"] };

interface MatrixPageProps extends ProjectDataProps {
    indexCallback: IndexCallback;
    language: string;
    untilMeasureSetName: string | null | undefined;
    bruttoMatrix: RiskMatrix | null;
    nettoMatrix: RiskMatrix | null;
    logo?: string;
    date: string;
    milestones?: Milestone[] | null;
}

export const MatrixPage = ({
    indexCallback,
    language,
    untilMeasureSetName,
    bruttoMatrix,
    nettoMatrix,
    project,
    logo,
    date,
    milestones,
}: MatrixPageProps) => {
    const linkId = "matrix";
    const { t } = useTranslation("report", { lng: language });
    return (
        <Page
            logo={logo}
            projectName={project.name}
            date={date}
            confidentialityLevel={t("confidentialityLevels." + project.confidentialityLevel)}
        >
            <View
                render={({ pageNumber }) => {
                    indexCallback(pageNumber, t("riskMatrices"), linkId);
                    return null;
                }}
            />
            <View>
                <Text
                    id={`chapter-${linkId}`}
                    size="header"
                    style={{
                        marginBottom: s1,
                    }}
                >
                    {t("riskMatrices")}
                </Text>
                {untilMeasureSetName && (
                    <View>
                        <Text
                            size="small"
                            style={{
                                marginBottom: s1,
                            }}
                        >
                            Start - {untilMeasureSetName}
                        </Text>
                    </View>
                )}
            </View>
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: s2,
                    borderRadius: 10,
                    backgroundColor,
                }}
            >
                <Matrix language={language} title={t("before")} data={bruttoMatrix} />
                <Matrix language={language} title={t("after")} data={nettoMatrix} />
            </View>
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                }}
            >
                {milestones
                    ?.filter((m) => m.active)
                    .map((milestone) => {
                        const { matrix, measureSetId, measureSetName } = milestone;
                        return (
                            <Matrix
                                language={language}
                                key={measureSetId}
                                title={measureSetName}
                                data={matrix}
                                style={{ marginTop: s1 }}
                            />
                        );
                    })}
            </View>
        </Page>
    );
};
