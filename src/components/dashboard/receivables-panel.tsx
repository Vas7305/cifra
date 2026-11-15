import { Check } from "lucide-react";
import { isOverdue, type OpenItems } from "@/lib/finance";
import type { LedgerEntry } from "@/lib/ledger";
import { formatMoney, shortDate } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";

export function ReceivablesPanel({
  items,
  cash,
  today,
  onUpdate,
}: {
  items: OpenItems;
  cash: number;
  today: string;
  onUpdate: (entry: LedgerEntry) => void;
}) {
  const pending = [...items.receivable, ...items.payable].sort((a, b) =>
    (a.due ?? a.date).localeCompare(b.due ?? b.date),
  );
  const projected = cash + items.receivableTotal - items.payableTotal;
  const stats = [
    { label: "Saldo en caja", value: formatMoney(cash), tone: cash < 0 ? "text-rust" : "text-ink" },
    { label: "Por cobrar", value: formatMoney(items.receivableTotal), tone: "text-pine" },
    { label: "Por pagar", value: formatMoney(items.payableTotal), tone: "text-rust" },
    {
      label: "Caja tras pendientes",
      value: formatMoney(projected),
      tone: projected < 0 ? "text-rust" : "text-ink",
    },
    {
      label: "Vencidos",
      value: String(items.overdue),
      tone: items.overdue > 0 ? "text-rust" : "text-ink",
    },
  ];

  function markPaid(entry: LedgerEntry) {
    const next = { ...entry };
    delete next.status;
    delete next.due;
    onUpdate(next);
  }

  return (
    <section
      className="rounded-2xl bg-surface p-4 shadow-card sm:p-5"
      aria-label="Cuentas pendientes"
    >
      <h2 className="text-sm font-medium text-ink">Caja y cuentas pendientes</h2>
      <p className="text-xs text-muted">
        Facturas y deudas sin saldar. No cuentan en los ingresos ni en los gastos hasta que las
        marques como pagadas.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl bg-ink-soft px-3 py-2">
            <dt className="text-xs text-muted">{stat.label}</dt>
            <dd className={cn("text-lg font-semibold tabular-nums", stat.tone)}>{stat.value}</dd>
          </div>
        ))}
      </dl>
      {pending.length === 0 ? (
        <p className="mt-4 text-sm text-muted">
          Nada pendiente. Al añadir un movimiento, elige “Por cobrar” o “Por pagar” en Estado.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {pending.map((entry) => {
            const late = isOverdue(entry, today);
            return (
              <li key={entry.id} className="flex items-center gap-2 py-1 sm:gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {entry.party ? `${entry.party} · ` : ""}
                    {entry.concept}
                  </p>
                  <p className={cn("text-xs", late ? "text-rust" : "text-muted")}>
                    {entry.kind === "ingreso" ? "Por cobrar" : "Por pagar"} ·{" "}
                    {late ? "Venció" : "Vence"} el {shortDate(entry.due ?? entry.date, true)}
                  </p>
                </div>
                <p
                  className={cn(
                    "text-sm font-medium tabular-nums",
                    entry.kind === "ingreso" ? "text-pine" : "text-rust",
                  )}
                >
                  {entry.kind === "ingreso" ? "+" : "−"}
                  {formatMoney(entry.amount)}
                </p>
                <button
                  type="button"
                  onClick={() => markPaid(entry)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-pine transition-colors duration-200 ease-out hover:bg-pine-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
                >
                  <Check className="size-4" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {entry.kind === "ingreso" ? "Marcar cobrado" : "Marcar pagado"}
                  </span>
                  <span className="sr-only sm:hidden">
                    Marcar {entry.concept} como {entry.kind === "ingreso" ? "cobrado" : "pagado"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
