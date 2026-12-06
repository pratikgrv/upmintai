import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
	DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
	DATABASE_URL_POOLED: z.string().min(1, "DATABASE_URL_POOLED is required"),
	COINGECKO_API_KEY: z.string().optional().default(""),
	COINGECKO_PLAN: z.enum(["analyst", "demo"]).default("analyst"),
	GEMINI_API_KEY: z.string().optional().default(""),
	GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional().default(""),
	GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
	SOLANA_RPC_URL: z
		.string()
		.url()
		.default("https://api.mainnet-beta.solana.com"),
	PORT: z.coerce.number().int().min(1).max(65535).default(3001),
	ENABLE_SCHEDULER: z.enum(["true", "false"]).default("false"),
	INGEST_INTERVAL_MINUTES: z.coerce.number().int().min(10).max(1440).default(30),
	NODE_ENV: z
		.enum(["development", "production", "test"])
		.default("development"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
	if (cachedEnv) return cachedEnv;
	const parsed = envSchema.safeParse(process.env);
	if (!parsed.success) {
		const issues = parsed.error.issues
			.map((i) => `${i.path.join(".")}: ${i.message}`)
			.join("; ");
		throw new Error(`Invalid environment configuration: ${issues}`);
	}
	cachedEnv = parsed.data;
	return cachedEnv;
}

export function getGeminiApiKey(): string {
	const env = getEnv();
	return env.GOOGLE_GENERATIVE_AI_API_KEY || env.GEMINI_API_KEY;
}
