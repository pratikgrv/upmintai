import Coingecko from "@coingecko/coingecko-typescript";
import { getEnv } from "../env.js";

let clientInstance: Coingecko | null = null;

export function getCoinGeckoClient(): Coingecko {
  if (clientInstance) return clientInstance;
  const env = getEnv();

  if (env.COINGECKO_PLAN === "demo") {
    clientInstance = new Coingecko({
      demoAPIKey: env.COINGECKO_API_KEY || undefined,
      environment: "demo",
      maxRetries: 2,
    });
  } else {
    clientInstance = new Coingecko({
      proAPIKey: env.COINGECKO_API_KEY || undefined,
      environment: "pro",
      maxRetries: 2,
    });
  }

  return clientInstance;
}

export async function paceRequest(ms = 140): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
