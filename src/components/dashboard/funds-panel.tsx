import type { ReactNode } from "react";
import type { FundSummary } from "@/lib/finance";
import type { Split } from "@/lib/ledger";
import { formatMoney, formatPct, shortDate } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";
import { Hint } from "./hint";

function FundCard({
  title,
  pct,
  hint,
  assigned,
  used,
  usedLabel,
  available,
  children,
}: {
  title: string;
  pct: number;
  hint: string;
  assigned: number;
  used: number;
  usedLabel: string;
  available: number;
  children?: ReactNode;
}) {
  const share = assigned > 0 ? used / assigned : used > 0 ? 1 : 0;
  return (
    <article className="flex flex-col rounded-2xl bg-surface p-4 shadow-card sm:p-5">
      <header className="flex items-start justify-between gap-2">
        <h2 className="text-sm font-medium text-muted">
          {title} · {pct}%
        </h2>
        <Hint label={`Qué mide ${title.toLowerCase()}`} align="end">
          {hint}
        </Hint>
      </header>
      <p
        className={cn(
          "mt-2 text-3xl font-semibold tracking-tight tabular-nums",
          available < 0 ? "text-rust" : "text-ink",
        )}
      >
        {formatMoney(available)}
      </p>
      <p className="text-xs text-muted">{available < 0 ? "Te pasaste del fondo" : "Disponible"}</p>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted">Asignado</dt>
        <dd className="text-right tabular-nums text-ink">{formatMoney(assigned)}</dd>
        <dt className="text-muted">{usedLabel}</dt>
        <dd className="text-right tabular-nums text-ink">{formatMoney(used)}</dd>
        {children}
      </dl>
      <div className="mt-auto pt-4">
        <span className="block h-1.5 overflow-hidden rounded-full bg-ink-soft">
          <span
            className={cn("block h-full rounded-full", share > 1 ? "bg-rust" : "bg-pine")}
            style={{ width: `${Math.min(100, share * 100)}%` }}
          />
        </span>
      </div>
    </article>
  );
}

export function FundsPanel({
  funds,
  split,
  to,
  investmentProfit,
}: {
  funds: FundSummary;
  split: Split;
  to: string;
  /** Return so far of what Negocio invested out of the Fondo de Inversión. */
  investmentProfit: number;
}) {
  const { gastos, emergencia, inversion } = funds;
  return (
    <section className="flex flex-col gap-4" aria-label="Fondos">
      <div>
        <h2 className="text-sm font-medium text-ink">Reparto de tus ingresos</h2>
        <p className="text-xs text-muted">
          {funds.opening !== 0 ? `Saldo inicial de ${formatMoney(funds.opening)} + ` : ""}
          {formatMoney(funds.income)} ingresados hasta el {shortDate(to, true)}, repartidos según
          tus porcentajes
        </p>
        <p className="mt-1 text-sm text-muted">
          Saldo actual{" "}
          <span
            className={cn(
              "font-semibold tabular-nums",
              funds.balance < 0 ? "text-rust" : "text-ink",
            )}
          >
            {formatMoney(funds.balance)}
          </span>
          {inversion.used > 0 ? (
            <span className="text-xs">
              {" "}
              · ya descuenta {formatMoney(inversion.used)} invertidos en el negocio
            </span>
          ) : null}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <FundCard
          title="Gastos personales"
          pct={split.gastos}
          hint="Tu parte de los ingresos para el día a día, menos los gastos pagados desde aquí."
          assigned={gastos.assigned}
          used={gastos.used}
          usedLabel="Gastado"
          available={gastos.available}
        />
        <FundCard
          title="Fondo de emergencia"
          pct={split.emergencia}
          hint="Lo que se aparta de cada ingreso para imprevistos, menos los gastos que pagaste con este fondo."
          assigned={emergencia.assigned}
          used={emergencia.used}
          usedLabel="Retirado"
          available={emergencia.available}
        />
        <FundCard
          title="Fondo de inversión"
          pct={split.inversion}
          hint="Lo apartado para invertir. Pasa solo al modo Negocio como capital de inversión: cada inversión que registres allí lo reduce, y aquí ves cuánto rinde."
          assigned={inversion.assigned}
          used={inversion.used}
          usedLabel="Invertido en el negocio"
          available={inversion.available}
        >
          {inversion.used > 0 ? (
            <>
              <dt className="text-muted">Utilidad en el negocio</dt>
              <dd
                className={cn(
                  "text-right tabular-nums",
                  investmentProfit < 0
                    ? "text-rust"
                    : investmentProfit > 0
                      ? "text-pine"
                      : "text-ink",
                )}
              >
                {formatMoney(investmentProfit)} (
                {formatPct(investmentProfit / inversion.used, 1, true)})
              </dd>
            </>
          ) : null}
        </FundCard>
      </div>
    </section>
  );
}
