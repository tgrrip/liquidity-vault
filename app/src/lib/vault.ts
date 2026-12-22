// Клиент vault: чтение состояния и сборка инструкций. Логика та же, что в scripts/0*.ts,
// только подписывает кошелёк пользователя в браузере.
import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  unpackAccount,
  unpackMint,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import idl from "./idl/liquidity_vault.json";
import type { LiquidityVault } from "./idl/liquidity_vault";
import { ADDR, UNIT, VLT_IS_A, claimPda, faucetPda, memberPda } from "./addresses";

export function getProgram(connection: Connection, wallet?: AnchorWallet) {
  const w =
    wallet ??
    ({
      publicKey: PublicKey.default,
      signTransaction: async () => {
        throw new Error("кошелёк не подключён");
      },
      signAllTransactions: async () => {
        throw new Error("кошелёк не подключён");
      },
    } as unknown as AnchorWallet);
  const provider = new AnchorProvider(connection, w, { commitment: "confirmed" });
  return new Program<LiquidityVault>(idl as LiquidityVault, provider);
}

export type VaultState = {
  /** текущий администратор (читается из аккаунта Vault — меняется через set_admin) */
  admin: PublicKey;
  /** сколько VLT осталось в faucet */
  faucetLeft: number;
  baseInVault: number;
  quoteInVault: number;
  shareSupply: number;
  sharePrice: number | null;
  totalDeposited: number;
  memberCount: number;
  locked: boolean;
  position: null | {
    isOpen: boolean;
    nftMint: PublicKey;
    tickLower: number;
    tickUpper: number;
    liquidity: string;
    feesBase: number;
    feesQuote: number;
    openedCount: number;
  };
  poolPriceUsdvPerVlt: number;
};

export type UserState = {
  sol: number;
  vlt: number;
  shares: number;
  hasMember: boolean;
  deposited: number;
  /** уже получал тестовые VLT из faucet */
  claimed: boolean;
};

const num = (x: bigint | number) => Number(x) / UNIT;

/** sqrt_price_x64 из PoolState (смещение 253) → цена USDV за VLT. */
function poolPrice(data: Buffer): number {
  const sqrt = data.readBigUInt64LE(253) + (data.readBigUInt64LE(261) << BigInt(64));
  const s = Number(sqrt) / 2 ** 64;
  const priceBperA = s * s; // decimals одинаковые (6)
  return VLT_IS_A ? priceBperA : 1 / priceBperA;
}

export async function fetchVaultState(connection: Connection): Promise<VaultState> {
  const program = getProgram(connection);
  const keys = [ADDR.baseReserve, ADDR.quoteReserve, ADDR.shareMint, ADDR.pool.id, faucetPda()];
  const [baseAcc, quoteAcc, shareAcc, poolAcc, faucetAcc] = await connection.getMultipleAccountsInfo(keys);
  const base = unpackAccount(ADDR.baseReserve, baseAcc!).amount;
  const quote = quoteAcc ? unpackAccount(ADDR.quoteReserve, quoteAcc).amount : BigInt(0);
  const supply = unpackMint(ADDR.shareMint, shareAcc!).supply;
  const vault = await program.account.vault.fetch(ADDR.vault);
  const strategy = await program.account.strategy.fetchNullable(ADDR.strategy);
  const pos = await program.account.vaultPosition.fetchNullable(ADDR.position);
  return {
    admin: vault.admin,
    faucetLeft: faucetAcc ? num(unpackAccount(faucetPda(), faucetAcc).amount) : 0,
    baseInVault: num(base),
    quoteInVault: num(quote),
    shareSupply: num(supply),
    // пока средства в работе, хранилище не отражает стоимость vault — цену share не показываем
    sharePrice: supply > BigInt(0) && !strategy?.locked ? Number(base) / Number(supply) : null,
    totalDeposited: num(BigInt(vault.totalDeposited.toString())),
    memberCount: vault.memberCount.toNumber(),
    locked: strategy?.locked ?? false,
    position: pos
      ? {
          isOpen: pos.isOpen,
          nftMint: pos.nftMint,
          tickLower: pos.tickLower,
          tickUpper: pos.tickUpper,
          liquidity: pos.liquidity.toString(),
          feesBase: num(BigInt(pos.feesBaseTotal.toString())),
          feesQuote: num(BigInt(pos.feesQuoteTotal.toString())),
          openedCount: pos.openedCount,
        }
      : null,
    poolPriceUsdvPerVlt: poolPrice(poolAcc!.data as Buffer),
  };
}

