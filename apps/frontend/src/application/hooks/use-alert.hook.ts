import { useCallback } from "react";
import { AlertActions } from "#application/actions/alert.actions.ts";
import { alertSelectors } from "#application/selectors/alert.selectors.ts";
import { useAppDispatch, useAppSelector } from "./use-app-redux.hook";

export const useAlert = () => {
    const dispatch = useAppDispatch();

    const { text, details, detailsNote, type, visible, duration } = useAppSelector(alertSelectors.select);

    const close = useCallback(() => {
        dispatch(AlertActions.closeAlert());
    }, [dispatch]);

    const showErrorMessage = useCallback(
        ({
            message,
            details,
            detailsNote,
            keepOpen,
        }: {
            message: string;
            details?: string[];
            detailsNote?: string;
            keepOpen?: boolean;
        }) => {
            dispatch(
                AlertActions.openErrorAlert({
                    text: message,
                    ...(details && { details }),
                    ...(detailsNote && { detailsNote }),
                    ...(keepOpen && { keepOpen }),
                })
            );
        },
        [dispatch]
    );

    const showSuccessMessage = useCallback(
        ({ message }: { message: string }) => {
            dispatch(AlertActions.openSuccessAlert({ text: message }));
        },
        [dispatch]
    );

    return {
        type,
        text,
        ...(details && { details }),
        ...(detailsNote && { detailsNote }),
        ...(duration !== undefined && { duration }),
        visible,
        close,
        showErrorMessage,
        showSuccessMessage,
    };
};
