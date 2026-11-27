import type { Metadata } from "next";
import { AdminPanel } from "@/components/admin-panel";

export const metadata: Metadata = {
  title: "Администратор",
  description: "Обмен через Raydium, открытие и закрытие позиции vault, сбор комиссий.",
};

export default function AdminPage() {
  return (
    <div className="grid gap-6">
      <section className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight">Управление средствами vault</h1>
        <p className="mt-2 text-muted-fg">
          Администратор может менять токены через пул и держать позицию, но не может забрать средства
          себе: все хранилища принадлежат PDA программы.
        </p>
      </section>
      <AdminPanel />
    </div>
  );
}
