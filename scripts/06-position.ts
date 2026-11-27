// Неделя 13: vault открывает позицию в CLMM-пуле, собирает комиссии и закрывает её; затем ребалансировка.
//
//   npx ts-node scripts/06-position.ts            — весь сценарий
//
// Сценарий:
//   1) open  ±8% вокруг текущей цены на все средства vault;
//   2) обмены туда-обратно с кошелька администратора (как «другой пользователь пула»);
//   3) collect_fees → 4) close;
//   5) ребалансировка: open ±4% → крупный обмен выталкивает цену за диапазон → close → open вокруг новой цены.
import * as anchor from "@anchor-lang/core";
import {
  ApiV3PoolInfoConcentratedItem,
  LiquidityMathUtil,
  TickArrayBitmapExtensionLayout,
  TickUtil,
  getPdaExBitmapAccount,
  getPdaPersonalPositionAddress,
  getPdaProtocolPositionAddress,
  getPdaTickArrayAddress,
  swapInternal,
} from "@raydium-io/raydium-sdk-v2";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  AddressLookupTableProgram,
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import BN from "bn.js";
import Decimal from "decimal.js";
import { explorer, readDeployments, saveDeployments, setup } from "./common";
import { initRaydium, txVersion } from "./raydium";

const D = 1e6;
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { connection, payer, program } = setup();
  let dep = readDeployments();
  const raydium = await initRaydium(payer);

  const programId = new PublicKey(dep.pool.programId);
  const poolId = new PublicKey(dep.poolId);
  const vault = new PublicKey(dep.vault);
  const baseMint = new PublicKey(dep.baseMint);
  const quoteMint = new PublicKey(dep.quoteMint);
  const baseReserve = new PublicKey(dep.baseReserve);
  const quoteReserve = new PublicKey(dep.quoteReserve);
  const vltIsA = dep.pool.mintA === baseMint.toBase58();
  const pda = (seed: string, ...k: Buffer[]) =>
    PublicKey.findProgramAddressSync([Buffer.from(seed), vault.toBuffer(), ...k], program.programId)[0];
  const strategy = pda("strategy");
  const position = pda("position");
  const authority = pda("authority");
  const bitmap = getPdaExBitmapAccount(programId, poolId).publicKey;
  const poolVaultBase = new PublicKey(vltIsA ? dep.pool.vaultA : dep.pool.vaultB);
  const poolVaultQuote = new PublicKey(vltIsA ? dep.pool.vaultB : dep.pool.vaultA);

  const bal = async (a: PublicKey) => Number((await getAccount(connection, a)).amount);
  const reserves = async () => ({ base: await bal(baseReserve), quote: await bal(quoteReserve) });
  const fmt = (r: { base: number; quote: number }) => `${r.base / D} VLT + ${r.quote / D} USDV`;

  async function pool() {
    const { poolInfo } = await raydium.clmm.getPoolInfoFromRpc(poolId.toBase58());
    return poolInfo as ApiV3PoolInfoConcentratedItem;
  }
  const usdvPerVlt = (p: number) => (vltIsA ? p : 1 / p);
  const tickArrayStart = (tick: number, spacing: number) => Math.floor(tick / (60 * spacing)) * 60 * spacing;

  // ---- адресная таблица (LUT): open_position — ~30 аккаунтов, в обычную транзакцию не влезает
  let lut = dep.lut ? new PublicKey(dep.lut) : undefined;
  if (!lut) {
    const slot = await connection.getSlot("finalized");
    const [createIx, addr] = AddressLookupTableProgram.createLookupTable({
      authority: payer.publicKey,
      payer: payer.publicKey,
      recentSlot: slot,
    });
    const extendIx = AddressLookupTableProgram.extendLookupTable({
      payer: payer.publicKey,
      authority: payer.publicKey,
      lookupTable: addr,
      addresses: [
        program.programId, programId, poolId, vault, strategy, position, authority, baseMint, quoteMint,
        baseReserve, quoteReserve, pda("work", baseMint.toBuffer()), pda("work", quoteMint.toBuffer()),
        poolVaultBase, poolVaultQuote, new PublicKey(dep.pool.observation), new PublicKey(dep.pool.ammConfig), bitmap,
        TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, MEMO,
        anchor.web3.SystemProgram.programId, anchor.web3.SYSVAR_RENT_PUBKEY,
      ],
    });
    await send([createIx, extendIx], []);
    lut = addr;
    dep = saveDeployments({ lut: addr.toBase58() });
    await sleep(3000); // таблица становится активной со следующего слота
  }
  const lutAccount = (await connection.getAddressLookupTable(lut)).value!;

  async function send(ixs: TransactionInstruction[], extraSigners: Keypair[], useLut = false, allowFail = false) {
    for (let attempt = 1; ; attempt++) {
      try {
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        const msg = new TransactionMessage({
          payerKey: payer.publicKey,
          recentBlockhash: blockhash,
          instructions: [
            ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000_000 }),
            ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
            ...ixs,
          ],
        }).compileToV0Message(useLut ? [lutAccount] : []);
        const tx = new VersionedTransaction(msg);
        tx.sign([payer, ...extraSigners]);
        const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: allowFail });
        const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
        if (res.value.err && !allowFail) throw new Error(`tx ${sig} упала: ${JSON.stringify(res.value.err)}`);
        return sig;
      } catch (e: any) {
        const m = String(e.message ?? e);
        if (attempt >= 4 || m.includes("упала") || m.includes("custom program error") || m.includes("Simulation failed")) throw e;
        console.log(`  повтор (${m.slice(0, 80)})`);
        await sleep(3000 * attempt);
      }
    }
  }

  // ---- действия vault

  /** Открыть позицию ±pct вокруг текущей цены, отдав почти все средства vault. */
  async function openPosition(pct: number, label: string) {
    const p = await pool();
    const spacing = p.config.tickSpacing;
    const tick = (price: number) => TickUtil.toTickIndex(TickUtil.priceToTick(new Decimal(price), 6, 6), spacing);
    let tickLower = Math.min(tick(p.price * (1 - pct)), tick(p.price * (1 + pct)));
    let tickUpper = Math.max(tick(p.price * (1 - pct)), tick(p.price * (1 + pct)));
    if (tickLower === tickUpper) tickUpper += spacing;

    const r = await reserves();
    const sqrtCur = TickUtil.priceToSqrtPriceX64(new Decimal(p.price), 6, 6);
    const sqrtLow = TickUtil.getSqrtPriceAtTick(tickLower);
    const sqrtHigh = TickUtil.getSqrtPriceAtTick(tickUpper);
    const [availA, availB] = vltIsA ? [r.base, r.quote] : [r.quote, r.base];
    // ликвидность, которую можно обеспечить имеющимися токенами, с запасом 2% на движение цены
    const liquidity = LiquidityMathUtil.getLiquidityFromAmounts(sqrtCur, sqrtLow, sqrtHigh, new BN(availA), new BN(availB))
      .muln(98)
      .divn(100);
    const { amountA, amountB } = LiquidityMathUtil.getAmountsForLiquidity(sqrtCur, sqrtLow, sqrtHigh, liquidity, true);
    // максимум, который vault готов отдать: расчётное +1%, но не больше, чем есть
    const cap = (need: BN, have: number) => BN.min(need.muln(101).divn(100).addn(1), new BN(have));
    const [maxA, maxB] = [cap(amountA, availA), cap(amountB, availB)];
    const [maxBase, maxQuote] = vltIsA ? [maxA, maxB] : [maxB, maxA];

    const nft = Keypair.generate();
    const taLower = tickArrayStart(tickLower, spacing);
    const taUpper = tickArrayStart(tickUpper, spacing);
    const ix = await program.methods
      .openPosition(tickLower, tickUpper, taLower, taUpper, liquidity, maxBase, maxQuote)
      .accountsPartial({
        admin: payer.publicKey,
        vault,
        strategy,
        position,
        authority,
        baseMint,
        quoteMint,
        baseReserve,
        quoteReserve,
        workBase: pda("work", baseMint.toBuffer()),
        workQuote: pda("work", quoteMint.toBuffer()),
        clmmProgram: programId,
        poolState: poolId,
        protocolPosition: getPdaProtocolPositionAddress(programId, poolId, tickLower, tickUpper).publicKey,
        tickArrayLower: getPdaTickArrayAddress(programId, poolId, taLower).publicKey,
        tickArrayUpper: getPdaTickArrayAddress(programId, poolId, taUpper).publicKey,
        personalPosition: getPdaPersonalPositionAddress(programId, nft.publicKey).publicKey,
        positionNftMint: nft.publicKey,
        positionNftAccount: getAssociatedTokenAddressSync(nft.publicKey, authority, true, TOKEN_2022_PROGRAM_ID),
        poolVaultBase,
        poolVaultQuote,
        tokenProgram: TOKEN_PROGRAM_ID,
        tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      })
      .remainingAccounts([{ pubkey: bitmap, isSigner: false, isWritable: true }])
      .instruction();
    const before = await reserves();
    const sig = await send([ix], [nft], true);
    const after = await reserves();
    const info = {
      label,
      sig,
      nft: nft.publicKey.toBase58(),
      tickLower,
      tickUpper,
      priceLow: usdvPerVlt(TickUtil.tickToPrice(vltIsA ? tickLower : tickUpper, 6, 6).toNumber()),
      priceHigh: usdvPerVlt(TickUtil.tickToPrice(vltIsA ? tickUpper : tickLower, 6, 6).toNumber()),
      priceAtOpen: usdvPerVlt(p.price),
      liquidity: liquidity.toString(),
      putBase: (before.base - after.base) / D,
      putQuote: (before.quote - after.quote) / D,
    };
    console.log(`open [${label}]: диапазон ${info.priceLow.toFixed(4)}–${info.priceHigh.toFixed(4)} USDV/VLT, в позицию ${info.putBase} VLT + ${info.putQuote} USDV`);
    console.log(`  ${explorer("tx", sig)}`);
    return info;
  }

  async function manageAccounts() {
    const pos = await program.account.vaultPosition.fetch(position);
    const spacing = (await pool()).config.tickSpacing;
    return {
      admin: payer.publicKey,
      vault,
      strategy,
      position,
      authority,
      baseMint,
      quoteMint,
      baseReserve,
      quoteReserve,
      clmmProgram: programId,
      poolState: poolId,
      protocolPosition: getPdaProtocolPositionAddress(programId, poolId, pos.tickLower, pos.tickUpper).publicKey,
      tickArrayLower: getPdaTickArrayAddress(programId, poolId, tickArrayStart(pos.tickLower, spacing)).publicKey,
      tickArrayUpper: getPdaTickArrayAddress(programId, poolId, tickArrayStart(pos.tickUpper, spacing)).publicKey,
      personalPosition: getPdaPersonalPositionAddress(programId, pos.nftMint).publicKey,
      positionNftMint: pos.nftMint,
      positionNftAccount: getAssociatedTokenAddressSync(pos.nftMint, authority, true, TOKEN_2022_PROGRAM_ID),
      poolVaultBase,
      poolVaultQuote,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      memoProgram: MEMO,
    };
  }
  const bitmapRemaining = [{ pubkey: bitmap, isSigner: false, isWritable: true }];

  async function collectFees() {
    const before = await reserves();
    const ix = await program.methods.collectFees().accountsPartial(await manageAccounts()).remainingAccounts(bitmapRemaining).instruction();
    const sig = await send([ix], [], true);
    const after = await reserves();
    const fees = { base: (after.base - before.base) / D, quote: (after.quote - before.quote) / D, sig };
    console.log(`collect_fees: +${fees.base} VLT, +${fees.quote} USDV  ${explorer("tx", sig)}`);
    return fees;
  }

  /** Закрыть позицию; минимум на возврат — 98% от расчётного по текущей цене. */
  async function closePosition(label: string) {
    const pos = await program.account.vaultPosition.fetch(position);
    const p = await pool();
    const sqrtCur = TickUtil.priceToSqrtPriceX64(new Decimal(p.price), 6, 6);
    const { amountA, amountB } = LiquidityMathUtil.getAmountsForLiquidity(
      sqrtCur,
      TickUtil.getSqrtPriceAtTick(pos.tickLower),
      TickUtil.getSqrtPriceAtTick(pos.tickUpper),
      new BN(pos.liquidity.toString()),
      false,
    );
    const [expBase, expQuote] = vltIsA ? [amountA, amountB] : [amountB, amountA];
    const [minBase, minQuote] = [expBase.muln(98).divn(100), expQuote.muln(98).divn(100)];
    const before = await reserves();
    const ix = await program.methods
      .closePosition(minBase, minQuote)
      .accountsPartial(await manageAccounts())
      .remainingAccounts(bitmapRemaining)
      .instruction();
    const sig = await send([ix], [], true);
    const after = await reserves();
    const got = { label, base: (after.base - before.base) / D, quote: (after.quote - before.quote) / D, sig, priceAtClose: usdvPerVlt(p.price) };
    console.log(`close [${label}]: вернулось ${got.base} VLT + ${got.quote} USDV (цена ${got.priceAtClose.toFixed(4)})  ${explorer("tx", sig)}`);
    return got;
  }

  // ---- обмены с кошелька администратора (не через vault) — «другой участник пула»
  async function userSwap(sellVlt: boolean, amount: number) {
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
    const price = usdvPerVlt((await pool()).price);
    console.log(`  обмен: продал ${amount} ${sellVlt ? "VLT" : "USDV"} → цена ${price.toFixed(4)} USDV/VLT  ${explorer("tx", txId)}`);
    return { txId, price };
  }

  // ================================================================ сценарий
  const log: Record<string, any> = {};
  console.log(`vault: ${fmt(await reserves())}, цена ${usdvPerVlt((await pool()).price).toFixed(4)} USDV/VLT`);

  // 1. открыть позицию ±8%
  log.open1 = await openPosition(0.08, "позиция 1, ±8%");
  log.afterOpen1 = await reserves();

  // 2. обмены с другого кошелька: туда-обратно, цена остаётся в диапазоне
  log.swaps = [];
  for (let i = 0; i < 3; i++) {
    log.swaps.push(await userSwap(false, 150)); // покупают VLT за 150 USDV
    log.swaps.push(await userSwap(true, 75)); // продают 75 VLT
  }

  // 3. собрать комиссии
  log.fees = await collectFees();

  // 4. закрыть позицию
  log.close1 = await closePosition("позиция 1");
  log.afterClose1 = await reserves();

  // 5. ребалансировка
  log.open2 = await openPosition(0.04, "позиция 2, ±4%");
  // крупная покупка VLT выталкивает цену выше верхней границы
  let push = await userSwap(false, 1500);
  for (let i = 0; i < 3 && push.price <= log.open2.priceHigh; i++) push = await userSwap(false, 1500);
  log.pushOut = { price: push.price, txId: push.txId, outOfRange: push.price > log.open2.priceHigh };
  log.close2 = await closePosition("позиция 2 (цена вне диапазона)");
  log.open3 = await openPosition(0.04, "позиция 3, вокруг новой цены");
  log.final = await reserves();

  const pos = await program.account.vaultPosition.fetch(position);
  log.totals = {
    feesBase: pos.feesBaseTotal.toNumber() / D,
    feesQuote: pos.feesQuoteTotal.toNumber() / D,
    openedCount: pos.openedCount,
  };
  saveDeployments({ week13: log, position: position.toBase58(), authority: authority.toBase58() });
  console.log(JSON.stringify(log.totals));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
