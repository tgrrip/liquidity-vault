// Подключение Raydium SDK v2 к devnet (по образцу raydium-sdk-V2-demo/src/config.ts).
import { DEV_API_URLS, DEVNET_PROGRAM_ID, Raydium, TxVersion } from "@raydium-io/raydium-sdk-v2";
import { Connection, Keypair } from "@solana/web3.js";
import { RPC } from "./common";

export const CLMM_PROGRAM = DEVNET_PROGRAM_ID.CLMM_PROGRAM_ID;
export const txVersion = TxVersion.V0;

/**
 * getPoolInfoFromRpc в SDK 0.2.87-alpha падает на пуле без инициализированных tick arrays
 * (новый пул без позиций): делает Object.values(undefined). На время вызова подменяем
 * Object.values так, чтобы для undefined он возвращал [] — остальное поведение не меняется.
 */
export async function poolInfoFromRpc(raydium: Raydium, poolId: string) {
  const original = Object.values;
  (Object as any).values = (o: any) => (o == null ? [] : original(o));
  try {
    return await raydium.clmm.getPoolInfoFromRpc(poolId);
  } finally {
    Object.values = original;
  }
}

export async function initRaydium(owner: Keypair) {
  const connection = new Connection(RPC, "confirmed");
  return Raydium.load({
    owner,
    connection,
    cluster: "devnet",
    disableFeatureCheck: true,
    disableLoadToken: true,
    blockhashCommitment: "confirmed",
    urlConfigs: {
      ...DEV_API_URLS,
      BASE_HOST: "https://api-v3-devnet.raydium.io",
      OWNER_BASE_HOST: "https://owner-v1-devnet.raydium.io",
      SWAP_HOST: "https://transaction-v1-devnet.raydium.io",
      CPMM_LOCK: "https://dynamic-ipfs-devnet.raydium.io/lock/cpmm/position",
    },
  });
}
