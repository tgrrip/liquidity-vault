// Неделя 9: депозит в devnet. Сценарий из методички:
// admin вносит 1000 → 1000 share; vault «зарабатывает» +100; второй пользователь вносит 110 → 100 share.
import * as anchor from "@anchor-lang/core";
import {
  TOKEN_PROGRAM_ID,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import * as fs from "fs";
import { explorer, readDeployments, saveDeployments, setup } from "./common";
import { memberPda } from "../tests/helpers";

const DECIMALS = 1_000_000; // 6 знаков

/** Второй тестовый кошелёк хранится в keys/ (в .gitignore). */
function loadUser2(): Keypair {
  const file = "keys/user2.json";
  if (!fs.existsSync(file)) {
    fs.mkdirSync("keys", { recursive: true });
    fs.writeFileSync(file, JSON.stringify(Array.from(Keypair.generate().secretKey)));
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
}

async function main() {
  const { connection, payer, program } = setup();
  const dep = readDeployments();
  const baseMint = new PublicKey(dep.baseMint);
  const vault = new PublicKey(dep.vault);
  const shareMint = new PublicKey(dep.shareMint);
  const baseReserve = new PublicKey(dep.baseReserve);
  const user2 = loadUser2();

  // второму пользователю — немного SOL на комиссии и ренту
  if ((await connection.getBalance(user2.publicKey)) < 20_000_000) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(
        SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: user2.publicKey, lamports: 30_000_000 }),
      ),
      [payer],
    );
  }

  const adminBase = (await getOrCreateAssociatedTokenAccount(connection, payer, baseMint, payer.publicKey)).address;
  const user2Base = (await getOrCreateAssociatedTokenAccount(connection, payer, baseMint, user2.publicKey)).address;
  await mintTo(connection, payer, baseMint, adminBase, payer, 5_000 * DECIMALS);
  await mintTo(connection, payer, baseMint, user2Base, payer, 1_000 * DECIMALS);

  const member2 = memberPda(program.programId, vault, user2.publicKey);
  if (!(await connection.getAccountInfo(member2))) {
    await program.methods.openMember().accountsPartial({ user: user2.publicKey, vault }).signers([user2]).rpc();
  }

  const deposit = (user: Keypair, userBase: PublicKey, amount: number) =>
    program.methods
      .deposit(new anchor.BN(amount))
      .accountsPartial({
        user: user.publicKey,
        vault,
        member: memberPda(program.programId, vault, user.publicKey),
        baseMint,
        shareMint,
        baseReserve,
        userBase,
        userShares: getAssociatedTokenAddressSync(shareMint, user.publicKey),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc();

  const state = async (label: string) => {
    const reserve = Number((await getAccount(connection, baseReserve)).amount) / DECIMALS;
    const supply = Number((await getMint(connection, shareMint)).supply) / DECIMALS;
    console.log(`${label}: в vault ${reserve}, share выпущено ${supply}`);
  };

  await state("до");
  const txDeposit1 = await deposit(payer, adminBase, 1_000 * DECIMALS);
  await state("admin внёс 1000");

  // «доход» vault: +100 токенов прямо в хранилище (в неделе 13 это будут комиссии пула)
  const txIncome = await mintTo(connection, payer, baseMint, baseReserve, payer, 100 * DECIMALS);
  await state("vault заработал 100");

  const txDeposit2 = await deposit(user2, user2Base, 110 * DECIMALS);
  const user2Shares =
    Number((await getAccount(connection, getAssociatedTokenAddressSync(shareMint, user2.publicKey))).amount) / DECIMALS;
  await state("user2 внёс 110");
  console.log(`user2 получил share: ${user2Shares}`);

  saveDeployments({
    user2: user2.publicKey.toBase58(),
    user2Member: member2.toBase58(),
    txDepositAdmin: txDeposit1,
    txIncome,
    txDepositUser2: txDeposit2,
  });
  console.log(`deposit admin 1000: ${explorer("tx", txDeposit1)}`);
  console.log(`доход +100:         ${explorer("tx", txIncome)}`);
  console.log(`deposit user2 110:  ${explorer("tx", txDeposit2)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
