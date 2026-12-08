import { Typography } from "@mui/material";

export interface EditorSidebarReferenceProps {
    /** Formatted reference such as `A-7`. */
    reference: string;
}

/** The muted reference shown in front of a name in the editor sidebar lists, so a search that matches it shows why. */
export const EditorSidebarReference = ({ reference }: EditorSidebarReferenceProps) => (
    <Typography
        component="span"
        data-testid="editor-sidebar-reference"
        sx={{
            flexShrink: 0,
            marginRight: 0.75,
            fontSize: "0.75rem",
            color: "text.secondary",
            whiteSpace: "nowrap",
        }}
    >
        {reference}
    </Typography>
);
