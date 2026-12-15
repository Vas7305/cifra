import { useRef, useState, type FormEvent } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Pencil, Trash2 } from "lucide-react";
import { defaultFixed, isOverdue } from "@/lib/finance";
import {
  categoriesFor,
  type FinanceMode,
  type LedgerEntry,
  type LedgerKind,
  type Split,
} from "@/lib/ledger";
import { DATA_START, formatMoney, formatPct, LEDGER_END, shortDate } from "@/lib/revenue-data";
import { cn } from "@/lib/cn";

const PLACEHOLDERS: Record<FinanceMode, Partial<Record<LedgerKind, string>>> = {
  negocio: {
    ingreso: "Cobro de proyecto",
    gasto: "Anuncios",
    inversion: "Horno industrial, nueva sucursal…",
  },
  personal: { ingreso: "Nómina de octubre", gasto: "Supermercado" },
};

const KINDS: Record<FinanceMode, readonly (readonly [LedgerKind, string])[]> = {
  personal: [
    ["ingreso", "Ingreso"],
    ["gasto", "Gasto"],
  ],
  negocio: [
    ["ingreso", "Ingreso"],
    ["gasto", "Gasto"],
    ["inversion", "Inversión"],
  ],
};

const KIND_LABEL: Record<LedgerKind, string> = { ingreso: "Ingreso", gasto: "Gasto", inversion: "Inversión" };

const FIELD = "flex min-h-11 flex-col justify-center rounded-xl bg-ink-soft px-3 py-1.5";
const INPUT = "h-8 bg-transparent text-sm text-ink outline-none placeholder:text-faint";