export async function fetchUserState(connection: Connection, owner: PublicKey): Promise<UserState> {
  const userBase = getAssociatedTokenAddressSync(ADDR.baseMint, owner);
  const userShares = getAssociatedTokenAddressSync(ADDR.shareMint, owner);
  const member = memberPda(owner);
  const [baseAcc, shareAcc, memberAcc, claimAcc] = await connection.getMultipleAccountsInfo([
    userBase,
    userShares,
    member,
    claimPda(owner),
  ]);
  let deposited = 0;
  if (memberAcc) {
    const m = await getProgram(connection).account.member.fetch(member);
    deposited = num(BigInt(m.deposited.toString()));
  }
  return {
    sol: (await connection.getBalance(owner)) / 1e9,
    vlt: baseAcc ? num(unpackAccount(userBase, baseAcc).amount) : 0,
    shares: shareAcc ? num(unpackAccount(userShares, shareAcc).amount) : 0,
    hasMember: !!memberAcc,
    deposited,
    claimed: !!claimAcc,
  };
}

const toUnits = (x: number) => new BN(Math.round(x * UNIT).toString());

// ---------------------------------------------------------------- пользователь

/** 100 тестовых VLT из faucet программы — один раз на кошелёк. */
export async function ixClaimTestTokens(program: Program<LiquidityVault>, user: PublicKey) {
  return program.methods
    .claimTestTokens()
    .accountsPartial({
      user,
      vault: ADDR.vault,
      baseMint: ADDR.baseMint,
      faucetReserve: faucetPda(),
      userBase: getAssociatedTokenAddressSync(ADDR.baseMint, user),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixOpenMember(program: Program<LiquidityVault>, user: PublicKey) {
  return program.methods.openMember().accountsPartial({ user, vault: ADDR.vault }).instruction();
}

export async function ixDeposit(program: Program<LiquidityVault>, user: PublicKey, amount: number) {
  return program.methods
    .deposit(toUnits(amount))
    .accountsPartial({
      user,
      vault: ADDR.vault,
      member: memberPda(user),
      baseMint: ADDR.baseMint,
      shareMint: ADDR.shareMint,
      baseReserve: ADDR.baseReserve,
      userBase: getAssociatedTokenAddressSync(ADDR.baseMint, user),
      userShares: getAssociatedTokenAddressSync(ADDR.shareMint, user),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixWithdraw(program: Program<LiquidityVault>, user: PublicKey, shares: number) {
  const userBase = getAssociatedTokenAddressSync(ADDR.baseMint, user);
  return [
    // если у пользователя ещё нет счёта VLT — создаём
    createAssociatedTokenAccountIdempotentInstruction(user, userBase, user, ADDR.baseMint),
    await program.methods
      .withdraw(toUnits(shares))
      .accountsPartial({
        user,
        vault: ADDR.vault,
        member: memberPda(user),
        baseMint: ADDR.baseMint,
        shareMint: ADDR.shareMint,
        baseReserve: ADDR.baseReserve,
        userBase,
        userShares: getAssociatedTokenAddressSync(ADDR.shareMint, user),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction(),
  ];
}

// ---------------------------------------------------------------- отправка

export type Sender = (tx: VersionedTransaction, connection: Connection) => Promise<string>;

/** Собрать v0-транзакцию (с LUT, если нужно), подписать доп. ключами, отправить кошельком и дождаться. */
export async function sendIxs(
  connection: Connection,
  payer: PublicKey,
  send: Sender,
  ixs: TransactionInstruction[],
  opts: { signers?: Keypair[]; useLut?: boolean; cu?: number } = {},
) {
  const luts = opts.useLut ? [(await connection.getAddressLookupTable(ADDR.lut)).value!] : [];
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: opts.cu ?? 400_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
      ...ixs,
    ],
  }).compileToV0Message(luts);
  const tx = new VersionedTransaction(msg);
  if (opts.signers?.length) tx.sign(opts.signers);
  const sig = await send(tx, connection);
  const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) {
    const e = new Error(`транзакция упала: ${JSON.stringify(res.value.err)}`) as Error & { sig?: string };
    e.sig = sig;
    throw e;
  }
  return sig;
}

/** Человекочитаемая ошибка программы: Anchor-код → сообщение из IDL. */
export function explainError(e: unknown): string {
  const msg = String((e as Error)?.message ?? e);
  const m = msg.match(/"Custom":(\d+)/) ?? msg.match(/custom program error: 0x([0-9a-f]+)/i);
  if (m) {
    const code = m[0].includes("0x") ? parseInt(m[1], 16) : Number(m[1]);
    const err = (idl as { errors?: { code: number; msg: string }[] }).errors?.find((x) => x.code === code);
    if (err) return err.msg;
    if (code === 6018) return "Raydium: пул отдал меньше минимума (slippage)";
  }
  if (/User rejected|rejected the request/i.test(msg)) return "Транзакция отклонена в кошельке";
  if (/Blockhash not found|block height exceeded/i.test(msg))
    return "Транзакция устарела, пока ждала подтверждения — нажмите ещё раз";
  if (/Unexpected error/i.test(msg)) return "Кошелёк не смог обработать транзакцию — попробуйте ещё раз";
  if (/insufficient lamports|insufficient funds/i.test(msg)) return "Не хватает devnet SOL на комиссию";
  return msg.length > 200 ? msg.slice(0, 200) + "…" : msg;
}

export { ADDR, ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID };
