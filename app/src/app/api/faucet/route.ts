// Faucet: 100 тестовых VLT на кошелёк. Работает, только если на сервере задан FAUCET_SECRET_KEY
// (JSON-массив секретного ключа mint authority VLT). Ключ в репозиторий не попадает.
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { z } from "zod";
import { ADDR, RPC_URL, UNIT } from "@/lib/addresses";

const Body = z.object({
  wallet: z.string().refine((s) => {
    try {
      return PublicKey.isOnCurve(new PublicKey(s).toBytes());
    } catch {
      return false;
    }
  }, "некорректный адрес кошелька"),
});

const AMOUNT = 100;

export async function POST(req: Request) {
  const secret = process.env.FAUCET_SECRET_KEY;
  if (!secret) {
    return Response.json({ message: "Faucet не настроен на этом сервере — попросите VLT у администратора." }, { status: 503 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "ошибка запроса" }, { status: 400 });

  const owner = new PublicKey(parsed.data.wallet);
  const connection = new Connection(RPC_URL, "confirmed");
  const authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
  const ata = getAssociatedTokenAddressSync(ADDR.baseMint, owner);

  // не больше 100 VLT «на руках» — иначе отказ
  try {
    const acc = await getAccount(connection, ata);
    if (Number(acc.amount) >= AMOUNT * UNIT) {
      return Response.json({ message: "У вас уже есть тестовые VLT." }, { status: 429 });
    }
  } catch {
    // счёта ещё нет — создадим
  }

  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(authority.publicKey, ata, owner, ADDR.baseMint),
    createMintToInstruction(ADDR.baseMint, ata, authority.publicKey, AMOUNT * UNIT),
  );
  try {
    const sig = await sendAndConfirmTransaction(connection, tx, [authority]);
    return Response.json({ message: `Начислено ${AMOUNT} VLT`, sig });
  } catch (e) {
    return Response.json({ message: `Не получилось: ${String((e as Error).message).slice(0, 120)}` }, { status: 500 });
  }
}
