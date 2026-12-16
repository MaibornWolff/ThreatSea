/** Rows per insert statement. PostgreSQL binds at most 65535 parameters per statement; the widest row binds 13. */
export const INSERT_CHUNK_SIZE = 1000;

/**
 * Inserts rows in chunks, so that no statement exceeds the bind-parameter limit of PostgreSQL.
 *
 * @param {Row[]} rows - The rows to insert.
 * @param {Function} insertChunk - Inserts one chunk and resolves with its returned rows in the order of the chunk.
 * @param {number} chunkSize - The number of rows per statement.
 * @returns {Promise<Returned[]>} The returned rows of all chunks, in the order of the input rows.
 */
export async function insertInChunks<Row, Returned>(
    rows: Row[],
    insertChunk: (chunk: Row[]) => Promise<Returned[]>,
    chunkSize: number = INSERT_CHUNK_SIZE
): Promise<Returned[]> {
    const returned: Returned[] = [];
    for (let start = 0; start < rows.length; start += chunkSize) {
        returned.push(...(await insertChunk(rows.slice(start, start + chunkSize))));
    }
    return returned;
}
