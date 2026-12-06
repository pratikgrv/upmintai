import { getEnv } from "../env.js";
import type { SolanaVerifyResponse } from "../../shared/types.js";

interface RpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

interface TokenSupplyResult {
  value?: {
    amount: string;
    decimals: number;
    uiAmountString?: string;
  };
}

interface AccountInfoResult {
  value: {
    lamports: number;
    owner: string;
    executable: boolean;
  } | null;
}

async function callSolanaRpc<T>(
  method: string,
  params: unknown[],
): Promise<T> {
  const { SOLANA_RPC_URL } = getEnv();
  const res = await fetch(SOLANA_RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }

  const json = (await res.json()) as RpcResponse<T>;
  if (json.error) {
    throw new Error(`Solana RPC error ${json.error.code}: ${json.error.message}`);
  }
  if (json.result === undefined) {
    throw new Error("Solana RPC returned empty result");
  }
  return json.result;
}

export async function verifySolanaAddress(
  address: string,
  kind: "mint" | "pool",
): Promise<SolanaVerifyResponse> {
  const checkedAt = new Date().toISOString();
  try {
    if (kind === "mint") {
      const supply = await callSolanaRpc<TokenSupplyResult>("getTokenSupply", [
        address,
      ]);
      const val = supply.value;
      return {
        verified: Boolean(val),
        network: "mainnet-beta",
        address,
        kind,
        existsOnchain: Boolean(val),
        supplyFormatted: val?.uiAmountString ?? val?.amount,
        decimals: val?.decimals,
        checkedAt,
      };
    }

    const account = await callSolanaRpc<AccountInfoResult>("getAccountInfo", [
      address,
      { encoding: "base64" },
    ]);
    return {
      verified: Boolean(account.value),
      network: "mainnet-beta",
      address,
      kind,
      existsOnchain: Boolean(account.value),
      ownerProgram: account.value?.owner,
      lamports: account.value?.lamports,
      checkedAt,
    };
  } catch (err) {
    return {
      verified: false,
      network: "mainnet-beta",
      address,
      kind,
      existsOnchain: false,
      error: err instanceof Error ? err.message : "RPC verification failed",
      checkedAt,
    };
  }
}
