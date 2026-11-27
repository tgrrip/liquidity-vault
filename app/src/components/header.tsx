"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Vault } from "lucide-react";
import { WalletButton } from "./wallet-button";

const links = [
  { href: "/", label: "Vault" },
  { href: "/admin", label: "Администратор" },
];

export function Header() {
  const path = usePathname();
  return (
    <header className="border-b border-border bg-surface/80 backdrop-blur supports-[backdrop-filter]:bg-surface/60 sticky top-0 z-20">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Vault className="h-5 w-5 text-accent" aria-hidden />
          <span>Liquidity Vault</span>
          <span className="rounded bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-accent">devnet</span>
        </Link>
        <nav aria-label="Основная навигация" className="order-3 flex w-full gap-1 sm:order-none sm:w-auto">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path === l.href ? "page" : undefined}
              className="rounded-lg px-3 py-2 text-sm text-muted-fg hover:bg-muted hover:text-fg aria-[current=page]:bg-muted aria-[current=page]:text-fg"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <WalletButton />
      </div>
    </header>
  );
}
