import dns from "node:dns";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "../env.js";
import * as schema from "./schema.js";

dns.setDefaultResultOrder("ipv4first");

let clientInstance: ReturnType<typeof postgres> | null = null;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
	if (dbInstance) return dbInstance;
	const { DATABASE_URL_POOLED } = getEnv();
	clientInstance = postgres(DATABASE_URL_POOLED, {
		max: 5,
		idle_timeout: 20,
		connect_timeout: 30,
		max_lifetime: 60 * 5,
		keep_alive: 30,
		prepare: false,
	});
	dbInstance = drizzle(clientInstance, { schema });
	return dbInstance;
}

export async function closeDb() {
	if (clientInstance) {
		await clientInstance.end();
		clientInstance = null;
		dbInstance = null;
	}
}

export { schema };
