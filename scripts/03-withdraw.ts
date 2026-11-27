// Неделя 10: вывод из vault в devnet и разбор inner instructions (CPI) транзакции.
import * as anchor from "@anchor-lang/core";
import { TOKEN_PROGRAM_ID, getAccount, getAssociatedTokenAddressSync, getMint } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import { explorer, readDeployments, saveDeployments, setup } from "./common";
import { memberPda } from "../tests/helpers";

const D = 1_000_000;

async function main() {
  const { connection, payer, program } = setup();
  const dep = readDeployments();
  const baseMint = new PublicKey(dep.baseMint);
  const vault = new PublicKey(dep.vault);
  const shareMint = new PublicKey(dep.shareMint);
  const baseReserve = new PublicKey(dep.baseReserve);
  const user2 = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("keys/user2.json", "utf8"))));

  const withdraw = (user: Keypair, shares: number) =>
    program.methods
      .withdraw(new anchor.BN(shares))
      .accountsPartial({
        user: user.publicKey,
        vault,
        member: memberPda(program.programId, vault, user.publicKey),
        baseMint,
        shareMint,
        baseReserve,
        userBase: getAssociatedTokenAddressSync(baseMint, user.publicKey),
        userShares: getAssociatedTokenAddressSync(shareMint, user.publicKey),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc();

  const state = async (label: string) => {
    const reserve = Number((await getAccount(connection, baseReserve)).amount) / D;
    const supply = Number((await getMint(connection, shareMint)).supply) / D;
    console.log(`${label}: в vault ${reserve}, share ${supply}, цена share ${(reserve / supply).toFixed(4)}`);
  };

  const user2Base = getAssociatedTokenAddressSync(baseMint, user2.publicKey);
  await state("до");
  const before = Number((await getAccount(connection, user2Base)).amount);
  const txUser2 = await withdraw(user2, 100 * D);
  const got = (Number((await getAccount(connection, user2Base)).amount) - before) / D;
  await state(`user2 вернул 100 share, получил ${got}`);

  const txAdmin = await withdraw(payer, 500 * D);
  await state("admin вернул 500 share");

  // inner instructions: какие CPI сделала программа внутри вывода
  const tx = await connection.getParsedTransaction(txUser2, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  console.log("inner instructions вывода user2:");
  for (const group of tx?.meta?.innerInstructions ?? []) {
    for (const ix of group.instructions as any[]) {
      console.log(`  ${ix.program ?? ix.programId.toBase58()}: ${ix.parsed?.type ?? "?"} ${JSON.stringify(ix.parsed?.info ?? {})}`);
    }
  }

  saveDeployments({ txWithdrawUser2: txUser2, txWithdrawAdmin: txAdmin });
  console.log(`withdraw user2 100 share: ${explorer("tx", txUser2)}`);
  console.log(`withdraw admin 500 share: ${explorer("tx", txAdmin)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
