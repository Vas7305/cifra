import type { InvestmentDetail, InvestmentRow, InvestmentSummary } from "@/lib/finance";
import { formatMoney, formatPct, shortDate } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";
import { Hint } from "./hint";

const tone = (value: number | null) =>
  value == null ? "text-muted" : value < 0 ? "text-rust" : value > 0 ? "text-pine" : "text-ink";

const pct = (value: number | null) => (value == null ? "—" : formatPct(value, 1, true));

function held(days: number) {
  if (days < 31) return days === 1 ? "1 día" : `${days} días`;
  const months = Math.round(days / 30.4);
  if (months < 12) return months === 1 ? "1 mes" : `${months} meses`;
  const years = days / 365;
  return `${years.toFixed(1).replace(".0", "")} años`;
}

export function InvestmentPanel({
  summary,
  details,
  byType,
}: {
  summary: InvestmentSummary;
  details: InvestmentDetail[];
  byType: InvestmentRow[];
}) {
  const stats = [
    { label: "Capital recibido", value: formatMoney(summary.capital), tone: "text-ink" },
    { label: "Invertido", value: formatMoney(summary.invested), tone: "text-ink" },
    {
      label: "Disponible para invertir",
      value: formatMoney(summary.available),
      tone: summary.available < 0 ? "text-rust" : "text-pine",
    },
    { label: "Valor actual", value: formatMoney(summary.value), tone: "text-ink" },
  ];
  const returns = [
    {
      label: "Utilidad",
      hint: "Lo que ganaron (o perdieron) tus inversiones: valor actual menos lo invertido.",
      value: formatMoney(summary.profit),
      tone: tone(summary.profit),
    },
    {
      label: "Retorno de la inversión (ROI)",
      hint: "Utilidad dividida entre lo invertido.",
      value: pct(summary.roi),
      tone: tone(summary.roi),
    },
    {
      label: "ROI anual",
      hint: "El ROI llevado a un año según el tiempo medio que llevan invertidos tus fondos. Aparece cuando llevan al menos un mes.",
      value: pct(summary.annualRoi),
      tone: tone(summary.annualRoi),
    },
    {
      label: "Retorno sobre el capital",
      hint: "Utilidad dividida entre todo el capital recibido del Fondo de inversión, invertido o no.",
      value: pct(summary.capitalReturn),
      tone: tone(summary.capitalReturn),
    },
  ];

  return (
    <section className="rounded-2xl bg-surface p-4 shadow-card sm:p-5" aria-label="Inversiones">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-ink">Inversiones del negocio</h2>
          <p className="text-xs text-muted">
            El capital llega solo desde tu Fondo de inversión personal. Cada inversión lo reduce en
            los dos modos.
          </p>
        </div>
        <Hint label="De dónde sale el capital de inversión" align="end">
          Es el porcentaje de cada ingreso personal (y del saldo inicial) destinado al Fondo de
          inversión, con el reparto que tenías al registrarlo. Cámbialo en Personal › Ajustes de
          reparto. Las inversiones no salen de la caja del negocio.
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
      <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {returns.map((stat) => (
          <div key={stat.label} className="rounded-xl border border-line px-3 py-2">
            <dt className="flex items-center justify-between gap-1 text-xs text-muted">
              {stat.label}
              <Hint label={`Qué es ${stat.label.toLowerCase()}`} align="end">
                {stat.hint}
              </Hint>
            </dt>
            <dd className={cn("text-lg font-semibold tabular-nums", stat.tone)}>{stat.value}</dd>
          </div>
        ))}
      </dl>
      {summary.invested > 0 ? (
        <p className="mt-2 text-xs text-muted">
          {summary.winners} con ganancia · {summary.losers} con pérdida · tiempo medio invertido{" "}
          {held(Math.round(summary.avgDays))}
        </p>
      ) : null}
      {summary.available < 0 ? (
        <p className="mt-2 text-sm text-rust" role="status">
          Invertiste {formatMoney(-summary.available)} más que tu capital de inversión.
        </p>
      ) : null}
      {details.length === 0 ? (
        <p className="mt-4 text-sm text-muted">
          Registra una inversión con el botón Inversión. Para ver su retorno, anota la ganancia (o
          pérdida) y actualízala cuando cambie.
        </p>
      ) : (
        <>
          <DetailTable rows={details} summary={summary} />
          {byType.length > 1 ? <TypeTable rows={byType} /> : null}
        </>
      )}
    </section>
  );
}

