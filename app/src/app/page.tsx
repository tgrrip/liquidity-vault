import { UserPanel } from "@/components/user-panel";

export default function Home() {
  return (
    <div className="grid gap-6">
      <section className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Вносите VLT — получаете долю в общем котле</h1>
        <p className="mt-2 text-muted-fg">
          Share-токены показывают вашу долю. Администратор размещает средства в пуле Raydium, комиссии
          увеличивают котёл — и каждый share начинает стоить больше VLT. Забрать токены может только
          владелец share, вернув их vault.
        </p>
      </section>
      <UserPanel />
    </div>
  );
}
