import { breakEven, type PnlRow } from "@/lib/finance";
import { formatMoney, formatPct } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";
import { Hint } from "./hint";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function monthLabel(month: string) {
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

const COLUMNS: { key: keyof PnlRow; label: string; cost?: boolean; result?: boolean }[] = [
  { key: "income", label: "Ingresos" },
  { key: "variable", label: "Costos variables", cost: true },
  { key: "gross", label: "Margen bruto", result: true },
  { key: "fixed", label: "Gastos fijos", cost: true },
  { key: "operating", label: "Beneficio operativo", result: true },
  { key: "taxReserve", label: "Impuestos", cost: true },
  { key: "net", label: "Beneficio neto", result: true },
];

function Cell({
  row,
  column,
  strong,
}: {
  row: PnlRow;
  column: (typeof COLUMNS)[number];
  strong?: boolean;
}) {
  const value = row[column.key] as number;
  return (
    <td
      className={cn(
        "py-3 pl-4 text-right text-sm tabular-nums whitespace-nowrap",
        strong || column.result ? "font-semibold" : "",
        column.result && value < 0 ? "text-rust" : column.cost ? "text-muted" : "text-ink",
      )}
    >
      {column.cost && value > 0 ? "−" : ""}
      {formatMoney(value)}
      {column.key === "gross" && row.grossMargin != null ? (
        <span className="block text-xs font-normal text-muted">
          {formatPct(row.grossMargin, 0)}
        </span>
      ) : null}
    </td>
  );
}

export function PnlTable({
  pnl,
  taxRate,
}: {
  pnl: { rows: PnlRow[]; total: PnlRow };
  taxRate: number;
}) {
  const { rows, total } = pnl;
  const even = breakEven(pnl);
  const toSetAside = total.taxReserve - total.taxesPaid;
  const monthlyIncome = rows.length > 0 ? total.income / rows.length : 0;

  return (
    <section
      className="rounded-2xl bg-surface p-4 shadow-card sm:p-5"
      aria-label="Estado de resultados"
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-ink">Estado de resultados</h2>
          <p className="text-xs text-muted">Mes a mes, solo con lo ya cobrado y pagado</p>
        </div>
        <Hint label="Cómo se calcula el estado de resultados" align="end">
          Margen bruto = ingresos − costos variables. Beneficio operativo = margen bruto − gastos
          fijos. Impuestos = {taxRate}% de los ingresos (cámbialo en Ajustes). Marca cada gasto como
          fijo o variable al añadirlo.
        </Hint>
      </header>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-ink-soft px-3 py-2">
          <p className="text-xs text-muted">Punto de equilibrio</p>
          {even == null ? (
            <p className="text-sm text-ink">
              {total.income > 0
                ? "Tus costos variables superan tus ventas: cada venta pierde dinero."
                : "Registra ingresos para calcularlo."}
            </p>
          ) : (
            <>
              <p className="text-lg font-semibold tabular-nums text-ink">{formatMoney(even)}/mes</p>
              <p className={cn("text-xs", monthlyIncome >= even ? "text-pine" : "text-rust")}>
                Vendes {formatMoney(monthlyIncome)}/mes de media:{" "}
                {monthlyIncome >= even
                  ? "cubres tus costos fijos"
                  : "aún no cubres tus costos fijos"}
              </p>
            </>
          )}
        </div>
        <div className="rounded-xl bg-ink-soft px-3 py-2">
          <p className="text-xs text-muted">Impuestos del rango ({taxRate}%)</p>
          <p className="text-lg font-semibold tabular-nums text-ink">
            {formatMoney(total.taxReserve)}
          </p>
          <p className={cn("text-xs", toSetAside > 0 ? "text-rust" : "text-muted")}>
            Ya pagados {formatMoney(total.taxesPaid)} ·{" "}
            {toSetAside > 0 ? `aparta ${formatMoney(toSetAside)} más` : "nada más por apartar"}
          </p>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-3xl border-collapse text-left">
          <caption className="sr-only">Estado de resultados mensual</caption>
          <thead>
            <tr className="border-b border-line text-xs font-medium text-muted">
              <th scope="col" className="py-3 pr-3 font-medium">
                Mes
              </th>
              {COLUMNS.map((column) => (
                <th key={column.key} scope="col" className="py-3 pl-4 text-right font-medium">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.month} className="border-b border-line">
                <th
                  scope="row"
                  className="py-3 pr-3 text-sm font-medium text-ink whitespace-nowrap"
                >
                  {monthLabel(row.month)}
                </th>
                {COLUMNS.map((column) => (
                  <Cell key={column.key} row={row} column={column} />
                ))}
              </tr>
            ))}
          </tbody>
          {rows.length > 1 ? (
            <tfoot>
              <tr>
                <th scope="row" className="py-3 pr-3 text-sm font-semibold text-ink">
                  Total
                </th>
                {COLUMNS.map((column) => (
                  <Cell key={column.key} row={total} column={column} strong />
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}
