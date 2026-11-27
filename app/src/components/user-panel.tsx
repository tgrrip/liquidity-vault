"use client";

import { useState } from "react";
import { useVaultData, useSender } from "@/lib/hooks";
import { ixDeposit, ixOpenMember, ixWithdraw } from "@/lib/vault";
import { AmountInput, Button, Card, Stat, fmt } from "./ui";
import { TxStatus } from "./tx-status";
import { VaultStats } from "./vault-stats";
import { WalletButton } from "./wallet-button";

export function UserPanel() {
  const { vault, user, error, refresh } = useVaultData();
  const { program, tx, run, publicKey } = useSender(refresh);
  const [dep, setDep] = useState("");
  const [wd, setWd] = useState("");
  const [faucetMsg, setFaucetMsg] = useState<string | null>(null);

  const depNum = Number(dep);
  const wdNum = Number(wd);
  const busy = tx.state === "pending";
  const locked = vault?.locked ?? false;
  // сколько share получит / сколько VLT вернётся — та же формула, что в программе
  const sharesFor = vault && vault.shareSupply > 0 && vault.baseInVault > 0 ? (depNum * vault.shareSupply) / vault.baseInVault : depNum;
  const vltFor = vault && vault.shareSupply > 0 ? (wdNum * vault.baseInVault) / vault.shareSupply : 0;

  async function faucet() {
    if (!publicKey) return;
    setFaucetMsg("Отправляем…");
    const res = await fetch("/api/faucet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wallet: publicKey.toBase58() }),
    });
    const data = (await res.json()) as { message: string };
    setFaucetMsg(data.message);
    refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="grid gap-4">
        <VaultStats vault={vault} />
        {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg">Ошибка чтения devnet: {error}</p>}
      </div>

      <Card title="Мой кошелёк">
        {!publicKey ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted-fg">Подключите Phantom или Solflare в режиме devnet, чтобы внести токены.</p>
            <WalletButton />
          </div>
        ) : !user ? (
          <p className="text-sm text-muted-fg">Загрузка…</p>
        ) : (
          <div className="grid gap-4">
            <dl className="grid grid-cols-2 gap-3">
              <Stat label="VLT" value={fmt(user.vlt, 2)} />
              <Stat label="Мои share" value={fmt(user.shares, 2)} />
              <Stat label="Стоят сейчас" value={`${fmt(vault?.sharePrice ? user.shares * vault.sharePrice : 0, 2)} VLT`} />
              <Stat label="SOL" value={fmt(user.sol, 3)} />
            </dl>

            {user.sol < 0.01 && (
              <p className="text-sm text-warning-fg">
                Нужно немного devnet SOL на комиссии —{" "}
                <a className="underline" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                  faucet.solana.com
                </a>
              </p>
            )}
            {user.vlt === 0 && (
              <div className="grid gap-1">
                <Button variant="secondary" onClick={faucet}>
                  Получить 100 тестовых VLT
                </Button>
                {faucetMsg && <p className="text-xs text-muted-fg">{faucetMsg}</p>}
              </div>
            )}

            {!user.hasMember ? (
              <Button disabled={busy} onClick={() => run("Открыть карточку", async () => [await ixOpenMember(program, publicKey)])}>
                Открыть карточку в vault
              </Button>
            ) : (
              <>
                <form
                  className="grid gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(`Внести ${dep} VLT`, async () => [await ixDeposit(program, publicKey, depNum)]);
                  }}
                >
                  <AmountInput id="dep" label="Внести" value={dep} onChange={setDep} max={user.vlt} suffix="VLT" />
                  {depNum > 0 && <p className="text-xs text-muted-fg">≈ {fmt(sharesFor, 4)} share</p>}
                  <Button type="submit" disabled={busy || locked || !(depNum > 0) || depNum > user.vlt}>
                    Внести
                  </Button>
                </form>
                <form
                  className="grid gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(`Вывести ${wd} share`, async () => ixWithdraw(program, publicKey, wdNum));
                  }}
                >
                  <AmountInput id="wd" label="Вывести" value={wd} onChange={setWd} max={user.shares} suffix="share" />
                  {wdNum > 0 && <p className="text-xs text-muted-fg">≈ {fmt(vltFor, 4)} VLT</p>}
                  <Button type="submit" variant="secondary" disabled={busy || locked || !(wdNum > 0) || wdNum > user.shares}>
                    Вывести
                  </Button>
                </form>
                {locked && <p className="text-xs text-muted-fg">Пока средства в работе, кнопки неактивны.</p>}
              </>
            )}
            <TxStatus tx={tx} />
          </div>
        )}
      </Card>
    </div>
  );
}