function DetailTable({ rows, summary }: { rows: InvestmentDetail[]; summary: InvestmentSummary }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-xl border-collapse text-left">
        <caption className="sr-only">Cada inversión con su retorno</caption>
        <thead>
          <tr className="border-b border-line text-xs font-medium text-muted">
            <th scope="col" className="py-3 pr-3 font-medium">
              Inversión
            </th>
            <th scope="col" className="py-3 text-right font-medium">
              Invertido
            </th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">
              Utilidad
            </th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">
              Valor
            </th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">
              ROI
            </th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">
              ROI anual
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-line">
              <th scope="row" className="py-3 pr-3 text-sm font-medium text-ink">
                {row.concept}
                <span className="block text-xs font-normal text-muted">
                  {row.category} · {shortDate(row.date, true)} · {held(row.days)}
                </span>
              </th>
              <td className="py-3 text-right text-sm tabular-nums">{formatMoney(row.invested)}</td>
              <td className={cn("py-3 pl-4 text-right text-sm tabular-nums", tone(row.profit))}>
                {formatMoney(row.profit)}
              </td>
              <td className="py-3 pl-4 text-right text-sm tabular-nums">
                {formatMoney(row.value)}
              </td>
              <td className={cn("py-3 pl-4 text-right text-sm tabular-nums", tone(row.roi))}>
                {pct(row.roi)}
              </td>
              <td className={cn("py-3 pl-4 text-right text-sm tabular-nums", tone(row.annualRoi))}>
                {pct(row.annualRoi)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="text-sm font-semibold">
            <th scope="row" className="py-3 pr-3 text-ink">
              Total
            </th>
            <td className="py-3 text-right tabular-nums">{formatMoney(summary.invested)}</td>
            <td className={cn("py-3 pl-4 text-right tabular-nums", tone(summary.profit))}>
              {formatMoney(summary.profit)}
            </td>
            <td className="py-3 pl-4 text-right tabular-nums">{formatMoney(summary.value)}</td>
            <td className={cn("py-3 pl-4 text-right tabular-nums", tone(summary.roi))}>
              {pct(summary.roi)}
            </td>
            <td className={cn("py-3 pl-4 text-right tabular-nums", tone(summary.annualRoi))}>
              {pct(summary.annualRoi)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function TypeTable({ rows }: { rows: InvestmentRow[] }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <h3 className="text-xs font-medium text-muted">Por tipo</h3>
      <table className="mt-1 w-full min-w-md border-collapse text-left">
        <caption className="sr-only">Inversiones del negocio por tipo</caption>
        <thead>
          <tr className="border-b border-line text-xs font-medium text-muted">
            <th scope="col" className="py-2 pr-3 font-medium">
              Tipo
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Invertido
            </th>
            <th scope="col" className="py-2 pl-4 text-right font-medium">
              Utilidad
            </th>
            <th scope="col" className="py-2 pl-4 text-right font-medium">
              ROI
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-b border-line">
              <th scope="row" className="py-2 pr-3 text-sm font-medium text-ink">
                {row.name}
              </th>
              <td className="py-2 text-right text-sm tabular-nums">{formatMoney(row.invested)}</td>
              <td className={cn("py-2 pl-4 text-right text-sm tabular-nums", tone(row.profit))}>
                {formatMoney(row.profit)}
              </td>
              <td className={cn("py-2 pl-4 text-right text-sm tabular-nums", tone(row.roi))}>
                {pct(row.roi)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
