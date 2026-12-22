"use client";

import { useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import type { TransactionInstruction, Keypair } from "@solana/web3.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Tx } from "@/components/tx-status";
import {
  type UserState,
  type Sender,
  type VaultState,
  explainError,
  fetchUserState,
  fetchVaultState,
  getProgram,
  sendIxs,
} from "./vault";

/** Состояние vault и (если подключён кошелёк) пользователя; обновляется раз в 15 секунд. */
export function useVaultData() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [vault, setVault] = useState<VaultState | null>(null);
  const [user, setUser] = useState<UserState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setVault(await fetchVaultState(connection));
      setUser(publicKey ? await fetchUserState(connection, publicKey) : null);
      setError(null);
    } catch (e) {
      setError(explainError(e));
    }
  }, [connection, publicKey]);

  useEffect(() => {
    let alive = true;
    const tick = () => alive && refresh();
    tick();
    const id = setInterval(tick, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [refresh]);

  return { vault, user, error, refresh };
}

/** Отправка инструкций с подписью кошелька и статусом для TxStatus. */
export function useSender(onDone?: () => void) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const anchorWallet = useAnchorWallet();
  const program = useMemo(() => getProgram(connection, anchorWallet), [connection, anchorWallet]);
  const [tx, setTx] = useState<Tx>({ state: "idle" });

  const run = useCallback(
    async (
      label: string,
      build: () => Promise<TransactionInstruction[] | { ixs: TransactionInstruction[]; signers?: Keypair[]; useLut?: boolean; cu?: number }>,
    ) => {
      if (!wallet.publicKey) return;
      setTx({ state: "pending", label });
      try {
        const built = await build();
        const { ixs, signers, useLut, cu } = Array.isArray(built) ? { ixs: built } : built;
        // Кошелёк только подписывает, отправляет сайт через свой RPC: отправка через RPC кошелька
        // в devnet иногда падает с «Unexpected error», а здесь при ошибке видны логи программы.
        const send: Sender = wallet.signTransaction
          ? async (t, conn) => {
              const signed = await wallet.signTransaction!(t);
              return conn.sendRawTransaction(signed.serialize(), { maxRetries: 5 });
            }
          : wallet.sendTransaction;
        const sig = await sendIxs(connection, wallet.publicKey, send, ixs, { signers, useLut, cu });
        setTx({ state: "ok", label, sig });
      } catch (e) {
        setTx({ state: "error", label, message: explainError(e), sig: (e as { sig?: string }).sig });
      } finally {
        onDone?.();
      }
    },
    [connection, wallet, onDone],
  );

  return { program, tx, run, publicKey: wallet.publicKey };
}