export function LedgerPanel({
  mode,
  sample,
  entries,
  from,
  to,
  defaultDate,
  split,
  capitalAvailable,
  onAdd,
  onUpdate,
  onRemove,
}: {
  mode: FinanceMode;
  sample: boolean;
  entries: LedgerEntry[];
  from: string;
  to: string;
  defaultDate: string;
  /** Current fund split, saved on each new personal income. */
  split: Split;
  /** Negocio: Capital de Inversión still available; null in Personal. */
  capitalAvailable: number | null;
  onAdd: (entry: LedgerEntry) => void;
  onUpdate: (entry: LedgerEntry) => void;
  onRemove: (id: string) => void;
}) {
  const conceptRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kind, setKind] = useState<LedgerKind>("ingreso");
  const [concept, setConcept] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [category, setCategory] = useState<string>(categoriesFor(mode, "ingreso")[0] ?? "");
  const [fromEmergency, setFromEmergency] = useState(false);
  const [profit, setProfit] = useState("");
  const [pending, setPending] = useState(false);
  const [party, setParty] = useState("");
  const [due, setDue] = useState("");
  const [fixed, setFixed] = useState(false);
  const [error, setError] = useState("");
  const negocio = mode === "negocio";
  // While editing, the entry's own amount is already counted as invested.
  const editedAmount =
    editingId && kind === "inversion"
      ? (entries.find((entry) => entry.id === editingId && entry.kind === "inversion")?.amount ?? 0)
      : 0;
  const room = capitalAvailable == null ? null : capitalAvailable + editedAmount;
  const overCapital = room != null && Number(amount) > room;

  const baseCategories = categoriesFor(mode, kind);
  const categories = baseCategories.includes(category) ? baseCategories : [category, ...baseCategories];
  const inRange = entries.filter((entry) => entry.date >= from && entry.date <= to);
  const outside = entries.length - inRange.length;
  const visible = [...inRange].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  function chooseKind(next: LedgerKind) {
    const nextCategories = categoriesFor(mode, next);
    const nextCategory = nextCategories.includes(category) ? category : (nextCategories[0] ?? "");
    setKind(next);
    setCategory(nextCategory);
    setFixed(defaultFixed(nextCategory));
    setError("");
  }

  function chooseCategory(next: string) {
    setCategory(next);
    setFixed(defaultFixed(next));
  }

  function resetForm() {
    setEditingId(null);
    setConcept("");
    setAmount("");
    setDate(defaultDate);
    setFromEmergency(false);
    setProfit("");
    setPending(false);
    setParty("");
    setDue("");
    setFixed(defaultFixed(category));
    setError("");
  }

  function startEdit(entry: LedgerEntry) {
    setEditingId(entry.id);
    setKind(entry.kind);
    setConcept(entry.concept);
    setAmount(String(entry.amount));
    setDate(entry.date);
    setCategory(entry.category);
    setFromEmergency(entry.fund === "emergencia");
    setProfit(entry.profit == null ? "" : String(entry.profit));
    setPending(entry.status === "pendiente");
    setParty(entry.party ?? "");
    setDue(entry.due ?? "");
    setFixed(entry.fixed ?? defaultFixed(entry.category));
    setError("");
    conceptRef.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = Math.round(Number(amount));
    const label = concept.trim();
    if (!label) {
      setError("Escribe un concepto.");
      return;
    }
    if (!Number.isFinite(parsed) || parsed < 1) {
      setError("El importe tiene que ser de al menos $1.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < DATA_START || date > LEDGER_END) {
      setError("Elige una fecha dentro del historial.");
      return;
    }
    const gain = profit.trim() === "" ? undefined : Math.round(Number(profit));
    if (kind === "inversion" && gain !== undefined && !Number.isFinite(gain)) {
      setError("La ganancia tiene que ser un número (negativo si hubo pérdida).");
      return;
    }
    // Investments are recorded once made; only income and expenses can be pending.
    const isPending = negocio && pending && kind !== "inversion";
    if (isPending && due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      setError("Elige una fecha de vencimiento válida.");
      return;
    }
    const next: LedgerEntry = {
      id: editingId ?? crypto.randomUUID(),
      kind,
      date,
      amount: parsed,
      concept: label.slice(0, 80),
      category,
    };
    if (!negocio && kind === "gasto" && fromEmergency) next.fund = "emergencia";
    if (kind === "inversion" && gain !== undefined) next.profit = gain;
    if (isPending) next.status = "pendiente";
    if (isPending && due) next.due = due;
    if (negocio && party.trim()) next.party = party.trim().slice(0, 80);
    if (negocio && kind === "gasto") next.fixed = fixed;
    // The income goes to the funds with today's split; editing it keeps the original one.
    if (!negocio && kind === "ingreso") {
      const original = editingId ? entries.find((entry) => entry.id === editingId) : undefined;
      next.split = original?.split ?? split;
    }
    if (editingId) onUpdate(next);
    else onAdd(next);
    resetForm();
  }

  return (
    <section className="rounded-2xl bg-surface p-4 shadow-card sm:p-5" aria-label="Movimientos">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-medium text-ink">
            {editingId
              ? "Editar movimiento"
              : negocio
                ? "Añadir ingreso, gasto o inversión"
                : "Añadir ingreso o gasto"}
          </h2>
          <p className="text-xs text-muted">
            {editingId
              ? "Cambia los datos y guarda. El tablero se actualiza al momento."
              : "Se guarda en este navegador y entra en el rango de fechas."}
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-ink-soft p-1" role="group" aria-label="Tipo de movimiento">
          {KINDS[mode].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              onClick={() => chooseKind(id)}
              className={cn(
                "min-h-11 flex-1 rounded-lg px-3 text-sm font-medium transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine sm:flex-none",
                kind === id ? "bg-ink text-paper" : "text-ink hover:bg-surface",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <form onSubmit={submit} className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <label className="flex min-h-11 flex-col justify-center rounded-xl bg-ink-soft px-3 py-1.5 lg:col-span-2">
          <span className="text-xs text-muted">
            {kind === "inversion" ? "Dónde invertiste" : "Concepto"}
          </span>
          <input
            ref={conceptRef}
            value={concept}
            onChange={(event) => setConcept(event.target.value)}
            maxLength={80}
            placeholder={PLACEHOLDERS[mode][kind]}
            className="h-8 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
          />
        </label>
        <label className="flex min-h-11 flex-col justify-center rounded-xl bg-ink-soft px-3 py-1.5">
          <span className="text-xs text-muted">Importe</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="numeric"
            type="number"
            min={1}
            step={1}
            placeholder="150"
            className="h-8 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
          />
        </label>
        <label className="flex min-h-11 flex-col justify-center rounded-xl bg-ink-soft px-3 py-1.5">
          <span className="text-xs text-muted">Fecha</span>
          <input
            type="date"
            value={date}
            min={DATA_START}
            max={LEDGER_END}
            onChange={(event) => setDate(event.target.value)}
            className="h-8 bg-transparent text-sm text-ink outline-none"
          />
        </label>
        <label className="flex min-h-11 flex-col justify-center rounded-xl bg-ink-soft px-3 py-1.5">
          <span className="text-xs text-muted">{kind === "inversion" ? "Tipo" : "Categoría"}</span>
          <select
            value={category}
            onChange={(event) => chooseCategory(event.target.value)}
            className="h-8 bg-transparent text-sm text-ink outline-none"
          >
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        {!negocio && kind === "gasto" ? (
          <label className={FIELD}>
            <span className="text-xs text-muted">Pagado desde</span>
            <select
              value={fromEmergency ? "emergencia" : "gastos"}
              onChange={(event) => setFromEmergency(event.target.value === "emergencia")}
              className={INPUT}
            >
              <option value="gastos">Gastos personales</option>
              <option value="emergencia">Fondo de emergencia</option>
            </select>
          </label>
        ) : null}
        {kind === "inversion" ? (
          <label className={FIELD}>
            <span className="text-xs text-muted">Utilidad hasta hoy (opcional)</span>
            <input
              value={profit}
              onChange={(event) => setProfit(event.target.value)}
              type="number"
              step={1}
              placeholder="Negativo si perdiste"
              className={INPUT}
            />
          </label>
        ) : null}
        {negocio ? (
          <>
            {kind !== "inversion" ? (
            <label className={FIELD}>
              <span className="text-xs text-muted">Estado</span>
              <select
                value={pending ? "pendiente" : "pagado"}
                onChange={(event) => setPending(event.target.value === "pendiente")}
                className={INPUT}
              >
                <option value="pagado">{kind === "ingreso" ? "Cobrado" : "Pagado"}</option>
                <option value="pendiente">{kind === "ingreso" ? "Por cobrar" : "Por pagar"}</option>
              </select>
            </label>
            ) : null}
            <label className={FIELD}>
              <span className="text-xs text-muted">
                {kind === "ingreso" ? "Cliente" : kind === "inversion" ? "Con quién" : "Proveedor"}
              </span>
              <input
                value={party}
                onChange={(event) => setParty(event.target.value)}
                maxLength={80}
                placeholder="Opcional"
                className={INPUT}
              />
            </label>
            {pending && kind !== "inversion" ? (
              <label className={FIELD}>
                <span className="text-xs text-muted">Vence</span>
                <input
                  type="date"
                  value={due}
                  onChange={(event) => setDue(event.target.value)}
                  className="h-8 bg-transparent text-sm text-ink outline-none"
                />
              </label>
            ) : null}
            {kind === "gasto" ? (
              <label className="flex min-h-11 items-center gap-2 rounded-xl bg-ink-soft px-3 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={fixed}
                  onChange={(event) => setFixed(event.target.checked)}
                  className="size-4 accent-pine"
                />
                Costo fijo
              </label>
            ) : null}
          </>
        ) : null}
        <div className="flex gap-2 sm:col-span-2 lg:col-span-1 lg:flex-col">
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-11 flex-1 rounded-xl bg-ink-soft px-3 text-sm font-medium text-ink transition-colors duration-200 ease-out hover:bg-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
            >
              Cancelar
            </button>
          ) : null}
          <button
            type="submit"
            className={cn(
              "min-h-11 flex-1 rounded-xl px-4 text-sm font-medium text-paper transition-opacity duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine",
              kind === "gasto" ? "bg-rust" : "bg-pine",
            )}
          >
            {editingId ? "Guardar" : `Añadir ${KIND_LABEL[kind].toLowerCase()}`}
          </button>
        </div>
      </form>
      {error ? <p className="mt-2 text-sm text-rust">{error}</p> : null}
      {kind === "inversion" && capitalAvailable != null && !error ? (
        <p className={cn("mt-2 text-sm", overCapital ? "text-rust" : "text-muted")} role="status">
          {overCapital
            ? `Esta inversión supera en ${formatMoney(Number(amount) - (room ?? 0))} el capital disponible de tu Fondo de inversión.`
            : `Capital disponible de tu Fondo de inversión: ${formatMoney(room ?? 0)}.`}
        </p>
      ) : null}

      <ul className="mt-4 divide-y divide-line">
        {visible.length === 0 ? (
          <li className="py-3 text-sm text-muted">
            {entries.length > 0
              ? "No hay movimientos propios en este rango."
              : sample
                ? "Todavía no hay movimientos propios. Los de muestra siguen en el libro."
                : "Todavía no hay movimientos. Añade el primero arriba."}
          </li>
        ) : (
          visible.map((entry) => (
            <li
              key={entry.id}
              className={cn(
                "-mx-2 flex items-center gap-2 rounded-lg px-2 py-1 sm:gap-3",
                editingId === entry.id ? "bg-ink-soft" : "",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{entry.concept}</p>
                <p className="text-xs text-muted">
                  {shortDate(entry.date, true)} · {entry.category} · {KIND_LABEL[entry.kind]}
                  {entry.fund === "emergencia" ? " · Fondo de emergencia" : ""}
                  {entry.party ? ` · ${entry.party}` : ""}
                  {entry.kind === "inversion" && entry.profit != null
                    ? ` · ${entry.profit >= 0 ? "+" : ""}${formatMoney(entry.profit)} (${formatPct(entry.profit / entry.amount, 1, true)})`
                    : ""}
                  {entry.status === "pendiente" ? (
                    <span
                      className={cn(
                        "ml-1.5 rounded-md px-1.5 py-0.5 font-medium",
                        isOverdue(entry, defaultDate) ? "bg-rust-soft text-rust" : "bg-ink-soft text-ink",
                      )}
                    >
                      {isOverdue(entry, defaultDate) ? "Vencido" : "Pendiente"}
                    </span>
                  ) : null}
                </p>
              </div>
              <p
                className={cn(
                  "text-sm font-medium tabular-nums",
                  entry.kind === "ingreso"
                    ? "text-pine"
                    : entry.kind === "gasto"
                      ? "text-rust"
                      : "text-ink",
                )}
              >
                {entry.kind === "ingreso" ? "+" : entry.kind === "gasto" ? "−" : ""}
                {formatMoney(entry.amount)}
              </p>
              <button
                type="button"
                onClick={() => startEdit(entry)}
                aria-label={`Editar ${entry.concept}`}
                className="inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors duration-200 ease-out hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
              >
                <Pencil className="size-4" aria-hidden="true" />
              </button>
              <AlertDialog.Root>
                <AlertDialog.Trigger asChild>
                  <button
                    type="button"
                    aria-label={`Quitar ${entry.concept}`}
                    className="inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors duration-200 ease-out hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </AlertDialog.Trigger>
                <AlertDialog.Portal>
                  <AlertDialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
                  <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-surface p-5 text-ink shadow-card focus-visible:outline-none">
                    <AlertDialog.Title className="text-base font-medium">
                      ¿Borrar este movimiento?
                    </AlertDialog.Title>
                    <AlertDialog.Description className="mt-2 text-sm leading-relaxed text-muted">
                      Se borrará “{entry.concept}” ({KIND_LABEL[entry.kind].toLowerCase()} de{" "}
                      {formatMoney(entry.amount)}, {shortDate(entry.date, true)}). Esto no se puede
                      deshacer.
                    </AlertDialog.Description>
                    <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                      <AlertDialog.Cancel asChild>
                        <button
                          type="button"
                          className="min-h-11 rounded-xl bg-ink-soft px-4 text-sm font-medium text-ink transition-colors duration-200 ease-out hover:bg-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
                        >
                          Cancelar
                        </button>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action asChild>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingId === entry.id) resetForm();
                            onRemove(entry.id);
                          }}
                          className="min-h-11 rounded-xl bg-rust px-4 text-sm font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
                        >
                          Borrar
                        </button>
                      </AlertDialog.Action>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            </li>
          ))
        )}
      </ul>
      {outside > 0 ? (
        <p className="text-xs text-muted">
          {outside === 1 ? "Hay 1 movimiento fuera de este rango." : `Hay ${outside} movimientos fuera de este rango.`}
        </p>
      ) : null}
    </section>
  );
}
