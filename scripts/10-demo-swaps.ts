// Demo Day: несколько обменов туда-обратно с CLI-кошелька (это «другие трейдеры» пула),
// чтобы открытая позиция vault заработала комиссии прямо во время демонстрации.
//   npx ts-node scripts/10-demo-swaps.ts [пар обменов, по умолчанию 3] [USDV за обмен, по умолчанию 150]
import { TickArrayBitmapExtensionLayout, getPdaExBitmapAccount, swapInternal } from "@raydium-io/raydium-sdk-v2";
import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { explorer, readDeployments, setup } from "./common";
import { initRaydium, txVersion } from "./raydium";

const D = 1e6;

async function main() {
  const pairs = Number(process.argv[2] ?? 3);
  const usdv = Number(process.argv[3] ?? 150);
  const { connection, payer } = setup();
  const dep = readDeployments();
  const raydium = await initRaydium(payer);
  const programId = new PublicKey(dep.pool.programId);
  const poolId = new PublicKey(dep.poolId);
  const baseMint = new PublicKey(dep.baseMint);
  const quoteMint = new PublicKey(dep.quoteMint);
  const vltIsA = dep.pool.mintA === baseMint.toBase58();
  const bitmap = getPdaExBitmapAccount(programId, poolId).publicKey;

  async function swap(sellVlt: boolean, amount: number) {
    const zeroForOne = sellVlt ? vltIsA : !vltIsA;
    const { poolInfo, rpcData, configInfo, tickArrays } = await raydium.clmm.getSwapPoolInfo(poolId, zeroForOne);
    const bm = await connection.getAccountInfo(bitmap);
    const amountIn = new BN(Math.round(amount * D));
    const sim = swapInternal({
      programId,
      poolId,
      poolInfo: rpcData,
      tickArrays,
      configInfo,
      tickarrayBitmapExtension: TickArrayBitmapExtensionLayout.decode(bm!.data),
      amountSpecified: amountIn,
      sqrtPriceLimitX64: new BN(0),
      zeroForOne,
      isBaseInput: true,
      blockTimestamp: Math.floor(Date.now() / 1000),
      includeExtraTickArrays: true,
    });
    const { execute } = await raydium.clmm.swap({
      poolInfo,
      inputMint: (sellVlt ? baseMint : quoteMint).toBase58(),
      amountIn,
      amountOutMin: sim.amountCalculated.abs().muln(97).divn(100),
      observationId: rpcData.observationId,
      ownerInfo: { useSOLBalance: false },
      remainingAccounts: sim.accounts,
      txVersion,
      computeBudgetConfig: { units: 600_000, microLamports: 20_000 },
    });
    const { txId } = await execute({ sendAndConfirm: true });
    console.log(`продал ${amount} ${sellVlt ? "VLT" : "USDV"}: ${explorer("tx", txId)}`);
  }

  // покупаем VLT за usdv и продаём половину объёма VLT обратно — цена остаётся около текущей
  for (let i = 0; i < pairs; i++) {
    await swap(false, usdv);
    await swap(true, usdv / 2);
  }
  console.log("готово: на странице /admin нажмите «Собрать комиссии»");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
