/**
 * @module select-import-catalog.dialog - Catalog picker for importing a Legacy Export that was
 * exported without its catalog. The page keeps the parsed file while the dialog is open and sends it
 * again with the chosen catalog on confirm.
 */
import {
    Box,
    CircularProgress,
    DialogActions,
    DialogContentText,
    DialogTitle,
    FormControl,
    InputLabel,
    MenuItem,
    Select,
    Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatalogsActions } from "#application/actions/catalogs.actions.ts";
import { useAppDispatch, useAppSelector } from "#application/hooks/use-app-redux.hook.ts";
import { catalogsSelector } from "#application/selectors/catalogs.selector.ts";
import { Button } from "#view/components/button.component.tsx";
import { Dialog } from "#view/components/dialog.component.tsx";

interface SelectImportCatalogDialogProps {
    open: boolean;
    onCancel: () => void;
    onConfirm: (catalogId: number) => void;
}

type CatalogLoadStatus = "loading" | "loaded" | "failed";

const hintSx = { fontSize: "0.875rem", marginTop: 1 };

const SelectImportCatalogDialog = ({ open, onCancel, onConfirm }: SelectImportCatalogDialogProps) => {
    const { t } = useTranslation("projectsPage");
    const theme = useTheme();
    const dispatch = useAppDispatch();
    const catalogs = useAppSelector(catalogsSelector.selectAll);
    const [loadStatus, setLoadStatus] = useState<CatalogLoadStatus>("loading");
    const [selectedCatalogId, setSelectedCatalogId] = useState<number | "">("");

    useEffect(() => {
        setSelectedCatalogId("");
        if (!open) {
            return;
        }
        let isCurrentLoad = true;
        setLoadStatus("loading");
        dispatch(CatalogsActions.getCatalogs({ errorHandledByCaller: true }))
            .unwrap()
            .then(
                () => isCurrentLoad && setLoadStatus("loaded"),
                () => isCurrentLoad && setLoadStatus("failed")
            );
        return () => {
            isCurrentLoad = false;
        };
    }, [open, dispatch]);

    const canChoose = loadStatus === "loaded" && catalogs.length > 0;

    return (
        <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth>
            <DialogTitle sx={{ padding: 0, fontSize: "0.875rem", marginBottom: 1, fontWeight: "bold" }}>
                {t("importChooseCatalogTitle")}
            </DialogTitle>
            <DialogContentText sx={{ fontSize: "0.875rem", marginBottom: 1 }}>
                {t("importChooseCatalogText")}
            </DialogContentText>

            {loadStatus === "loading" && (
                <Box sx={{ display: "flex", justifyContent: "center", paddingY: 2 }}>
                    <CircularProgress size={24} />
                </Box>
            )}
            {loadStatus === "failed" && (
                <DialogContentText role="alert" sx={hintSx}>
                    {t("importCatalogLoadError")}
                </DialogContentText>
            )}
            {loadStatus === "loaded" && catalogs.length === 0 && (
                <DialogContentText sx={hintSx}>{t("importCatalogNone")}</DialogContentText>
            )}
            {canChoose && (
                <FormControl fullWidth margin="normal">
                    <InputLabel id="select-import-catalog-label" shrink sx={{ marginLeft: 1, fontSize: "1rem" }}>
                        {t("catalog")}
                    </InputLabel>
                    <Select
                        labelId="select-import-catalog-label"
                        id="select-import-catalog"
                        data-testid="projects-page_import-catalog_select"
                        label={t("catalog")}
                        value={selectedCatalogId}
                        onChange={(event) => setSelectedCatalogId(Number(event.target.value))}
                        MenuProps={{
                            slotProps: {
                                paper: {
                                    sx: {
                                        bgcolor: "background.mainIntransparent",
                                        borderRadius: 5,
                                        "*": {
                                            fontSize: "0.875rem !important",
                                        },
                                        sub: {
                                            fontSize: "0.75em !important",
                                            verticalAlign: "sub",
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
                                "& sub": {
                                    fontSize: "0.75em",
                                    verticalAlign: "sub",
                                },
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
                        {catalogs.map((catalog) => (
                            <MenuItem key={catalog.id} value={catalog.id}>
                                {catalog.name}
                                <Typography
                                    sx={{
                                        display: "inline-block",
                                        textTransform: "uppercase",
                                        marginLeft: "0.25rem",
                                    }}
                                >
                                    <sub>{catalog.language}</sub>
                                </Typography>
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            <DialogActions sx={{ paddingRight: 0, paddingBottom: 0, paddingTop: 1.5, paddingLeft: 0 }}>
                <Button
                    data-testid="projects-page_import-catalog_cancel-button"
                    sx={{ marginRight: 0 }}
                    onClick={onCancel}
                >
                    {t("cancel")}
                </Button>
                {canChoose && (
                    <Button
                        data-testid="projects-page_import-catalog_import-button"
                        sx={{ marginRight: 0 }}
                        color="success"
                        disabled={selectedCatalogId === ""}
                        onClick={() => selectedCatalogId !== "" && onConfirm(selectedCatalogId)}
                    >
                        {t("importChooseCatalogConfirm")}
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    );
};

export default SelectImportCatalogDialog;
