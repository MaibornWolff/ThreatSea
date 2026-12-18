import { Alert as MaterialAlert, Box, Button, Collapse, Typography } from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import type { AlertColor } from "@mui/material/Alert";
import { useEffect, useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";

import { useAlert } from "#application/hooks/use-alert.hook.ts";
import { useAppDispatch, useAppSelector } from "#application/hooks/use-app-redux.hook.ts";
import { UserActions } from "#application/actions/user.actions.ts";
import { ErrorActions } from "#application/actions/error.actions.ts";
import { ERR_TYPE_API, ERR_TYPE_PROJECT_CATALOG_EXISTANCE } from "#application/reducers/error.reducer.ts";

export const Alert = (): JSX.Element | null => {
    const { text, details, detailsNote, type, duration, visible, close, showErrorMessage } = useAlert();
    const { t } = useTranslation("common");
    const [detailsExpanded, setDetailsExpanded] = useState(false);

    const error = useAppSelector((state) => state.error);
    const dispatch = useAppDispatch();
    const location = useLocation();
    const navigate = useNavigate();

    const showErrorMessageRef = useRef(showErrorMessage);
    showErrorMessageRef.current = showErrorMessage;

    useEffect(() => {
        if (error.type) {
            console.log(error.type + " " + error.message);
            if (error.type === ERR_TYPE_API) {
                dispatch(UserActions.setUserLoggedOut());
                if (location.pathname !== "/login") {
                    navigate("/login", { replace: true });
                }
            } else if (error.type === ERR_TYPE_PROJECT_CATALOG_EXISTANCE) {
                navigate("/projects", { replace: true });
            }

            showErrorMessageRef.current({
                message: error.message,
                ...(error.details && { details: error.details }),
                ...(error.detailsNote && { detailsNote: error.detailsNote }),
                ...(error.keepOpen && { keepOpen: true }),
            });
            dispatch(ErrorActions.clearError());
        }
    }, [dispatch, error, location, navigate]);

    // An alert that stays until closed (details, or an Error ID to copy) must not outlive the page it was raised on.
    const staysUntilClosed = duration === 0;
    const staysUntilClosedRef = useRef(staysUntilClosed);
    staysUntilClosedRef.current = staysUntilClosed;
    const closeRef = useRef(close);
    closeRef.current = close;
    const previousPathname = useRef(location.pathname);
    useEffect(() => {
        if (previousPathname.current !== location.pathname) {
            previousPathname.current = location.pathname;
            if (staysUntilClosedRef.current) {
                closeRef.current();
            }
        }
    }, [location.pathname]);

    // A new alert starts collapsed.
    useEffect(() => {
        setDetailsExpanded(false);
    }, [text, details]);

    if (!visible) {
        return null;
    }

    const severity = (type ?? "info") as AlertColor;

    return (
        <Box
            sx={{
                display: "flex",
                justifyContent: "center",
                position: "absolute",
                bottom: 16,
                left: 0,
                width: "100%",
            }}
        >
            <MaterialAlert sx={{ borderRadius: 5 }} variant="filled" severity={severity} onClose={close}>
                <Typography
                    sx={{
                        fontStyle: "italic",
                        fontSize: "0.875rem",
                    }}
                >
                    {text}
                </Typography>
                {details && details.length > 0 && (
                    <>
                        <Button
                            size="small"
                            color="inherit"
                            aria-expanded={detailsExpanded}
                            data-testid="alert_details-button"
                            onClick={() => setDetailsExpanded((expanded) => !expanded)}
                            endIcon={
                                <ExpandMore
                                    sx={{
                                        transform: detailsExpanded ? "rotate(180deg)" : "none",
                                        transition: "transform 0.2s",
                                    }}
                                />
                            }
                            sx={{ textTransform: "none", paddingLeft: 0 }}
                        >
                            {t("alertDetails")}
                        </Button>
                        <Collapse in={detailsExpanded} unmountOnExit>
                            {detailsNote && (
                                <Typography sx={{ fontSize: "0.8125rem", marginBottom: 0.5 }}>{detailsNote}</Typography>
                            )}
                            <Box
                                component="ul"
                                data-testid="alert_details-list"
                                sx={{
                                    margin: 0,
                                    paddingLeft: 2.5,
                                    fontSize: "0.8125rem",
                                    wordBreak: "break-word",
                                    maxHeight: "40vh",
                                    overflowY: "auto",
                                }}
                            >
                                {details.map((detail, index) => (
                                    <li key={`${index}-${detail}`}>{detail}</li>
                                ))}
                            </Box>
                        </Collapse>
                    </>
                )}
            </MaterialAlert>
        </Box>
    );
};
