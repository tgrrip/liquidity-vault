// Faucet тестовых VLT для демо: создать хранилище faucet, пополнить его и проверить claim кошельком user2.
//   npx ts-node scripts/08-faucet.ts [сколько VLT допечатать в faucet, по умолчанию 100000]
import { TOKEN_PROGRAM_ID, getAccount, getAssociatedTokenAddressSync, mintTo } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import { explorer, readDeployments, saveDeployments, setup } from "./common";

const D = 1e6;

async function main() {
  const { connection, payer, program } = setup();
  const dep = readDeployments();
  const vault = new PublicKey(dep.vault);
  const baseMint = new PublicKey(dep.baseMint);
  const [faucet] = PublicKey.findProgramAddressSync([Buffer.from("faucet"), vault.toBuffer()], program.programId);
  const topUp = Number(process.argv[2] ?? 100_000);
  const out: Record<string, string> = { faucetReserve: faucet.toBase58() };

  if (!(await connection.getAccountInfo(faucet))) {
    out.txInitFaucet = await program.methods
      .initFaucet()
      .accountsPartial({ admin: payer.publicKey, vault, baseMint, faucetReserve: faucet, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    console.log(`init_faucet: ${explorer("tx", out.txInitFaucet)}`);
  }
  if (topUp > 0) {
    // mint authority VLT — CLI-кошелёк (не vault); faucet пополняется обычным mint_to
    out.txFundFaucet = await mintTo(connection, payer, baseMint, faucet, payer, topUp * D);
    console.log(`faucet пополнен на ${topUp} VLT: ${explorer("tx", out.txFundFaucet)}`);
  }

  // проверка: user2 получает 100 VLT (только один раз)
  const user2 = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("keys/user2.json", "utf8"))));
  const [claim] = PublicKey.findProgramAddressSync(
    [Buffer.from("claim"), vault.toBuffer(), user2.publicKey.toBuffer()],
    program.programId,
  );
  if (!(await connection.getAccountInfo(claim))) {
    out.txClaimUser2 = await program.methods
      .claimTestTokens()
      .accountsPartial({
        user: user2.publicKey,
        vault,
        baseMint,
        faucetReserve: faucet,
        userBase: getAssociatedTokenAddressSync(baseMint, user2.publicKey),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user2])
      .rpc();
    console.log(`claim user2: ${explorer("tx", out.txClaimUser2)}`);
  }
  console.log(`в faucet: ${Number((await getAccount(connection, faucet)).amount) / D} VLT`);
  saveDeployments(out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
