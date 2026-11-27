// Деплой/апгрейд программы через BPF Upgradeable Loader обычными транзакциями.
// Нужен, потому что `solana program deploy` упирается в 408 у публичного devnet RPC:
// здесь чанки буфера пишутся небольшими пачками с повторами.
//
// npx ts-node scripts/deploy-program.ts [путь к .so] [keypair программы]
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import { RPC, loadWallet } from "./common";

const LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const BUFFER_META = 37; // enum tag (4) + Option<Pubkey> authority (33)
const PROGRAMDATA_META = 45; // enum tag (4) + slot (8) + Option<Pubkey> (33)
const CHUNK = 950;
const PARALLEL = 8;

const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u64 = (n: number) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};

// аренда: берём из RPC, при лимите 429 — по текущей ставке devnet (5080 лампортов/байт)
let rentConn: Connection;
const rentExempt = async (space: number) => {
  try {
    return await rentConn.getMinimumBalanceForRentExemption(space);
  } catch {
    return (128 + space) * 5080;
  }
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Отправить пачку транзакций с одним blockhash и дождаться подтверждения всех.
 * Минимум RPC-вызовов: 1 getLatestBlockhash + N sendTransaction + опрос статусов одним вызовом.
 */
async function sendBatch(conn: Connection, items: { tx: Transaction; signers: Keypair[] }[], label: string) {
  for (const it of items) {
    it.tx.instructions.unshift(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }));
  }
  let pending = items;
  for (let attempt = 1; pending.length > 0; attempt++) {
    if (attempt > 10) throw new Error(`${label}: не удалось подтвердить ${pending.length} транзакций`);
    try {
      const { blockhash } = await conn.getLatestBlockhash("confirmed");
      const sigs: string[] = [];
      for (const it of pending) {
        it.tx.recentBlockhash = blockhash;
        it.tx.feePayer = it.signers[0].publicKey;
        it.tx.signatures = [];
        it.tx.sign(...it.signers);
        sigs.push(await conn.sendRawTransaction(it.tx.serialize(), { skipPreflight: true, maxRetries: 5 }));
      }
      const done = new Set<number>();
      for (let poll = 0; poll < 20 && done.size < sigs.length; poll++) {
        await sleep(2000);
        const st = (await conn.getSignatureStatuses(sigs)).value;
        st.forEach((s, i) => {
          if (s?.err) throw new Error(`${label}: транзакция упала ${JSON.stringify(s.err)}`);
          if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) done.add(i);
        });
      }
      const last = sigs[sigs.length - 1];
      pending = pending.filter((_, i) => !done.has(i));
      if (pending.length === 0) return last;
      console.log(`  ${label}: ${pending.length} не подтвердились, повтор ${attempt}`);
    } catch (e: any) {
      const msg = String(e.message ?? e);
      if (msg.includes("транзакция упала")) throw e;
      console.log(`  ${label}: ${msg.slice(0, 90)} — жду и повторяю`);
      await sleep(5000 * attempt);
    }
  }
  return "";
}

const send = (conn: Connection, tx: Transaction, signers: Keypair[], label: string) =>
  sendBatch(conn, [{ tx, signers }], label);

