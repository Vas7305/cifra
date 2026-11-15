import type { FundSummary, InvestmentRow } from "@/lib/finance";
import { formatMoney, formatPct } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";
import { Hint } from "./hint";

export function InvestmentPanel({
  capital,
  rows,
}: {
  capital: FundSummary["inversion"];
  rows: InvestmentRow[];
}) {
  const profit = rows.reduce((total, row) => total + row.profit, 0);
  const roi = capital.used > 0 ? profit / capital.used : null;
  const stats = [
    { label: "Capital de inversión", value: formatMoney(capital.assigned), tone: "text-ink" },
    { label: "Invertido", value: formatMoney(capital.used), tone: "text-ink" },
    {
      label: "Disponible",
      value: formatMoney(capital.available),
      tone: capital.available < 0 ? "text-rust" : "text-pine",
    },
    {
      label: "Ganancia",
      value: `${formatMoney(profit)}${roi == null ? "" : ` (${formatPct(roi, 1, true)})`}`,
      tone: profit < 0 ? "text-rust" : profit > 0 ? "text-pine" : "text-ink",
    },
  ];

  return (
    <section className="rounded-2xl bg-surface p-4 shadow-card sm:p-5" aria-label="Inversiones">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-ink">Capital de inversión</h2>
          <p className="text-xs text-muted">
            Viene de tu Fondo de inversión personal. Cada inversión lo reduce en los dos modos.
          </p>
        </div>
        <Hint label="De dónde sale el capital de inversión" align="end">
          Es el porcentaje de tus ingresos personales (y saldo inicial) destinado al Fondo de
          inversión. Cámbialo en Personal › Ajustes de reparto. Las inversiones no salen de la caja
          del negocio.
        </Hint>
      </header>
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl bg-ink-soft px-3 py-2">
            <dt className="text-xs text-muted">{stat.label}</dt>
            <dd className={cn("text-lg font-semibold tabular-nums", stat.tone)}>{stat.value}</dd>
          </div>
        ))}
      </dl>
      {capital.available < 0 ? (
        <p className="mt-2 text-sm text-rust" role="status">
          Invertiste {formatMoney(-capital.available)} más que tu capital de inversión.
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Registra una inversión con el botón Inversión.</p>
      ) : (
        <InvestmentTable rows={rows} />
      )}
    </section>
  );
}

function InvestmentTable({ rows }: { rows: InvestmentRow[] }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-md border-collapse text-left">
        <caption className="sr-only">Inversiones del negocio por tipo</caption>
        <thead>
          <tr className="border-b border-line text-xs font-medium text-muted">
            <th scope="col" className="py-3 pr-3 font-medium">
              Tipo
            </th>
            <th scope="col" className="py-3 text-right font-medium">
              Invertido
            </th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">
              Ganancia
            </th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">
              Valor
            </th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">
              Rentabilidad
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-b border-line">
              <th scope="row" className="py-3 pr-3 text-sm font-medium text-ink">
                {row.name}
              </th>
              <td className="py-3 text-right text-sm tabular-nums">{formatMoney(row.invested)}</td>
              <td
                className={cn(
                  "py-3 pl-4 text-right text-sm tabular-nums",
                  row.profit < 0 ? "text-rust" : row.profit > 0 ? "text-pine" : "",
                )}
              >
                {formatMoney(row.profit)}
              </td>
              <td className="py-3 pl-4 text-right text-sm tabular-nums">
                {formatMoney(row.value)}
              </td>
              <td
                className={cn(
                  "py-3 pl-4 text-right text-sm tabular-nums",
                  row.roi == null ? "text-muted" : row.roi < 0 ? "text-rust" : "text-pine",
                )}
              >
                {row.roi == null ? "—" : formatPct(row.roi, 1, true)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
