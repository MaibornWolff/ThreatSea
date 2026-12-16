import { useCallback } from "react";
import { AlertActions } from "#application/actions/alert.actions.ts";
import { alertSelectors } from "#application/selectors/alert.selectors.ts";
import { useAppDispatch, useAppSelector } from "./use-app-redux.hook";

export const useAlert = () => {
    const dispatch = useAppDispatch();

    const { text, details, type, visible, duration } = useAppSelector(alertSelectors.select);

    const close = useCallback(() => {
        dispatch(AlertActions.closeAlert());
    }, [dispatch]);

    const showErrorMessage = useCallback(
        ({ message, details, keepOpen }: { message: string; details?: string[]; keepOpen?: boolean }) => {
            dispatch(
                AlertActions.openErrorAlert({
                    text: message,
                    ...(details && { details }),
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
        ...(duration !== undefined && { duration }),
        visible,
        close,
        showErrorMessage,
        showSuccessMessage,
    };
};
