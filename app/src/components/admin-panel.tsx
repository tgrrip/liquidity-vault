"use client";

import { useConnection } from "@solana/wallet-adapter-react";
import { useState } from "react";
import { UNIT, explorerAddr } from "@/lib/addresses";
import { PublicKey } from "@solana/web3.js";
import { buildOpenPosition, ixClosePosition, ixCollectFees, ixSetAdmin, ixSwap, quoteSwap } from "@/lib/admin";
import { useSender, useVaultData } from "@/lib/hooks";
import { AmountInput, Button, Card, Stat, fmt } from "./ui";
import { TxStatus } from "./tx-status";
import { VaultStats } from "./vault-stats";
import { WalletButton } from "./wallet-button";

export function AdminPanel() {
  const { connection } = useConnection();
  const { vault, refresh } = useVaultData();
  const { program, tx, run, publicKey } = useSender(refresh);
  const [dir, setDir] = useState<"b2q" | "q2b">("b2q");
  const [amount, setAmount] = useState("");
  const [range, setRange] = useState("5");
  const [quote, setQuote] = useState<string | null>(null);
  const [newAdmin, setNewAdmin] = useState("");

  // администратор читается из аккаунта Vault: после set_admin кнопки работают у нового кошелька
  const isAdmin = !!publicKey && !!vault && publicKey.equals(vault.admin);
  const busy = tx.state === "pending";
  const pos = vault?.position;
  const amountNum = Number(amount);

  if (!publicKey)
    return (
      <Card title="Страница администратора">
        <p className="mb-3 text-sm text-muted-fg">Подключите кошелёк администратора vault.</p>
        <WalletButton />
      </Card>
    );

  return (
    <div className="grid gap-4">
      <VaultStats vault={vault} />
      {vault && !isAdmin && (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-fg">
          Этот кошелёк не администратор vault — программа отклонит действия (NotAdmin). Администратор:{" "}
          <span className="font-mono">{vault.admin.toBase58().slice(0, 8)}…</span>
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Обмен через Raydium">
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(`Обмен ${amount} ${dir === "b2q" ? "VLT → USDV" : "USDV → VLT"}`, async () => {
                const q = await quoteSwap(connection, publicKey, dir === "b2q", amountNum);
                const min = q.expected.muln(99).divn(100); // минимум = ожидаемое − 1%
                setQuote(`ожидалось ${fmt(q.expected.toNumber() / UNIT)}, минимум ${fmt(min.toNumber() / UNIT)}`);
                return [await ixSwap(program, publicKey, dir === "b2q", amountNum, min, q.remaining)];
              });
            }}
          >
            <fieldset className="flex gap-2">
              <legend className="mb-1 text-sm text-muted-fg">Направление</legend>
              {(["b2q", "q2b"] as const).map((d) => (
                <label key={d} className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                  <input type="radio" name="dir" value={d} checked={dir === d} onChange={() => setDir(d)} className="accent-[var(--accent)]" />
                  {d === "b2q" ? "VLT → USDV" : "USDV → VLT"}
                </label>
              ))}
            </fieldset>
            <AmountInput
              id="swap"
              label="Сколько отдать"
              value={amount}
              onChange={setAmount}
              max={vault ? (dir === "b2q" ? vault.baseInVault : vault.quoteInVault) : undefined}
              suffix={dir === "b2q" ? "VLT" : "USDV"}
            />
            <p className="text-xs text-muted-fg">Минимум на выходе — ожидаемое по пулу −1% (защита от slippage).</p>
            {quote && <p className="text-xs text-muted-fg">Последний обмен: {quote}</p>}
            <Button type="submit" disabled={busy || !(amountNum > 0)}>
              Обменять
            </Button>
          </form>
        </Card>

        <Card title="Позиция в CLMM-пуле">
          {pos?.isOpen ? (
            <dl className="mb-3 grid grid-cols-2 gap-3">
              <Stat label="Тики" value={`${pos.tickLower} … ${pos.tickUpper}`} />
              <Stat label="Открыто позиций" value={pos.openedCount} />
              <Stat label="Комиссии всего" value={`${fmt(pos.feesBase)} VLT`} hint={`+ ${fmt(pos.feesQuote)} USDV`} />
              <div>
                <dt className="text-xs text-muted-fg">NFT позиции</dt>
                <dd>
                  <a className="font-mono text-sm text-accent hover:underline" href={explorerAddr(pos.nftMint)} target="_blank" rel="noreferrer">
                    {pos.nftMint.toBase58().slice(0, 8)}…
                  </a>
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mb-3 text-sm text-muted-fg">
              Позиция не открыта.{pos ? ` Открыто за всё время: ${pos.openedCount}.` : ""}
            </p>
          )}
          <div className="grid gap-2">
            {!pos?.isOpen && (
              <form
                className="grid gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(`Открыть позицию ±${range}%`, async () => {
                    const { ix, nft } = await buildOpenPosition(connection, program, publicKey, Number(range));
                    return { ixs: [ix], signers: [nft], useLut: true, cu: 1_000_000 };
                  });
                }}
              >
                <AmountInput id="range" label="Диапазон вокруг текущей цены, ±%" value={range} onChange={setRange} suffix="%" />
                <Button type="submit" disabled={busy || !(Number(range) > 0)}>
                  Открыть позицию
                </Button>
              </form>
            )}
            {pos?.isOpen && (
              <>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run("Собрать комиссии", async () => ({ ixs: [await ixCollectFees(program, publicKey)], useLut: true, cu: 600_000 }))
                  }
                >
                  Собрать комиссии
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    run("Закрыть позицию", async () => ({
                      ixs: [await ixClosePosition(connection, program, publicKey)],
                      useLut: true,
                      cu: 800_000,
                    }))
                  }
                >
                  Закрыть позицию
                </Button>
              </>
            )}
          </div>
        </Card>
      </div>
      <Card title="Права администратора">
        <p className="mb-3 text-sm text-muted-fg">
          Сейчас админ: <span className="break-all font-mono">{vault?.admin.toBase58() ?? "…"}</span>
        </p>
        <form
          className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            run("Передать права администратора", async () => {
              let to: PublicKey;
              try {
                to = new PublicKey(newAdmin.trim());
              } catch {
                throw new Error("Некорректный адрес кошелька");
              }
              return [await ixSetAdmin(program, publicKey, to)];
            });
          }}
        >
          <div>
            <label htmlFor="new-admin" className="mb-1 block text-sm text-muted-fg">
              Новый администратор
            </label>
            <input
              id="new-admin"
              value={newAdmin}
              onChange={(e) => setNewAdmin(e.target.value)}
              placeholder="адрес кошелька"
              autoComplete="off"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <Button type="submit" variant="secondary" disabled={busy || !isAdmin || newAdmin.trim().length < 32}>
            Передать права
          </Button>
        </form>
        <p className="mt-2 text-xs text-muted-fg">После передачи этот кошелёк теряет права — проверьте адрес.</p>
      </Card>
      <TxStatus tx={tx} />
    </div>
  );
}
