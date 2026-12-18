/**
 * @module alert.actions - Defines the actions for the alert
 *     notification.
 */
import { createAction } from "@reduxjs/toolkit";

/**
 * Creates the payload for an alert action.
 *
 * @param {string} text - Text that the alert displays.
 * @param {string[]} details - Optional lines shown in an expandable section.
 * @param {string} detailsNote - Optional text that explains the details, shown above them.
 * @param {boolean} keepOpen - Keeps the alert open until it is closed, as an Error ID has to be readable and copyable.
 * @param {number} duration - Delay in ms after which the
 *     alert will be gone.
 * @returns Payload for the alert action.
 */
function prepareOpenAlert({
    text,
    details,
    detailsNote,
    keepOpen = false,
    duration,
}: {
    text: string;
    details?: string[];
    detailsNote?: string;
    keepOpen?: boolean;
    duration?: number;
}): {
    payload: { text: string; details?: string[]; detailsNote?: string; duration: number };
} {
    // An alert with details stays open until it is closed, so that the details can be read.
    const hasDetails = details !== undefined && details.length > 0;
    return {
        payload: {
            text,
            ...(hasDetails && { details }),
            ...(hasDetails && detailsNote !== undefined && { detailsNote }),
            duration: duration ?? (hasDetails || keepOpen ? 0 : 3000),
        },
    };
}

interface AlertPayload {
    text: string;
    details?: string[];
    detailsNote?: string;
    type: string;
    visible: boolean;
    duration?: number;
}

/**
 * Class for combining the alert action functions.
 */
export class AlertActions {
    /**
     * Action for opening a successful alert.
     * @function openSuccessAlert
     * @param {string} type - Action type.
     * @param {function} prepareAction - callback function to
     *      create the payload.
     * @returns Action function for a success alert.
     */
    static openSuccessAlert = createAction("[alert] open success alert", prepareOpenAlert);

    /**
     * Action for opening an error alert.
     * @function openErrorAlert
     * @param {string} type - Action type.
     * @param {function} prepareAction - callback function to
     *      create the payload.
     * @returns Action function for a success alert.
     */
    static openErrorAlert = createAction("[alert] open error alert", prepareOpenAlert);

    /**
     * Action for setting an alert up.
     * @function setAlert
     * @param {string} type - Action type.
     * @returns Action for setting an alert.
     */
    static setAlert = createAction<AlertPayload>("[alert] set alert");

    /**
     * Action for closing an alert.
     * @function closeAlert
     * @param {string} type - Action type.
     * @returns Action for closing an alert.
     */
    static closeAlert = createAction<void>("[alert] close alert");
}
