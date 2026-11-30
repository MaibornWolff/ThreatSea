import type { ProjectReport } from "#api/types/project.types.ts";
import { formatReference, formatThreatReference } from "#utils/reference.ts";
import type { Tab } from "#utils/export.ts";

/**
 * Shapes a project report into the tab/column structure consumed by {@link exportAsExcelFile}.
 * Pure: it only maps the report data, so the row shaping can be tested without triggering a
 * download.
 */
export const buildReportExcelTabs = (reportData: ProjectReport): Tab[] => {
    const { threats, measures, assets, measureImpacts } = reportData;

    const finalThreats = threats
        .map((threat) => {
            const assetReferences = threat.assets.map((asset) => formatReference("asset", asset.number)).join(", ");
            const assetNames = threat.assets.map((asset) => asset.name ?? "").join(", ");
            const relevantMeasures = threat.measures
                .map((measure) => formatReference("measure", measure.number))
                .join(", ");
            const relevantMeasureNames = threat.measures.map((measure) => measure.name ?? "").join(", ");
            return {
                ...threat,
                reference: formatThreatReference(threat.genericThreatNumber, threat.number),
                assetReferences,
                assetNames,
                relevantMeasures,
                relevantMeasureNames,
            };
        })
        .sort(
            (first, second) => first.genericThreatNumber - second.genericThreatNumber || first.number - second.number
        );

    const modifiedMeasures = measures.map((measure) => {
        const impactedThreatReferences = measure.threats
            .map((threat) => formatThreatReference(threat.genericThreatNumber, threat.number))
            .join(", ");
        const impactedThreatNames = measure.threats.map((threat) => threat.name ?? "").join(", ");

        return {
            ...measure,
            reference: formatReference("measure", measure.number),
            impactedThreatReferences,
            impactedThreatNames,
            description: "description" in measure && measure.description ? measure.description : "",
        };
    });

    const modifiedMeasureImpacts = measureImpacts.map((measureImpact) => {
        return {
            ...measureImpact,
            measureReference: formatReference("measure", measureImpact.measureNumber),
            threatReference: formatThreatReference(
                measureImpact.threat.genericThreatNumber,
                measureImpact.threat.number
            ),
            damage: measureImpact.damage === null ? "no Impact" : measureImpact.damage,
            probability: measureImpact.probability === null ? "no Impact" : measureImpact.probability,
        };
    });

    return [
        {
            items: assets.map((asset) => ({ ...asset, reference: formatReference("asset", asset.number) })),
            name: "Assets",
            header: [
                { label: "ID", property: "reference" },
                { label: "Name", property: "name" },
                { label: "Description", property: "description" },
                { label: "Confidentiality", property: "confidentiality" },
                { label: "Integrity", property: "integrity" },
                { label: "Availability", property: "availability" },
                { label: "Justification for Confidentiality", property: "confidentialityJustification" },
                { label: "Justification for Integrity", property: "integrityJustification" },
                { label: "Justification for Availability", property: "availabilityJustification" },
            ],
        },
        {
            items: finalThreats,
            name: "Threats",
            header: [
                { label: "ID", property: "reference" },
                { label: "Name", property: "name" },
                { label: "Asset IDs", property: "assetReferences" },
                { label: "Asset Names", property: "assetNames" },
                { label: "Component", property: "componentName" },
                { label: "Point of Attack", property: "pointOfAttack" },
                { label: "Attacker", property: "attacker" },
                { label: "Description", property: "description" },
                { label: "Confidentiality", property: "confidentiality" },
                { label: "Integrity", property: "integrity" },
                { label: "Availability", property: "availability" },
                { label: "Probability", property: "probability" },
                { label: "Damage", property: "damage" },
                { label: "Risk", property: "risk" },
                { label: "Net Probability", property: "netProbability" },
                { label: "Net Damage", property: "netDamage" },
                { label: "Net Risk", property: "netRisk" },
                { label: "Relevant Measures", property: "relevantMeasures" },
                { label: "Relevant Measure Names", property: "relevantMeasureNames" },
            ],
        },
        {
            items: modifiedMeasures,
            name: "Measures",
            header: [
                { label: "ID", property: "reference" },
                { label: "Name", property: "name" },
                { label: "Description", property: "description" },
                { label: "ScheduledAt", property: "scheduledAt" },
                { label: "Impacted Threats IDs", property: "impactedThreatReferences" },
                { label: "Impacted Threats Names", property: "impactedThreatNames" },
            ],
        },
        {
            items: modifiedMeasureImpacts,
            name: "Measure Impacts",
            header: [
                { label: "MeasureID", property: "measureReference" },
                { label: "ThreatID", property: "threatReference" },
                { label: "Description", property: "description" },
                { label: "Sets the threat out of scope", property: "setsOutOfScope" },
                { label: "Impacts the Probability of the Threat", property: "impactsProbability" },
                { label: "Impacts the Damage of the Threat", property: "impactsDamage" },
                { label: "Probability After", property: "probability" },
                { label: "Damage After", property: "damage" },
            ],
        },
    ];
};
