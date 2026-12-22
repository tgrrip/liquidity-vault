import { PublicKey } from "@solana/web3.js";

/** Публичные адреса devnet (источник — deployments/devnet.json в корне репозитория). */
export const ADDR = {
  program: new PublicKey("GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1"),
  baseMint: new PublicKey("Ez3kVtFG4ToLLxPQJm7QAN9D56wk4q7jayJUVCgnxtDc"),
  quoteMint: new PublicKey("8bg9NPpUArA1Ht1mBiDJBDcrbMFPDjGgu7kSaCthvfbR"),
  vault: new PublicKey("5kZMpxudvNjrSeGjjC8CzFaYFujCNeVCNSiiZpwpVfEA"),
  shareMint: new PublicKey("Hmn9EURwypQbfq2omndCtm1FmtmX3zpxJcUiPa3Ged99"),
  baseReserve: new PublicKey("7vWXmrsw89u5J53z4uUtfCErp6jY5iDmJswGaYugJ9wM"),
  quoteReserve: new PublicKey("6pX4nBugKwCy6EojyS7Akfb7rfnMDLhrZX6N5Ja3FLiw"),
  strategy: new PublicKey("3HDDejWrpeeKUyg9z8x5AzmYwCSw9mzTWZYgrVxrDKCm"),
  position: new PublicKey("A5iAL8H6MHJSYHfX1ndCst4utFozwoB9iL7Fkkq8ctA2"),
  authority: new PublicKey("8ncrDN1qEWxUA4G1cNzRUEDevZu2oAPBkf6Qw6mKW31y"),
  lut: new PublicKey("Ca6DSs75XJ4XmfdLxfbCAzqNLuv2yuiuxeACFLnZLjta"),
  pool: {
    id: new PublicKey("9b6FYTttgVJaVFmtwBztX9BdCJ8oreBjEF7hGyiWYkzi"),
    program: new PublicKey("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"),
    ammConfig: new PublicKey("CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu"),
    mintA: new PublicKey("8bg9NPpUArA1Ht1mBiDJBDcrbMFPDjGgu7kSaCthvfbR"),
    vaultA: new PublicKey("5Jy1jpEHFYyrMLm6vBa4NbDNbLkH4TTNkArJoeqDsz4n"),
    vaultB: new PublicKey("ECEe5oJ6iMjPErEWQrpyL9r3bpnc2TJ86HJKwx3gdVZe"),
    observation: new PublicKey("C82uJAnnBkJfs1eM73YqQsq6kUn8BtCJmsnqkdSAuofu"),
    exBitmap: new PublicKey("H4KTYz6wB8M6ty5JkwWYLf2XRyamYqpdfBbV7h7M9P9N"),
  },
  memo: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
};

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
export const DECIMALS = 6;
export const UNIT = 10 ** DECIMALS;
/** В пуле mintA = USDV, mintB = VLT. */
export const VLT_IS_A = ADDR.pool.mintA.equals(ADDR.baseMint);

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: PublicKey | string) =>
  `https://explorer.solana.com/address/${a.toString()}?cluster=devnet`;

export const memberPda = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("member"), ADDR.vault.toBuffer(), owner.toBuffer()],
    ADDR.program,
  )[0];

/** Хранилище faucet тестового VLT и отметка «кошелёк уже получал». */
export const faucetPda = () =>
  PublicKey.findProgramAddressSync([Buffer.from("faucet"), ADDR.vault.toBuffer()], ADDR.program)[0];
export const claimPda = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("claim"), ADDR.vault.toBuffer(), owner.toBuffer()],
    ADDR.program,
  )[0];

export const workPda = (mint: PublicKey) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("work"), ADDR.vault.toBuffer(), mint.toBuffer()],
    ADDR.program,
  )[0];
