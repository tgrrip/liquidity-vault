// Метаданные токенов (Metaplex Token Metadata), чтобы Phantom показывал VLT / USDV / vSHARE,
// а не «Неизвестный токен». VLT и USDV — подписывает CLI-кошелёк (их mint authority);
// share-токен — инструкция программы init_share_metadata (mint authority — PDA vault).
import {
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { explorer, readDeployments, saveDeployments, setup } from "./common";

const META = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const SITE = "https://tgrrip-liquidity-vault.vercel.app/tokens";

const metadataPda = (mint: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from("metadata"), META.toBuffer(), mint.toBuffer()], META)[0];

const str = (s: string) => {
  const b = Buffer.from(s, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length);
  return Buffer.concat([len, b]);
};

/** CreateMetadataAccountV3 (номер 33): DataV2 без creators/collection/uses, изменяемые. */
function createMetadataIx(mint: PublicKey, authority: PublicKey, name: string, symbol: string, uri: string) {
  const data = Buffer.concat([
    Buffer.from([33]),
    str(name),
    str(symbol),
    str(uri),
    Buffer.from([0, 0]), // seller_fee_basis_points
    Buffer.from([0, 0, 0]), // creators, collection, uses: None
    Buffer.from([1]), // is_mutable
    Buffer.from([0]), // collection_details: None
  ]);
  return new TransactionInstruction({
    programId: META,
    keys: [
      { pubkey: metadataPda(mint), isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

async function main() {
  const { connection, payer, program } = setup();
  const dep = readDeployments();
  const out: Record<string, string> = {};

  const tokens: [string, PublicKey, string, string, string][] = [
    ["txMetaVlt", new PublicKey(dep.baseMint), "Vault Token", "VLT", `${SITE}/vlt.json`],
    ["txMetaUsdv", new PublicKey(dep.quoteMint), "Vault USD", "USDV", `${SITE}/usdv.json`],
  ];
  for (const [key, mint, name, symbol, uri] of tokens) {
    if (await connection.getAccountInfo(metadataPda(mint))) {
      console.log(`${symbol}: метаданные уже есть`);
      continue;
    }
    out[key] = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(createMetadataIx(mint, payer.publicKey, name, symbol, uri)),
      [payer],
    );
    console.log(`${symbol}: ${explorer("tx", out[key])}`);
  }

  const shareMint = new PublicKey(dep.shareMint);
  if (await connection.getAccountInfo(metadataPda(shareMint))) {
    console.log("vSHARE: метаданные уже есть");
  } else {
    out.txMetaShare = await program.methods
      .initShareMetadata()
      .accountsPartial({
        payer: payer.publicKey,
        vault: new PublicKey(dep.vault),
        shareMint,
        metadata: metadataPda(shareMint),
        tokenMetadataProgram: META,
      })
      .rpc();
    console.log(`vSHARE: ${explorer("tx", out.txMetaShare)}`);
  }
  saveDeployments(out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
