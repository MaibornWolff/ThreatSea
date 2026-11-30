import { Fragment, type ReactNode } from "react";
import { View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import type { Asset } from "#api/types/asset.types.ts";
import type { IndexCallback, Project } from "#api/types/project.types.ts";
import { backgroundColor, s1 } from "#view/report/report.style.ts";
import { Page } from "#view/report/components/page.report.component.tsx";
import { assetCardFitsOnOnePage } from "#view/report/pages/report-card-page-fit.ts";
import { useTranslation } from "react-i18next";
import { Text } from "#view/report/components/text.report.component.tsx";
import { formatReference } from "#utils/reference.ts";
import { assetAnchorId } from "#view/report/report-anchors.ts";
import { colors } from "#view/wrappers/color-tokens.ts";

interface AssetsDetailsPageProps {
    indexCallback: IndexCallback;
    language: string;
    project: Project;
    logo?: string;
    date: string;
    assets: Asset[];
}

interface AssetCardProps extends Asset {
    language: string;
}

interface HeaderProps {
    reference: string;
    name: string;
    language: string;
    confidentiality: number;
    integrity: number;
    availability: number;
}

interface DescriptionProps {
    style?: Style;
    language: string;
    children: ReactNode;
}

interface JustificationsProps {
    language: string;
    confidentialityJustification: string;
    integrityJustification: string;
    availabilityJustification: string;
}

export const AssetsDetailsPage = ({ indexCallback, language, project, logo, date, assets }: AssetsDetailsPageProps) => {
    const linkId = "assetsDetails";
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
                    indexCallback(pageNumber, t("assets"), linkId);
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
                Assets
            </Text>
            {assets.map((asset, i) => {
                return (
                    <Fragment key={i}>
                        {/* Never start a card as a squashed sliver at the page bottom */}
                        <View minPresenceAhead={120} />
                        <AssetCard language={language} {...asset} />
                    </Fragment>
                );
            })}
        </Page>
    );
};

const AssetCard = ({
    name,
    number,
    description,
    confidentiality,
    confidentialityJustification,
    integrity,
    integrityJustification,
    availability,
    availabilityJustification,
    language,
}: AssetCardProps) => {
    const fitsOnOnePage = assetCardFitsOnOnePage({
        name,
        description,
        confidentialityJustification,
        integrityJustification,
        availabilityJustification,
    });
    const reference = formatReference("asset", number);
    return (
        <View
            id={assetAnchorId(reference)}
            wrap={!fitsOnOnePage}
            style={{
                backgroundColor,
                padding: s1,
                marginBottom: s1,
                borderRadius: 10,
            }}
        >
            <View
                style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "stretch",
                    backgroundColor: colors.surface.paperWhite,
                    borderRadius: 10,
                    padding: s1,
                }}
            >
                <Header
                    reference={reference}
                    name={name}
                    language={language}
                    confidentiality={confidentiality}
                    integrity={integrity}
                    availability={availability}
                />
                {description && (
                    <View
                        style={{
                            display: "flex",
                            flexDirection: "row",
                            justifyContent: "space-between",
                            marginTop: s1,
                        }}
                    >
                        <Description style={{ flex: 1 }} language={language}>
                            {description}
                        </Description>
                    </View>
                )}

                <View
                    style={{
                        display: "flex",
                        flexDirection: "row",
                        justifyContent: "space-between",
                    }}
                >
                    <Justifications
                        language={language}
                        confidentialityJustification={confidentialityJustification}
                        integrityJustification={integrityJustification}
                        availabilityJustification={availabilityJustification}
                    />
                </View>
            </View>
        </View>
    );
};

const Header = ({ reference, name, language, confidentiality, integrity, availability }: HeaderProps) => {
    const { t } = useTranslation("report", { lng: language });
    return (
        <View
            style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                marginRight: s1,
            }}
        >
            <Text style={{ fontWeight: 600 }}>
                {reference} {name}
            </Text>
            <View
                style={{
                    display: "flex",
                    flexDirection: "row",
                    justifyContent: "space-between",
                }}
            >
                <View
                    style={{
                        display: "flex",
                        flexDirection: "row",
                        justifyContent: "space-between",
                    }}
                >
                    <Text size="small" style={{ fontWeight: 600 }}>
                        {t("confidentiality")}:
                    </Text>
                    <Text
                        size="small"
                        style={{
                            flex: 1,
                            marginLeft: s1,
                        }}
                    >
                        {confidentiality}
                    </Text>
                </View>
                <View
                    style={{
                        display: "flex",
                        flexDirection: "row",
                        justifyContent: "space-between",
                    }}
                >
                    <Text size="small" style={{ fontWeight: 600 }}>
                        {t("integrity")}:
                    </Text>
                    <Text size="small" style={{ flex: 1, marginLeft: s1 }}>
                        {integrity}
                    </Text>
                </View>
                <View
                    style={{
                        display: "flex",
                        flexDirection: "row",
                        justifyContent: "space-between",
                    }}
                >
                    <Text size="small" style={{ fontWeight: 600 }}>
                        {t("availability")}:
                    </Text>
                    <Text
                        size="small"
                        style={{
                            flex: 1,
                            marginLeft: s1,
                        }}
                    >
                        {availability}
                    </Text>
                </View>
            </View>
        </View>
    );
};

const Description = ({ style, language, children }: DescriptionProps) => {
    const { t } = useTranslation("report", { lng: language });
    return (
        <View
            style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                ...(style ?? {}),
            }}
        >
            <Text size="small" style={{ fontWeight: 600 }}>
                {t("description")}:
            </Text>
            <Text size="small">{children}</Text>
        </View>
    );
};

const Justifications = ({
    language,
    confidentialityJustification,
    integrityJustification,
    availabilityJustification,
}: JustificationsProps) => {
    const { t } = useTranslation("report", { lng: language });
    return (
        <>
            <View
                style={{
                    display: "flex",
                    flexDirection: "column",
                    marginTop: s1,
                    gap: s1,
                }}
            >
                {confidentialityJustification && (
                    <View
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "stretch",
                        }}
                    >
                        <Text size="small" style={{ fontWeight: 600, marginTop: s1 }}>
                            {t("confidentialityJustification")}:
                        </Text>
                        <Text size="small">{confidentialityJustification}</Text>
                    </View>
                )}

                {integrityJustification && (
                    <View
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "stretch",
                        }}
                    >
                        <Text size="small" style={{ fontWeight: 600 }}>
                            {t("integrityJustification")}:
                        </Text>
                        <Text size="small">{integrityJustification}</Text>
                    </View>
                )}

                {availabilityJustification && (
                    <View
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "stretch",
                        }}
                    >
                        <Text size="small" style={{ fontWeight: 600 }}>
                            {t("availabilityJustification")}:
                        </Text>
                        <Text size="small">{availabilityJustification}</Text>
                    </View>
                )}
            </View>
        </>
    );
};
