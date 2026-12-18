/**
 * @module alert.middlware - Defines middleware functions
 *     for the alert.
 */

import type { AppMiddleware } from "#application/middlewares/types.ts";
import { AlertActions } from "#application/actions/alert.actions.ts";

/**
 * Middleware function for redux success alert action.
 *
 * @param {Object} dispatch - Dispatch function of the alert component.
 * @returns Function which is called before the actual action.
 */
const handleOpenSuccessAlert: AppMiddleware =
    ({ dispatch }) =>
    (next) =>
    (action) => {
        next(action);

        if (AlertActions.openSuccessAlert.match(action)) {
            const {
                payload: { text, duration },
            } = action;

            dispatch(
                AlertActions.setAlert({
                    text,
                    duration,
                    visible: true,
                    type: "success",
                })
            );
        }
    };

/**
 * Middleware function for redux error alert action.
 *
 * @param {Object} dispatch - Dispatch function of the alert component.
 * @returns Function which is called before the actual action.
 */
const handleOpenErrorAlert: AppMiddleware =
    ({ dispatch }) =>
    (next) =>
    (action) => {
        next(action);

        if (AlertActions.openErrorAlert.match(action)) {
            const {
                payload: { text, details, detailsNote, duration },
            } = action;
            dispatch(
                AlertActions.setAlert({
                    text,
                    ...(details && { details }),
                    ...(detailsNote && { detailsNote }),
                    duration,
                    visible: true,
                    type: "error",
                })
            );
        }
    };

/**
 * Middleware function for redux setalert action.
 *
 * @param {Object} dispatch - Dispatch function of the alert component.
 * @returns Function which is called before the actual action.
 */
const handleCloseOnTimeout: AppMiddleware = ({ dispatch }) => {
    let pendingClose: ReturnType<typeof setTimeout> | undefined;

    return (next) => (action) => {
        next(action);
        if (AlertActions.setAlert.match(action) || AlertActions.closeAlert.match(action)) {
            // A timer of an earlier alert must never close the alert that replaced it.
            clearTimeout(pendingClose);
            pendingClose = undefined;
        }
        if (AlertActions.setAlert.match(action)) {
            const {
                payload: { duration },
            } = action;
            if (duration) {
                pendingClose = setTimeout(() => {
                    dispatch(AlertActions.closeAlert());
                }, duration);
            }
        }
    };
};

// Combines as an array for the export.
const alertMiddlewares: AppMiddleware[] = [handleCloseOnTimeout, handleOpenErrorAlert, handleOpenSuccessAlert];

export default alertMiddlewares;
