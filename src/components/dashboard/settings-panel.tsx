import { useState } from "react";
import { Settings2 } from "lucide-react";
import {
  categoriesFor,
  isValidSplit,
  type FinanceMode,
  type Settings,
  type Split,
} from "@/lib/ledger";
import { formatMoney } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";

const FUNDS: { id: keyof Split; label: string }[] = [
  { id: "gastos", label: "Gastos personales" },
  { id: "emergencia", label: "Fondo de emergencia" },
  { id: "inversion", label: "Fondo de inversión" },
];

const FIELD = "flex min-h-11 flex-col justify-center rounded-xl bg-ink-soft px-3 py-1.5";
const INPUT =
  "h-8 w-full bg-transparent text-sm text-ink tabular-nums outline-none placeholder:text-faint";

export function SettingsPanel({
  mode,
  settings,
  onChange,
}: {
  mode: FinanceMode;
  settings: Settings;
  onChange: (settings: Settings) => void;
}) {
  // Only holds a split while it doesn't add up to 100; valid ones go straight to settings.
  const [draft, setDraft] = useState<Record<keyof Split, string> | null>(null);
  const shown = draft ?? {
    gastos: String(settings.split.gastos),
    emergencia: String(settings.split.emergencia),
    inversion: String(settings.split.inversion),
  };
  const total = FUNDS.reduce((acc, fund) => acc + (Number(shown[fund.id]) || 0), 0);

  function editSplit(id: keyof Split, value: string) {
    const next = { ...shown, [id]: value };
    const split = {
      gastos: Number(next.gastos),
      emergencia: Number(next.emergencia),
      inversion: Number(next.inversion),
    };
    if (FUNDS.every((fund) => next[fund.id].trim() !== "") && isValidSplit(split)) {
      setDraft(null);
      onChange({ ...settings, split });
    } else {
      setDraft(next);
    }
  }

  function editBudget(category: string, value: string) {
    const amount = Math.round(Number(value));
    const budgets = { ...settings.budgets };
    if (value.trim() === "" || !Number.isFinite(amount) || amount <= 0) delete budgets[category];
    else budgets[category] = amount;
    onChange({ ...settings, budgets });
  }

  const opening = (
    <label className={cn(FIELD, "mb-4 max-w-xs")}>
      <span className="text-xs text-muted">
        Saldo inicial (lo que tenías al empezar a usar Cifra)
      </span>
      <input
        value={settings.opening[mode] || ""}
        onChange={(event) => {
          const amount = Math.round(Number(event.target.value));
          if (Number.isFinite(amount))
            onChange({ ...settings, opening: { ...settings.opening, [mode]: amount } });
        }}
        type="number"
        step={1}
        placeholder="0"
        className={INPUT}
      />
    </label>
  );

  return (
    <details className="group rounded-2xl bg-surface shadow-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine sm:px-5">
        <Settings2 className="size-4 text-muted" aria-hidden="true" />
        {mode === "personal" ? "Ajustes de reparto" : "Ajustes del negocio"}
        <span className="ml-auto text-xs font-normal text-muted">
          {mode === "personal"
            ? `Inicial ${formatMoney(settings.opening.personal)} · ${settings.split.gastos} / ${settings.split.emergencia} / ${settings.split.inversion}`
            : `Inicial ${formatMoney(settings.opening.negocio)} · Impuestos ${settings.taxRate}% · ${Object.keys(settings.budgets).length} presupuestos`}
        </span>
      </summary>

      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        {opening}
        {mode === "personal" ? (
          <>
            <p className="text-xs text-muted">
              Qué parte de cada ingreso va a cada fondo. Tienen que sumar 100%.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {FUNDS.map((fund) => (
                <label key={fund.id} className={FIELD}>
                  <span className="text-xs text-muted">{fund.label} (%)</span>
                  <input
                    value={shown[fund.id]}
                    onChange={(event) => editSplit(fund.id, event.target.value)}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    step={1}
                    className={INPUT}
                  />
                </label>
              ))}
            </div>
            <p className={cn("mt-2 text-sm", draft ? "text-rust" : "text-muted")} role="status">
              {draft
                ? `Suman ${total}%. Ajusta los porcentajes hasta llegar a 100% para guardarlos.`
                : "Suman 100%. Guardado."}
            </p>
          </>
        ) : (
          <>
            <label className={cn(FIELD, "max-w-xs")}>
              <span className="text-xs text-muted">Reserva para impuestos (% de los ingresos)</span>
              <input
                value={settings.taxRate}
                onChange={(event) => {
                  const rate = Number(event.target.value);
                  if (event.target.value === "") onChange({ ...settings, taxRate: 0 });
                  else if (Number.isFinite(rate) && rate >= 0 && rate <= 100)
                    onChange({ ...settings, taxRate: rate });
                }}
                type="number"
                min={0}
                max={100}
                step={0.5}
                className={INPUT}
              />
            </label>
            <p className="mt-4 text-sm font-medium text-ink">Presupuesto mensual por categoría</p>
            <p className="text-xs text-muted">Déjalo vacío para no seguir esa categoría.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {categoriesFor("negocio", "gasto").map((category) => (
                <label key={category} className={FIELD}>
                  <span className="text-xs text-muted">{category}</span>
                  <input
                    value={settings.budgets[category] ?? ""}
                    onChange={(event) => editBudget(category, event.target.value)}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    placeholder="Sin presupuesto"
                    className={INPUT}
                  />
                </label>
              ))}
            </div>
          </>
        )}
      </div>
    </details>
  );
}
