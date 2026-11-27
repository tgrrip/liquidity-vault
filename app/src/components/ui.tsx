import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5 ${className}`}>
      {title && <h2 className="mb-3 text-base font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-fg">{label}</dt>
      <dd className="truncate font-mono text-lg font-semibold tabular-nums">{value}</dd>
      {hint && <p className="text-xs text-muted-fg">{hint}</p>}
    </div>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" }) {
  const base =
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";
  const v =
    variant === "primary"
      ? "bg-accent text-accent-fg hover:bg-accent-hover"
      : "border border-border bg-surface hover:bg-muted";
  return <button className={`${base} ${v} ${className}`} {...props} />;
}

export function AmountInput({
  id,
  label,
  value,
  onChange,
  max,
  suffix,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  suffix: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-muted-fg">
        {label}
      </label>
      <div className="flex items-center gap-2 rounded-lg border border-border bg-bg px-3 focus-within:ring-2 focus-within:ring-accent">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(",", "."))}
          className="min-w-0 flex-1 bg-transparent py-2 font-mono outline-none"
        />
        <span className="text-sm text-muted-fg">{suffix}</span>
        {max !== undefined && (
          <button
            type="button"
            onClick={() => onChange(String(max))}
            className="rounded px-1.5 py-0.5 text-xs text-accent hover:bg-accent-soft"
          >
            макс
          </button>
        )}
      </div>
    </div>
  );
}

export const fmt = (x: number, d = 4) =>
  x.toLocaleString("ru-RU", { maximumFractionDigits: d, minimumFractionDigits: 0 });
