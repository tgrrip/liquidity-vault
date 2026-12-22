// Передать права администратора vault другому кошельку (например, Phantom для демо страницы /admin).
//   npx ts-node scripts/09-set-admin.ts <адрес нового админа>
// Подписывает текущий админ (по умолчанию ~/.config/solana/id.json или WALLET=...).
import { PublicKey } from "@solana/web3.js";
import { explorer, readDeployments, saveDeployments, setup } from "./common";

async function main() {
  const to = process.argv[2];
  if (!to) throw new Error("укажите адрес нового администратора");
  const newAdmin = new PublicKey(to);
  const { payer, program } = setup();
  const vault = new PublicKey(readDeployments().vault);

  const before = (await program.account.vault.fetch(vault)).admin;
  if (!before.equals(payer.publicKey)) throw new Error(`текущий админ ${before.toBase58()}, а подписывает ${payer.publicKey.toBase58()}`);

  const sig = await program.methods.setAdmin(newAdmin).accountsPartial({ admin: payer.publicKey, vault }).rpc();
  const after = (await program.account.vault.fetch(vault)).admin;
  saveDeployments({ admin: after.toBase58(), txSetAdmin: sig });
  console.log(`админ: ${before.toBase58()} → ${after.toBase58()}`);
  console.log(explorer("tx", sig));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
