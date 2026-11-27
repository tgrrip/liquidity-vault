// Неделя 11: второй тестовый токен, свой CLMM-пул Raydium в devnet и ручная позиция с кошелька.
//
// Пара: VLT (базовый токен vault, Ez3k…) и USDV (новый токен). Начальная цена: 1 VLT = 2 USDV.
// Конфиг пула: комиссия 0.25%, tickSpacing 60 (devnet amm config CD4a…Q1qu).
import {
  ApiV3PoolInfoConcentratedItem,
  ApiV3Token,
  ClmmKeys,
  LiquidityMathUtil,
  TickUtil,
} from "@raydium-io/raydium-sdk-v2";
import { TOKEN_PROGRAM_ID, createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import Decimal from "decimal.js";
import { explorer, readDeployments, saveDeployments, setup } from "./common";
import { CLMM_PROGRAM, initRaydium, poolInfoFromRpc, txVersion } from "./raydium";

const AMM_CONFIG = "CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu";
const INITIAL_PRICE = 2; // USDV за 1 VLT
const RANGE = 0.1; // ±10% вокруг текущей цены
const POSITION_VLT = 2_000; // сколько VLT кладём в ручную позицию

const tokenInfo = (mint: PublicKey, symbol: string): ApiV3Token => ({
  chainId: 103,
  address: mint.toBase58(),
  programId: TOKEN_PROGRAM_ID.toBase58(),
  logoURI: "",
  symbol,
  name: symbol,
  decimals: 6,
  tags: [],
  extensions: {},
});

async function main() {
  const { connection, payer } = setup();
  let dep = readDeployments();
  const raydium = await initRaydium(payer);

  // 1. Второй токен и баланс обоих у себя на кошельке
  const vlt = new PublicKey(dep.baseMint);
  const usdv = dep.quoteMint ? new PublicKey(dep.quoteMint) : await createMint(connection, payer, payer.publicKey, null, 6);
  dep = saveDeployments({ quoteMint: usdv.toBase58() });
  const myVlt = (await getOrCreateAssociatedTokenAccount(connection, payer, vlt, payer.publicKey)).address;
  const myUsdv = (await getOrCreateAssociatedTokenAccount(connection, payer, usdv, payer.publicKey)).address;
  if (!dep.txMintTestTokens) {
    await mintTo(connection, payer, vlt, myVlt, payer, 100_000 * 1e6);
    const sig = await mintTo(connection, payer, usdv, myUsdv, payer, 200_000 * 1e6);
    dep = saveDeployments({ txMintTestTokens: sig });
  }

  // 2. CLMM-пул
  if (!dep.poolId) {
    const configs = await raydium.api.getClmmConfigs();
    const cfg = configs.find((c) => c.id === AMM_CONFIG)!;
    const { execute, extInfo } = await raydium.clmm.createPool({
      programId: CLMM_PROGRAM,
      mint1: tokenInfo(vlt, "VLT"),
      mint2: tokenInfo(usdv, "USDV"),
      ammConfig: { ...cfg, id: new PublicKey(cfg.id), fundOwner: "", description: "" },
      initialPrice: new Decimal(INITIAL_PRICE),
      txVersion,
    });
    const { txId } = await execute({ sendAndConfirm: true });
    dep = saveDeployments({ poolId: extInfo.address.id, txCreatePool: txId });
    console.log(`пул создан: ${explorer("tx", txId)}`);
  }

  // 3. Ручная позиция ±10% вокруг текущей цены
  const { poolInfo, poolKeys } = (await poolInfoFromRpc(raydium, dep.poolId)) as {
    poolInfo: ApiV3PoolInfoConcentratedItem;
    poolKeys: ClmmKeys;
  };
  const vltIsA = poolInfo.mintA.address === vlt.toBase58();
  // цена в пуле — mintB за mintA; переводим в «USDV за VLT»
  const priceUsdvPerVlt = vltIsA ? poolInfo.price : 1 / poolInfo.price;
  console.log(`mintA=${poolInfo.mintA.address} (${vltIsA ? "VLT" : "USDV"}), цена ${priceUsdvPerVlt} USDV за VLT`);

  if (!dep.manualPositionNft) {
    const [pLow, pHigh] = [poolInfo.price * (1 - RANGE), poolInfo.price * (1 + RANGE)];
    const tick = (p: number) =>
      TickUtil.toTickIndex(TickUtil.priceToTick(new Decimal(p), 6, 6), poolInfo.config.tickSpacing);
    const tickLower = Math.min(tick(pLow), tick(pHigh));
    const tickUpper = Math.max(tick(pLow), tick(pHigh));

    const sqrtCur = TickUtil.priceToSqrtPriceX64(new Decimal(poolInfo.price), 6, 6);
    const sqrtLow = TickUtil.getSqrtPriceAtTick(tickLower);
    const sqrtHigh = TickUtil.getSqrtPriceAtTick(tickUpper);
    const base = vltIsA ? "MintA" : "MintB";
    const baseAmount = new BN(POSITION_VLT).mul(new BN(1e6));
    const { liquidity } = LiquidityMathUtil.getLiquidityAndAmountsFromAmount({
      sqrtPriceCurrentX64: sqrtCur,
      sqrtPriceLowerX64: sqrtLow,
      sqrtPriceUpperX64: sqrtHigh,
      amountInfo: { type: vltIsA ? "amountA" : "amountB", amount: baseAmount },
    });
    const { amountA, amountB } = LiquidityMathUtil.getAmountsForLiquidity(sqrtCur, sqrtLow, sqrtHigh, liquidity, true);
    const other = vltIsA ? amountB : amountA;

    const { execute, extInfo } = await raydium.clmm.openPositionFromBase({
      poolInfo,
      poolKeys,
      tickLower,
      tickUpper,
      base,
      ownerInfo: { useSOLBalance: false },
      liquidity: new BN(0),
      baseAmount,
      otherAmountMax: other.muln(101).divn(100), // +1% запас
      nft2022: true,
      txVersion,
      computeBudgetConfig: { units: 600_000, microLamports: 50_000 },
    });
    const { txId } = await execute({ sendAndConfirm: true });
    dep = saveDeployments({
      manualPositionNft: extInfo.nftMint.toBase58(),
      txManualPosition: txId,
      manualRange: {
        tickLower,
        tickUpper,
        priceLowUsdvPerVlt: vltIsA
          ? TickUtil.tickToPrice(tickLower, 6, 6).toNumber()
          : 1 / TickUtil.tickToPrice(tickUpper, 6, 6).toNumber(),
        priceHighUsdvPerVlt: vltIsA
          ? TickUtil.tickToPrice(tickUpper, 6, 6).toNumber()
          : 1 / TickUtil.tickToPrice(tickLower, 6, 6).toNumber(),
      },
    });
    console.log(`позиция открыта: ${explorer("tx", txId)}`);
  }

  // 4. Адреса пула — понадобятся на неделях 12–13
  dep = saveDeployments({
    pool: {
      id: poolKeys.id,
      programId: CLMM_PROGRAM.toBase58(),
      ammConfig: poolKeys.config.id,
      mintA: poolKeys.mintA.address,
      mintB: poolKeys.mintB.address,
      vaultA: poolKeys.vault.A,
      vaultB: poolKeys.vault.B,
      observation: poolKeys.observationId,
      exBitmap: poolKeys.exBitmapAccount,
      tickSpacing: poolInfo.config.tickSpacing,
      tradeFeeRate: poolInfo.config.tradeFeeRate,
    },
    poolPriceUsdvPerVlt: priceUsdvPerVlt,
  });
  console.log(JSON.stringify(dep.pool, null, 2));
  console.log(JSON.stringify(dep.manualRange));
  for (const k of ["quoteMint", "poolId", "manualPositionNft"]) console.log(`${k}: ${explorer("address", dep[k])}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
