import type { BudgetRow } from "@/lib/finance";
import { formatMoney, formatPct } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export function BudgetTable({ rows, month }: { rows: BudgetRow[]; month: string }) {
  const label = `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
  return (
    <section className="rounded-2xl bg-surface p-4 shadow-card sm:p-5" aria-label="Presupuestos">
      <h2 className="text-sm font-medium text-ink">Presupuestos de {label}</h2>
      <p className="text-xs text-muted">
        Gasto del mes frente a lo presupuestado, incluidas las facturas por pagar
      </p>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted">
          Aún no hay presupuestos. Ponlos por categoría en “Ajustes del negocio”.
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.category}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-ink">{row.category}</span>
                <span className="tabular-nums text-muted">
                  <span className={row.over > 0 ? "text-rust" : "text-ink"}>
                    {formatMoney(row.spent)}
                  </span>{" "}
                  / {formatMoney(row.budget)}
                </span>
              </div>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-ink-soft">
                <span
                  className={cn(
                    "block h-full rounded-full",
                    row.over > 0 ? "bg-rust" : row.share >= 0.8 ? "bg-ink" : "bg-pine",
                  )}
                  style={{ width: `${Math.min(100, row.share * 100)}%` }}
                />
              </span>
              <p className={cn("mt-1 text-xs", row.over > 0 ? "text-rust" : "text-muted")}>
                {row.over > 0
                  ? `Excedido por ${formatMoney(row.over)}`
                  : `${formatPct(row.share, 0)} usado · quedan ${formatMoney(row.budget - row.spent)}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
