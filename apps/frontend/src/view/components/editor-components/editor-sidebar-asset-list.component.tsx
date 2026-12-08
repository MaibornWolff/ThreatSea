import { Box, FormGroup, Switch, Typography } from "@mui/material";
import type { ChangeEvent, MouseEvent } from "react";
import type { Asset } from "#api/types/asset.types.ts";
import { formatReference } from "#utils/reference.ts";
import { EditorSidebarReference } from "#view/components/editor-components/editor-sidebar-reference.component.tsx";

export interface EditorSidebarAssetListProps {
    items: Asset[];
    checkedAssets: number[];
    onChangeHandler: (event: ChangeEvent<HTMLInputElement>, asset: Asset) => void;
    onAssetNameClick: (asset: Asset) => void;
    onAssetHover: (event: MouseEvent<HTMLElement>, asset: Asset) => void;
    onAssetLeave: () => void;
}

export const EditorSidebarAssetList = ({
    items,
    checkedAssets,
    onChangeHandler,
    onAssetNameClick,
    onAssetHover,
    onAssetLeave,
}: EditorSidebarAssetListProps) => (
    <FormGroup sx={{ color: "text.primary", paddingLeft: 0.5 }}>
        {items.map((asset, index) => (
            <Box
                key={index}
                sx={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    color: "text.primary",
                    marginLeft: "-11px",
                }}
            >
                <Switch
                    checked={checkedAssets.includes(asset.id)}
                    onChange={(e) => onChangeHandler(e, asset)}
                    size="small"
                    slotProps={{ input: { role: "switch", "aria-label": asset.name } }}
                    sx={{
                        "& .MuiSwitch-switchBase": {
                            "&.Mui-checked": {
                                "& + .MuiSwitch-track": {
                                    backgroundColor: "background.assetSwitchTrack",
                                    opacity: 0.8,
                                },
                            },
                        },
                    }}
                />
                <Box sx={{ display: "flex", alignItems: "baseline", minWidth: 0, marginLeft: 1 }}>
                    <EditorSidebarReference reference={formatReference("asset", asset.number)} />
                    <Typography
                        component="span"
                        onClick={() => onAssetNameClick(asset)}
                        onMouseEnter={(e) => onAssetHover(e, asset)}
                        onMouseLeave={onAssetLeave}
                        data-testid="asset-search-results"
                        sx={{
                            minWidth: 0,
                            overflowWrap: "anywhere",
                            fontSize: "0.75rem",
                            fontWeight: "bold",
                            cursor: "pointer",
                            "&:hover": { textDecoration: "underline" },
                        }}
                    >
                        {asset.name}
                    </Typography>
                </Box>
            </Box>
        ))}
    </FormGroup>
);
