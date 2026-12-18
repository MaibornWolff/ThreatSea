/**
 * The name the editor gives a new connection, with its English prefix. Used only when a stored connection has no
 * name at all: an existing name, including an empty or renamed one, is user content and is kept as it is.
 */
export function defaultConnectionName(fromComponentName: string, toComponentName: string): string {
    return `Connection: ${fromComponentName} -> ${toComponentName}`;
}
