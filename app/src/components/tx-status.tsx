"use client";

import { CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import { explorerTx } from "@/lib/addresses";

export type Tx =
  | { state: "idle" }
  | { state: "pending"; label: string }
  | { state: "ok"; label: string; sig: string }
  | { state: "error"; label: string; message: string; sig?: string };

export function TxStatus({ tx }: { tx: Tx }) {
  if (tx.state === "idle") return null;
  const icon =
    tx.state === "pending" ? (
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
    ) : tx.state === "ok" ? (
      <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />
    ) : (
      <XCircle className="h-4 w-4 text-danger" aria-hidden />
    );
  const sig = tx.state === "ok" || tx.state === "error" ? tx.sig : undefined;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-sm"
    >
      {icon}
      <span className="font-medium">{tx.label}</span>
      <span className="text-muted-fg">
        {tx.state === "pending" && "подтвердите в кошельке и дождитесь сети…"}
        {tx.state === "ok" && "готово"}
        {tx.state === "error" && tx.message}
      </span>
      {sig && (
        <a
          href={explorerTx(sig)}
          target="_blank"
          rel="noreferrer"
          className="ml-auto inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
        >
          Explorer <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
    </div>
  );
}
