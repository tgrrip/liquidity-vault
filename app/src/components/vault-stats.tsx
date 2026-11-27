"use client";

import { ExternalLink, Lock, LockOpen } from "lucide-react";
import type { VaultState } from "@/lib/vault";
import { ADDR, explorerAddr } from "@/lib/addresses";
import { Card, Stat, fmt } from "./ui";

export function VaultStats({ vault }: { vault: VaultState | null }) {
  return (
    <Card title="Состояние vault">
      {!vault ? (
        <p className="text-sm text-muted-fg">Загрузка из devnet…</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="В хранилище" value={`${fmt(vault.baseInVault, 2)} VLT`} hint={vault.quoteInVault > 0 ? `+ ${fmt(vault.quoteInVault, 2)} USDV` : undefined} />
            <Stat label="Share выпущено" value={fmt(vault.shareSupply, 2)} />
            <Stat
              label="Цена share"
              value={vault.sharePrice === null ? "—" : `${fmt(vault.sharePrice, 4)}`}
              hint={vault.locked ? "посчитается после закрытия позиции" : "VLT за 1 share"}
            />
            <Stat label="Цена в пуле" value={fmt(vault.poolPriceUsdvPerVlt, 4)} hint="USDV за 1 VLT" />
          </dl>
          <div
            className={`mt-4 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${
              vault.locked ? "bg-warning-soft text-warning-fg" : "bg-success-soft text-success-fg"
            }`}
          >
            {vault.locked ? <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <LockOpen className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
            <p>
              {vault.locked
                ? "Средства в работе (открыта позиция или лежит второй токен). Депозит и вывод временно закрыты — администратор закроет позицию и вернёт всё в VLT."
                : "Все средства в VLT — депозит и вывод открыты."}
            </p>
          </div>
          <p className="mt-3 text-xs text-muted-fg">
            Карточек: {vault.memberCount}.{" "}
            <a href={explorerAddr(ADDR.vault)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
              Vault в Explorer <ExternalLink className="h-3 w-3" aria-hidden />
            </a>{" "}
            ·{" "}
            <a href={explorerAddr(ADDR.program)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
              Программа <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </p>
        </>
      )}
    </Card>
  );
}
