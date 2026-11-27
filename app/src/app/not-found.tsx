import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto grid max-w-md gap-3 py-16 text-center">
      <p className="font-mono text-sm text-muted-fg">404</p>
      <h1 className="text-2xl font-semibold">Такой страницы нет</h1>
      <p className="text-muted-fg">Возможно, ссылка устарела.</p>
      <Link href="/" className="mx-auto rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-hover">
        На главную
      </Link>
    </div>
  );
}
