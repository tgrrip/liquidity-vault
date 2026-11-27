// Неделя 8: создать базовый токен, vault и карточку пользователя в devnet.
import { TOKEN_PROGRAM_ID, createMint } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { explorer, readDeployments, saveDeployments, setup } from "./common";
import { memberPda, vaultPdas } from "../tests/helpers";

async function main() {
  const { connection, payer, program } = setup();
  const dep = readDeployments();

  // базовый токен vault (тестовый, 6 знаков)
  const baseMint = dep.baseMint
    ? new PublicKey(dep.baseMint)
    : await createMint(connection, payer, payer.publicKey, null, 6);
  const pdas = vaultPdas(program.programId, baseMint);

  let createSig = dep.txCreateVault;
  if (!(await connection.getAccountInfo(pdas.vault))) {
    createSig = await program.methods
      .createVault()
      .accountsPartial({
        admin: payer.publicKey,
        baseMint,
        vault: pdas.vault,
        shareMint: pdas.shareMint,
        baseReserve: pdas.baseReserve,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();
  }

  const member = memberPda(program.programId, pdas.vault, payer.publicKey);
  let memberSig = dep.txOpenMember;
  if (!(await connection.getAccountInfo(member))) {
    memberSig = await program.methods
      .openMember()
      .accountsPartial({ user: payer.publicKey, vault: pdas.vault })
      .rpc();
  }

  const out = saveDeployments({
    programId: program.programId.toBase58(),
    admin: payer.publicKey.toBase58(),
    baseMint: baseMint.toBase58(),
    vault: pdas.vault.toBase58(),
    shareMint: pdas.shareMint.toBase58(),
    baseReserve: pdas.baseReserve.toBase58(),
    adminMember: member.toBase58(),
    txCreateVault: createSig,
    txOpenMember: memberSig,
  });

  for (const k of ["programId", "baseMint", "vault", "shareMint", "baseReserve", "adminMember"]) {
    console.log(`${k}: ${explorer("address", out[k])}`);
  }
  console.log(`create_vault: ${explorer("tx", createSig)}`);
  console.log(`open_member:  ${explorer("tx", memberSig)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
