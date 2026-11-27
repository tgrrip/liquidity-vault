"use client";

import dynamic from "next/dynamic";

// Кнопка кошелька зависит от window — рендерим только на клиенте.
export const WalletButton = dynamic(
  async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  { ssr: false, loading: () => <span className="h-10 w-36 rounded-lg bg-muted" aria-hidden /> },
);