async function main() {
  const soPath = process.argv[2] ?? path.join("target", "deploy", "liquidity_vault.so");
  const programKpPath = process.argv[3] ?? path.join("target", "deploy", "liquidity_vault-keypair.json");
  const bufferKpPath = path.join("keys", "buffer.json");

  const conn = new Connection(RPC, { commitment: "confirmed", disableRetryOnRateLimit: true });
  rentConn = conn;
  const payer = loadWallet();
  const programKp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(programKpPath, "utf8"))));
  const so = fs.readFileSync(soPath);
  const [programData] = PublicKey.findProgramAddressSync([programKp.publicKey.toBuffer()], LOADER);

  // буфер: переиспользуем keys/buffer.json, чтобы при обрыве продолжить запись
  fs.mkdirSync("keys", { recursive: true });
  let bufferKp: Keypair;
  if (fs.existsSync(bufferKpPath)) {
    bufferKp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(bufferKpPath, "utf8"))));
  } else {
    bufferKp = Keypair.generate();
    fs.writeFileSync(bufferKpPath, JSON.stringify(Array.from(bufferKp.secretKey)));
  }
  const buffer = bufferKp.publicKey;
  console.log(`программа ${programKp.publicKey.toBase58()}, размер ${so.length} байт, буфер ${buffer.toBase58()}`);

  const bufInfo = await conn.getAccountInfo(buffer);
  if (!bufInfo) {
    const space = BUFFER_META + so.length;
    const lamports = await rentExempt(space);
    const tx = new Transaction().add(
      SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: buffer, lamports, space, programId: LOADER }),
      new TransactionInstruction({
        programId: LOADER,
        keys: [
          { pubkey: buffer, isSigner: false, isWritable: true },
          { pubkey: payer.publicKey, isSigner: false, isWritable: false },
        ],
        data: u32(0), // InitializeBuffer
      }),
    );
    await send(conn, tx, [payer, bufferKp], "create buffer");
    console.log(`буфер создан (${(lamports / 1e9).toFixed(3)} SOL)`);
  } else if (bufInfo.data.length !== BUFFER_META + so.length) {
    throw new Error("keys/buffer.json от другого размера программы — удалите его или закройте буфер");
  }

  // пишем только те чанки, которые отличаются от уже записанного
  const current = (await conn.getAccountInfo(buffer))!.data.subarray(BUFFER_META);
  const chunks: number[] = [];
  for (let off = 0; off < so.length; off += CHUNK) {
    const want = so.subarray(off, off + CHUNK);
    if (!current.subarray(off, off + want.length).equals(want)) chunks.push(off);
  }
  console.log(`чанков к записи: ${chunks.length}`);
  for (let i = 0; i < chunks.length; i += PARALLEL) {
    const batch = chunks.slice(i, i + PARALLEL).map((off) => {
      const bytes = so.subarray(off, off + CHUNK);
      const tx = new Transaction().add(
        new TransactionInstruction({
          programId: LOADER,
          keys: [
            { pubkey: buffer, isSigner: false, isWritable: true },
            { pubkey: payer.publicKey, isSigner: true, isWritable: false },
          ],
          data: Buffer.concat([u32(1), u32(off), u64(bytes.length), bytes]), // Write
        }),
      );
      return { tx, signers: [payer] };
    });
    await sendBatch(conn, batch, `write ${i}`);
    console.log(`  записано ${Math.min(i + PARALLEL, chunks.length)}/${chunks.length}`);
  }

  const check = (await conn.getAccountInfo(buffer))!.data.subarray(BUFFER_META);
  if (!check.equals(so)) throw new Error("содержимое буфера не совпало с .so — запустите скрипт ещё раз");

  const programInfo = await conn.getAccountInfo(programKp.publicKey);
  let sig: string;
  if (!programInfo) {
    // первый деплой: создаём аккаунт программы и DeployWithMaxDataLen
    const lamports = await rentExempt(36);
    const tx = new Transaction().add(
      SystemProgram.createAccount({
        fromPubkey: payer.publicKey,
        newAccountPubkey: programKp.publicKey,
        lamports,
        space: 36,
        programId: LOADER,
      }),
      new TransactionInstruction({
        programId: LOADER,
        keys: [
          { pubkey: payer.publicKey, isSigner: true, isWritable: true },
          { pubkey: programData, isSigner: false, isWritable: true },
          { pubkey: programKp.publicKey, isSigner: false, isWritable: true },
          { pubkey: buffer, isSigner: false, isWritable: true },
          { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
          { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: payer.publicKey, isSigner: true, isWritable: false },
        ],
        data: Buffer.concat([u32(2), u64(so.length)]), // DeployWithMaxDataLen
      }),
    );
    sig = await send(conn, tx, [payer, programKp], "deploy");
  } else {
    // апгрейд: при необходимости расширяем programdata, затем Upgrade
    const pd = (await conn.getAccountInfo(programData))!;
    const need = PROGRAMDATA_META + so.length - pd.data.length;
    if (need > 0) {
      const tx = new Transaction().add(
        new TransactionInstruction({
          programId: LOADER,
          keys: [
            { pubkey: programData, isSigner: false, isWritable: true },
            { pubkey: programKp.publicKey, isSigner: false, isWritable: true },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
            { pubkey: payer.publicKey, isSigner: true, isWritable: true },
          ],
          // ExtendProgram (6); ExtendProgramChecked (9) в devnet пока не активирован
          data: Buffer.concat([u32(6), u32(need)]),
        }),
      );
      await send(conn, tx, [payer], "extend");
      console.log(`programdata расширен на ${need} байт`);
    }
    const tx = new Transaction().add(
      new TransactionInstruction({
        programId: LOADER,
        keys: [
          { pubkey: programData, isSigner: false, isWritable: true },
          { pubkey: programKp.publicKey, isSigner: false, isWritable: true },
          { pubkey: buffer, isSigner: false, isWritable: true },
          { pubkey: payer.publicKey, isSigner: false, isWritable: true },
          { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
          { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
          { pubkey: payer.publicKey, isSigner: true, isWritable: false },
        ],
        data: u32(3), // Upgrade
      }),
    );
    sig = await send(conn, tx, [payer], "upgrade");
  }
  fs.unlinkSync(bufferKpPath); // буфер закрыт лоадером, ключ больше не нужен
  console.log(`готово: https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  console.log(`баланс: ${((await conn.getBalance(payer.publicKey)) / 1e9).toFixed(4)} SOL`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
