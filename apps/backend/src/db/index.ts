import * as schema from "#db/schema.js";
import * as relations from "#db/relations.js";
import { databaseConfig } from "#config/config.js";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { migrate } from "drizzle-orm/node-postgres/migrator";

export const pool = new Pool(databaseConfig);

export const db = drizzle({ schema: { ...schema, ...relations }, client: pool });
export type DatabaseType = typeof db;
export type TransactionType = Parameters<Parameters<DatabaseType["transaction"]>[0]>[0];

/**
 * Runs the work in the caller's transaction when one is given, otherwise in a new one.
 * Reusing the caller's transaction avoids the savepoint that a nested `transaction()` call would open.
 */
export async function runInTransaction<Result>(
    transaction: TransactionType | undefined,
    work: (transaction: TransactionType) => Promise<Result>
): Promise<Result> {
    return transaction ? await work(transaction) : await db.transaction(work);
}

export async function runMigrations() {
    await migrate(drizzle(pool), {
        migrationsFolder: "./drizzle",
    });
}
