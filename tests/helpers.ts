import { PublicKey } from "@solana/web3.js";

export const VAULT_SEED = Buffer.from("vault");
export const SHARE_MINT_SEED = Buffer.from("share_mint");
export const RESERVE_SEED = Buffer.from("reserve");
export const MEMBER_SEED = Buffer.from("member");

/** Все адреса vault выводятся из адреса базового токена — хранить их не нужно. */
export function vaultPdas(programId: PublicKey, baseMint: PublicKey) {
  const [vault] = PublicKey.findProgramAddressSync([VAULT_SEED, baseMint.toBuffer()], programId);
  const [shareMint] = PublicKey.findProgramAddressSync([SHARE_MINT_SEED, vault.toBuffer()], programId);
  const [baseReserve] = PublicKey.findProgramAddressSync(
    [RESERVE_SEED, vault.toBuffer(), baseMint.toBuffer()],
    programId,
  );
  return { vault, shareMint, baseReserve };
}

/** Карточка пользователя: адрес считается из адреса vault и кошелька. */
export function memberPda(programId: PublicKey, vault: PublicKey, owner: PublicKey) {
  return PublicKey.findProgramAddressSync([MEMBER_SEED, vault.toBuffer(), owner.toBuffer()], programId)[0];
}
