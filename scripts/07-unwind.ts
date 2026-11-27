// Неделя 14: вернуть vault в исходное состояние перед демонстрацией интерфейса —
// закрыть позицию и обменять весь USDV обратно в VLT. Использует тот же код, что и страница
// администратора (app/src/lib/admin.ts), так что заодно проверяет его в devnet.
import { getAccount } from "@solana/spl-token";
import { Connection } from "@solana/web3.js";
import { ADDR, UNIT } from "../app/src/lib/addresses";
import { ixClosePosition, ixSwap, quoteSwap } from "../app/src/lib/admin";
import { sendIxs } from "../app/src/lib/vault";
import { RPC, explorer, saveDeployments, setup } from "./common";

async function main() {
  const { payer, program } = setup();
  const connection = new Connection(RPC, "confirmed");
  const send = async (tx: any) => {
    tx.sign([payer]);
    return connection.sendRawTransaction(tx.serialize());
  };
  const out: Record<string, string> = {};

  const pos = await program.account.vaultPosition.fetch(ADDR.position);
  if (pos.isOpen) {
    const ix = await ixClosePosition(connection, program as any, payer.publicKey);
    out.txUnwindClose = await sendIxs(connection, payer.publicKey, send, [ix], { useLut: true, cu: 800_000 });
    console.log(`позиция закрыта: ${explorer("tx", out.txUnwindClose)}`);
  }

  const quote = Number((await getAccount(connection, ADDR.quoteReserve)).amount) / UNIT;
  if (quote > 0) {
    const q = await quoteSwap(connection, payer.publicKey, false, quote);
    const ix = await ixSwap(program as any, payer.publicKey, false, quote, q.expected.muln(99).divn(100), q.remaining);
    out.txUnwindSwap = await sendIxs(connection, payer.publicKey, send, [ix], { useLut: true });
    console.log(`обмен ${quote} USDV → VLT: ${explorer("tx", out.txUnwindSwap)}`);
  }

  const st = await program.account.strategy.fetch(ADDR.strategy);
  const base = Number((await getAccount(connection, ADDR.baseReserve)).amount) / UNIT;
  console.log(`в vault ${base} VLT, locked = ${st.locked}`);
  saveDeployments(out);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
