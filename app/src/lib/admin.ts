// Действия администратора (недели 12–13) из браузера. Расчёты — Raydium SDK, как в scripts/05–06.
import { BN, Program } from "@anchor-lang/core";
import {
  DEV_API_URLS,
  LiquidityMathUtil,
  Raydium,
  TickArrayBitmapExtensionLayout,
  TickUtil,
  getPdaPersonalPositionAddress,
  getPdaProtocolPositionAddress,
  getPdaTickArrayAddress,
  swapInternal,
} from "@raydium-io/raydium-sdk-v2";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, unpackAccount } from "@solana/spl-token";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import Decimal from "decimal.js";
import type { LiquidityVault } from "./idl/liquidity_vault";
import { ADDR, UNIT, VLT_IS_A, workPda } from "./addresses";

let raydiumPromise: Promise<Raydium> | null = null;
function raydium(connection: Connection, owner: PublicKey) {
  raydiumPromise ??= Raydium.load({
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
  return raydiumPromise;
}

const poolVaultBase = VLT_IS_A ? ADDR.pool.vaultA : ADDR.pool.vaultB;
const poolVaultQuote = VLT_IS_A ? ADDR.pool.vaultB : ADDR.pool.vaultA;
const tickArrayStart = (tick: number, spacing: number) => Math.floor(tick / (60 * spacing)) * 60 * spacing;
const bitmapRemaining = [{ pubkey: ADDR.pool.exBitmap, isSigner: false, isWritable: true }];

// ---------------------------------------------------------------- swap

export async function quoteSwap(connection: Connection, owner: PublicKey, baseToQuote: boolean, amount: number) {
  const r = await raydium(connection, owner);
  const zeroForOne = baseToQuote ? VLT_IS_A : !VLT_IS_A;
  const { rpcData, configInfo, tickArrays } = await r.clmm.getSwapPoolInfo(ADDR.pool.id, zeroForOne);
  const bm = await connection.getAccountInfo(ADDR.pool.exBitmap);
  const sim = swapInternal({
    programId: ADDR.pool.program,
    poolId: ADDR.pool.id,
    poolInfo: rpcData,
    tickArrays,
    configInfo,
    tickarrayBitmapExtension: TickArrayBitmapExtensionLayout.decode(bm!.data),
    amountSpecified: new BN(Math.round(amount * UNIT).toString()),
    sqrtPriceLimitX64: new BN(0),
    zeroForOne,
    isBaseInput: true,
    blockTimestamp: Math.floor(Date.now() / 1000),
    includeExtraTickArrays: true,
  });
  return { expected: sim.amountCalculated.abs(), remaining: [ADDR.pool.exBitmap, ...sim.accounts] };
}

export async function ixSwap(
  program: Program<LiquidityVault>,
  admin: PublicKey,
  baseToQuote: boolean,
  amount: number,
  minOut: BN,
  remaining: PublicKey[],
) {
  return program.methods
    .swap(new BN(Math.round(amount * UNIT).toString()), minOut, baseToQuote)
    .accountsPartial({
      admin,
      vault: ADDR.vault,
      strategy: ADDR.strategy,
      baseMint: ADDR.baseMint,
      quoteMint: ADDR.quoteMint,
      baseReserve: ADDR.baseReserve,
      quoteReserve: ADDR.quoteReserve,
      ammConfig: ADDR.pool.ammConfig,
      poolState: ADDR.pool.id,
      poolVaultBase,
      poolVaultQuote,
      observationState: ADDR.pool.observation,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      memoProgram: ADDR.memo,
    })
    .remainingAccounts(remaining.map((pubkey) => ({ pubkey, isSigner: false, isWritable: true })))
    .instruction();
}

// ---------------------------------------------------------------- позиция

export async function buildOpenPosition(
  connection: Connection,
  program: Program<LiquidityVault>,
  admin: PublicKey,
  rangePct: number,
) {
  const r = await raydium(connection, admin);
  const { poolInfo } = await r.clmm.getPoolInfoFromRpc(ADDR.pool.id.toBase58());
  const spacing = poolInfo.config.tickSpacing;
  const tick = (p: number) => TickUtil.toTickIndex(TickUtil.priceToTick(new Decimal(p), 6, 6), spacing);
  const pct = rangePct / 100;
  const tickLower = Math.min(tick(poolInfo.price * (1 - pct)), tick(poolInfo.price * (1 + pct)));
  let tickUpper = Math.max(tick(poolInfo.price * (1 - pct)), tick(poolInfo.price * (1 + pct)));
  if (tickUpper === tickLower) tickUpper += spacing;

  const [b, q] = await connection.getMultipleAccountsInfo([ADDR.baseReserve, ADDR.quoteReserve]);
  const base = unpackAccount(ADDR.baseReserve, b!).amount;
  const quote = unpackAccount(ADDR.quoteReserve, q!).amount;
  const [availA, availB] = VLT_IS_A ? [base, quote] : [quote, base];
  const sqrtCur = TickUtil.priceToSqrtPriceX64(new Decimal(poolInfo.price), 6, 6);
  const sqrtLow = TickUtil.getSqrtPriceAtTick(tickLower);
  const sqrtHigh = TickUtil.getSqrtPriceAtTick(tickUpper);
  const liquidity = LiquidityMathUtil.getLiquidityFromAmounts(
    sqrtCur,
    sqrtLow,
    sqrtHigh,
    new BN(availA.toString()),
    new BN(availB.toString()),
  )
    .muln(98)
    .divn(100);
  if (liquidity.isZero()) throw new Error("В vault нет нужных токенов для позиции: сначала сделайте обмен");
  const { amountA, amountB } = LiquidityMathUtil.getAmountsForLiquidity(sqrtCur, sqrtLow, sqrtHigh, liquidity, true);
  const cap = (need: BN, have: bigint) => BN.min(need.muln(101).divn(100).addn(1), new BN(have.toString()));
  const [maxA, maxB] = [cap(amountA, availA), cap(amountB, availB)];
  const [maxBase, maxQuote] = VLT_IS_A ? [maxA, maxB] : [maxB, maxA];

  const nft = Keypair.generate();
  const taLower = tickArrayStart(tickLower, spacing);
  const taUpper = tickArrayStart(tickUpper, spacing);
  const ix = await program.methods
    .openPosition(tickLower, tickUpper, taLower, taUpper, liquidity, maxBase, maxQuote)
    .accountsPartial({
      admin,
      vault: ADDR.vault,
      strategy: ADDR.strategy,
      position: ADDR.position,
      authority: ADDR.authority,
      baseMint: ADDR.baseMint,
      quoteMint: ADDR.quoteMint,
      baseReserve: ADDR.baseReserve,
      quoteReserve: ADDR.quoteReserve,
      workBase: workPda(ADDR.baseMint),
      workQuote: workPda(ADDR.quoteMint),
      clmmProgram: ADDR.pool.program,
      poolState: ADDR.pool.id,
      protocolPosition: getPdaProtocolPositionAddress(ADDR.pool.program, ADDR.pool.id, tickLower, tickUpper).publicKey,
      tickArrayLower: getPdaTickArrayAddress(ADDR.pool.program, ADDR.pool.id, taLower).publicKey,
      tickArrayUpper: getPdaTickArrayAddress(ADDR.pool.program, ADDR.pool.id, taUpper).publicKey,
      personalPosition: getPdaPersonalPositionAddress(ADDR.pool.program, nft.publicKey).publicKey,
      positionNftMint: nft.publicKey,
      positionNftAccount: getAssociatedTokenAddressSync(nft.publicKey, ADDR.authority, true, TOKEN_2022_PROGRAM_ID),
      poolVaultBase,
      poolVaultQuote,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    })
    .remainingAccounts(bitmapRemaining)
    .instruction();
  return { ix, nft };
}

async function manageAccounts(program: Program<LiquidityVault>, admin: PublicKey) {
  const pos = await program.account.vaultPosition.fetch(ADDR.position);
  const spacing = 60;
  return {
    admin,
    vault: ADDR.vault,
    strategy: ADDR.strategy,
    position: ADDR.position,
    authority: ADDR.authority,
    baseMint: ADDR.baseMint,
    quoteMint: ADDR.quoteMint,
    baseReserve: ADDR.baseReserve,
    quoteReserve: ADDR.quoteReserve,
    clmmProgram: ADDR.pool.program,
    poolState: ADDR.pool.id,
    protocolPosition: getPdaProtocolPositionAddress(ADDR.pool.program, ADDR.pool.id, pos.tickLower, pos.tickUpper).publicKey,
    tickArrayLower: getPdaTickArrayAddress(ADDR.pool.program, ADDR.pool.id, tickArrayStart(pos.tickLower, spacing)).publicKey,
    tickArrayUpper: getPdaTickArrayAddress(ADDR.pool.program, ADDR.pool.id, tickArrayStart(pos.tickUpper, spacing)).publicKey,
    personalPosition: getPdaPersonalPositionAddress(ADDR.pool.program, pos.nftMint).publicKey,
    positionNftMint: pos.nftMint,
    positionNftAccount: getAssociatedTokenAddressSync(pos.nftMint, ADDR.authority, true, TOKEN_2022_PROGRAM_ID),
    poolVaultBase,
    poolVaultQuote,
    tokenProgram: TOKEN_PROGRAM_ID,
    tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    memoProgram: ADDR.memo,
  };
}

/** Передать права администратора другому кошельку. */
export async function ixSetAdmin(program: Program<LiquidityVault>, admin: PublicKey, newAdmin: PublicKey) {
  return program.methods.setAdmin(newAdmin).accountsPartial({ admin, vault: ADDR.vault }).instruction();
}

export async function ixCollectFees(program: Program<LiquidityVault>, admin: PublicKey) {
  return program.methods
    .collectFees()
    .accountsPartial(await manageAccounts(program, admin))
    .remainingAccounts(bitmapRemaining)
    .instruction();
}

/** Закрыть позицию; минимумы — 98% от расчётного по текущей цене. */
export async function ixClosePosition(connection: Connection, program: Program<LiquidityVault>, admin: PublicKey) {
  const pos = await program.account.vaultPosition.fetch(ADDR.position);
  const r = await raydium(connection, admin);
  const { poolInfo } = await r.clmm.getPoolInfoFromRpc(ADDR.pool.id.toBase58());
  const { amountA, amountB } = LiquidityMathUtil.getAmountsForLiquidity(
    TickUtil.priceToSqrtPriceX64(new Decimal(poolInfo.price), 6, 6),
    TickUtil.getSqrtPriceAtTick(pos.tickLower),
    TickUtil.getSqrtPriceAtTick(pos.tickUpper),
    new BN(pos.liquidity.toString()),
    false,
  );
  const [expBase, expQuote] = VLT_IS_A ? [amountA, amountB] : [amountB, amountA];
  return program.methods
    .closePosition(expBase.muln(98).divn(100), expQuote.muln(98).divn(100))
    .accountsPartial(await manageAccounts(program, admin))
    .remainingAccounts(bitmapRemaining)
    .instruction();
}
