/**
 * @module utils - Defines utility
 *     functions and variables for the api.
 */
import { CsrfApi } from "#api/csrf.api.ts";

export const API_URI = `${import.meta.env.VITE_API_URI ?? ""}/api`;

/**
 * Saves the csrf token as a string inside the local storage.
 * @param {string} token - csrf token.
 */
function setCSRFToken(token: string) {
    localStorage.setItem("csrfToken", token);
}

/**
 * Fetches the csrf token from the local storage.
 * @returns The csrf token as an object or null if it doesn't exist.
 */
function getCSRFToken(): string {
    return localStorage.getItem("csrfToken") ?? "";
}

let intervalId: ReturnType<typeof setInterval> | null = null;

/**
 * Starts an interval to refresh the CSRF token every 15 minutes.
 *
 * The CSRF token is only used for API requests and not used in any component.
 * Therefore, it is not necessary to handle the CSRF token with Redux.
 * @returns {Promise<void>}
 */
export async function startTokenRefresh(): Promise<void> {
    if (intervalId) {
        clearInterval(intervalId);
    }

    const token = await CsrfApi.getToken();
    setCSRFToken(token);

    intervalId = setInterval(
        async () => {
            const token = await CsrfApi.getToken();
            setCSRFToken(token);
        },
        15 * 60 * 1000
    );
}

/**
 * Cleanup function to stop the CSRF token refresh interval.
 */
export function stopTokenRefresh() {
    if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
    }
}

/** What the backend's error responses may carry; any field can be missing. */
interface ErrorResponseBody {
    type?: string;
    message?: string;
    code?: string;
    reason?: string;
    logId?: string;
    issues?: unknown;
    hasMoreIssues?: boolean;
    upgradedFrom?: string;
}

/**
 * Fetch api wrapper function which sends requests to a given
 * url.
 *
 * @param {string} endpoint - The directory path of the url.
 *     data from the fetch api call is unwrapped.
 * @param {object} config - Fetch api configuration object e.g post or get request.
 * @param {function} fetchDataFunc - Function that defines how the returned
 *     data from the fetch api call is unwrapped.
 * @param retry - Whether to retry the request if it fails due to an invalid CSRF token.
 * @returns The data received from the requested url.
 * @throws An error received from the fetch api response.
 */
export async function fetchAPI<T>(
    endpoint: string,
    config: {
        headers?: Record<string, string>;
        method: string;
        body?: string;
    } | null = null,
    fetchDataFunc: ((data: unknown) => T) | null = null,
    retry = true
): Promise<T> {
    const { headers = {} } = config || {};
    const fetchHeaders = {
        ...headers,
        "x-csrf-token": getCSRFToken(),
    };

    const response = await fetch(`${API_URI}${endpoint}`, {
        ...config,
        headers: fetchHeaders,
        credentials: "include",
    });

    if (!response.ok) {
        const body: unknown = await response.json().catch(() => ({}));
        // A body that is not an object, such as `null`, carries no error details.
        const data = typeof body === "object" && body !== null ? (body as ErrorResponseBody) : {};

        if (retry && data.code === "INVALIDCSRFTOKEN") {
            await startTokenRefresh();
            return fetchAPI(endpoint, config, fetchDataFunc, false);
        }

        const description =
            data.type === undefined && data.message === undefined
                ? `${response.status} ${response.statusText}`
                : `${data.type}: ${data.message}${data.logId ? ` | ${data.logId}` : ""}`;
        const error = new Error(description);

        error.name = data.type ?? "Error";
        Object.assign(error, {
            status: response.status,
            code: data.code,
            reason: data.reason,
            logId: data.logId,
            issues: data.issues,
            hasMoreIssues: data.hasMoreIssues,
            upgradedFrom: data.upgradedFrom,
        });

        throw error;
    }

    let result;
    if (response.status !== 204) {
        const data = await response.json();
        result = fetchDataFunc ? fetchDataFunc(data) : data;
    }

    return result;
}
