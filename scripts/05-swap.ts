// Неделя 12: vault меняет VLT → USDV через наш CLMM-пул (CPI swap_v2).
// 1) set_pool — привязать vault к пулу и создать хранилище USDV;
// 2) успешный обмен с минимумом на 1% меньше ожидаемого;
// 3) обмен с невыполнимым минимумом — отклоняется (slippage), транзакция остаётся в сети с ошибкой.
import * as anchor from "@anchor-lang/core";
import {
  TickArrayBitmapExtensionLayout,
  getPdaExBitmapAccount,
  swapInternal,
} from "@raydium-io/raydium-sdk-v2";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAccount } from "@solana/spl-token";
import { ComputeBudgetProgram, PublicKey, Transaction } from "@solana/web3.js";
import BN from "bn.js";
import { explorer, readDeployments, saveDeployments, setup } from "./common";
import { initRaydium } from "./raydium";

const D = 1e6;
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

async function main() {
  const { connection, payer, program } = setup();
  let dep = readDeployments();
  const raydium = await initRaydium(payer);

  const vault = new PublicKey(dep.vault);
  const baseMint = new PublicKey(dep.baseMint);
  const quoteMint = new PublicKey(dep.quoteMint);
  const poolId = new PublicKey(dep.poolId);
  const [strategy] = PublicKey.findProgramAddressSync([Buffer.from("strategy"), vault.toBuffer()], program.programId);
  const [quoteReserve] = PublicKey.findProgramAddressSync(
    [Buffer.from("reserve"), vault.toBuffer(), quoteMint.toBuffer()],
    program.programId,
  );

  // 1. set_pool
  if (!(await connection.getAccountInfo(strategy))) {
    const sig = await program.methods
      .setPool()
      .accountsPartial({
        admin: payer.publicKey,
        vault,
        strategy,
        poolState: poolId,
        baseMint,
        quoteMint,
        quoteReserve,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();
    dep = saveDeployments({ strategy: strategy.toBase58(), quoteReserve: quoteReserve.toBase58(), txSetPool: sig });
    console.log(`set_pool: ${explorer("tx", sig)}`);
  }

  const vltIsA = dep.pool.mintA === baseMint.toBase58();
  const zeroForOne = vltIsA; // продаём VLT: если VLT — mintA, это A→B
  const bal = async (a: PublicKey) => Number((await getAccount(connection, a)).amount);
  const poolPrice = async () => {
    const { poolInfo } = await raydium.clmm.getPoolInfoFromRpc(poolId.toBase58());
    return vltIsA ? poolInfo.price : 1 / poolInfo.price; // USDV за VLT
  };

  /** Ожидаемый выход по текущему состоянию пула + нужные tick arrays — тем же симулятором, что в SDK. */
  async function quote(amountIn: BN) {
    const { rpcData, configInfo, tickArrays } = await raydium.clmm.getSwapPoolInfo(poolId, zeroForOne);
    const programId = new PublicKey(dep.pool.programId);
    const bitmap = getPdaExBitmapAccount(programId, poolId).publicKey;
    const bitmapInfo = await connection.getAccountInfo(bitmap);
    const sim = swapInternal({
      programId,
      poolId,
      poolInfo: rpcData,
      tickArrays,
      configInfo,
      tickarrayBitmapExtension: TickArrayBitmapExtensionLayout.decode(bitmapInfo!.data),
      amountSpecified: amountIn,
      sqrtPriceLimitX64: new BN(0),
      zeroForOne,
      isBaseInput: true,
      blockTimestamp: Math.floor(Date.now() / 1000),
      includeExtraTickArrays: true,
    });
    return { expected: sim.amountCalculated.abs(), remaining: [bitmap, ...sim.accounts] };
  }

  async function swapTx(amountIn: BN, minOut: BN, remaining: PublicKey[]) {
    const ix = await program.methods
      .swap(amountIn, minOut, true)
      .accountsPartial({
        admin: payer.publicKey,
        vault,
        strategy,
        baseMint,
        quoteMint,
        baseReserve: new PublicKey(dep.baseReserve),
        quoteReserve,
        ammConfig: new PublicKey(dep.pool.ammConfig),
        poolState: poolId,
        poolVaultBase: new PublicKey(vltIsA ? dep.pool.vaultA : dep.pool.vaultB),
        poolVaultQuote: new PublicKey(vltIsA ? dep.pool.vaultB : dep.pool.vaultA),
        observationState: new PublicKey(dep.pool.observation),
        tokenProgram: TOKEN_PROGRAM_ID,
        tokenProgram2022: TOKEN_2022_PROGRAM_ID,
        memoProgram: MEMO,
      })
      .remainingAccounts(remaining.map((pubkey) => ({ pubkey, isSigner: false, isWritable: true })))
      .instruction();
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ix);
    tx.feePayer = payer.publicKey;
    tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
    tx.sign(payer);
    // skipPreflight: даже обречённая транзакция попадёт в сеть — нужна ссылка на отклонённый обмен
    const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true });
    const res = await connection.confirmTransaction(sig, "confirmed");
    return { sig, err: res.value.err };
  }

  const baseReserve = new PublicKey(dep.baseReserve);
  const priceBefore = await poolPrice();
  console.log(`до: vault ${(await bal(baseReserve)) / D} VLT / ${(await bal(quoteReserve)) / D} USDV, цена ${priceBefore.toFixed(6)} USDV за VLT`);

  // 2. Успешный обмен: 100 VLT, минимум = ожидаемое − 1%
  const amountIn = new BN(100 * D);
  const q1 = await quote(amountIn);
  const min1 = q1.expected.muln(99).divn(100);
  console.log(`ожидаем ${q1.expected.toNumber() / D} USDV, минимум ${min1.toNumber() / D}`);
  const ok = await swapTx(amountIn, min1, q1.remaining);
  if (ok.err) throw new Error(`обмен упал: ${JSON.stringify(ok.err)} ${explorer("tx", ok.sig)}`);
  const priceAfter = await poolPrice();
  const usdvAfter = (await bal(quoteReserve)) / D;
  console.log(`обмен ок: ${explorer("tx", ok.sig)}`);
  console.log(`после: vault ${(await bal(baseReserve)) / D} VLT / ${usdvAfter} USDV, цена ${priceAfter.toFixed(6)}`);

  // 3. Отклонённый обмен: требуем на 5% больше, чем пул может дать
  const q2 = await quote(amountIn);
  const min2 = q2.expected.muln(105).divn(100);
  const bad = await swapTx(amountIn, min2, q2.remaining);
  console.log(`отклонённый обмен (min ${min2.toNumber() / D}, ожидалось ${q2.expected.toNumber() / D}): ${JSON.stringify(bad.err)} ${explorer("tx", bad.sig)}`);
  const logs = (await connection.getTransaction(bad.sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }))?.meta?.logMessages ?? [];
  console.log(logs.filter((l) => /Error|error|failed/.test(l)).join("\n"));

  const st = await program.account.strategy.fetch(strategy);
  saveDeployments({
    txSwapOk: ok.sig,
    txSwapRejected: bad.sig,
    swap12: {
      amountInVlt: 100,
      expectedUsdv: q1.expected.toNumber() / D,
      minUsdv: min1.toNumber() / D,
      receivedUsdv: usdvAfter,
      priceBefore,
      priceAfter,
      rejectedMinUsdv: min2.toNumber() / D,
      rejectedExpectedUsdv: q2.expected.toNumber() / D,
    },
  });
  console.log(`strategy.locked = ${st.locked}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
