import { useParams } from "react-router";
import MeasureSetsDialog from "#view/dialogs/measure-sets.dialog.tsx";

/**
 * on this page the measure sets of a project can be managed
 *
 * @component
 * @category Pages
 * @return {JSX.Element}
 */
const MeasureSetsDialogPage = () => {
    const { projectId = "0" } = useParams<{ projectId: string }>();

    return <MeasureSetsDialog projectId={Number.parseInt(projectId, 10)} open={true} />;
};

export default MeasureSetsDialogPage;
