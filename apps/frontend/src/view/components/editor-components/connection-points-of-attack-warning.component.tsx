import { useState } from "react";
import { Alert } from "@mui/material";
import { useTranslation } from "react-i18next";

export interface ConnectionPointsOfAttackWarningProps {
    /** Whether the project has a point of attack on a connection, which systems made before 1.0 kept. */
    show: boolean;
}

/** Tells the user that the project's points of attack on connections are outdated, until they close it. */
export const ConnectionPointsOfAttackWarning = ({ show }: ConnectionPointsOfAttackWarningProps) => {
    const { t } = useTranslation("editorPage");
    const [closed, setClosed] = useState(false);
    if (!show || closed) {
        return null;
    }
    return (
        <Alert
            severity="warning"
            onClose={() => setClosed(true)}
            sx={{
                position: "absolute",
                top: 16,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 10,
                maxWidth: 640,
            }}
        >
            {t("connectionPointsOfAttackWarning")}
        </Alert>
    );
};
