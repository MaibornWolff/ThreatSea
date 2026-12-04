import { sql } from "drizzle-orm";
import type { TransactionType } from "#db/index.js";

const TIMEOUT_IN_MILLISECONDS = 5000;
const POLL_INTERVAL_IN_MILLISECONDS = 20;

/**
 * Resolves once another session waits on a lock the given transaction holds, so a test can
 * continue without guessing how long the other session needs to reach the lock.
 * Polls through the blocking transaction itself, which needs no extra pool connection.
 *
 * @param {TransactionType} blockingTransaction - The transaction that holds the lock.
 * @returns {Promise<void>} Resolves when a session is blocked; rejects after 5 seconds.
 */
export async function waitUntilBlockedBy(blockingTransaction: TransactionType): Promise<void> {
    const deadline = Date.now() + TIMEOUT_IN_MILLISECONDS;

    while (Date.now() < deadline) {
        // pg_stat_activity keeps its first snapshot for the whole transaction; clear it so a
        // session the competitor opens after the first poll becomes visible.
        await blockingTransaction.execute(sql`SELECT pg_stat_clear_snapshot()`);
        const { rows } = await blockingTransaction.execute<{ blocked: number }>(
            sql`SELECT count(*)::int AS "blocked" FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))`
        );
        if (rows[0]?.blocked) {
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_IN_MILLISECONDS));
    }

    throw new Error(`No session was blocked within ${TIMEOUT_IN_MILLISECONDS} ms`);
}
