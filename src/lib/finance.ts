// Pure money math for the fund split and the business views. Type-only imports
// so scripts/check-finance.ts can run it straight in Node.
import type { LedgerEntry, Split } from "./ledger";

const paid = (entry: LedgerEntry) => entry.status !== "pendiente";
const sum = (entries: LedgerEntry[]) => entries.reduce((total, entry) => total + entry.amount, 0);

// --- Personal: the three funds ---

export type FundSummary = {
  income: number;
  opening: number;
  /** Opening balance + income − personal spending. */
  balance: number;
  gastos: { assigned: number; used: number; available: number };
  emergencia: { assigned: number; used: number; available: number };
  /** Used from Negocio: what the business invested out of this fund. */
  inversion: { assigned: number; used: number; available: number };
};

/**
 * Fund balances over all history up to `to`: funds are savings, not a range metric.
 * The opening balance is split like a first income. `invested` is what Negocio
 * already invested out of the Fondo de Inversión (see investedUpTo).
 */
export function fundSummary(
  entries: LedgerEntry[],
  split: Split,
  to: string,
  opening = 0,
  invested = 0,
): FundSummary {
  const upTo = entries.filter((entry) => entry.date <= to && paid(entry));
  const income = sum(upTo.filter((entry) => entry.kind === "ingreso"));
  const spent = upTo.filter((entry) => entry.kind === "gasto");
  const fund = (pct: number, used: number) => {
    const assigned = ((income + opening) * pct) / 100;
    return { assigned, used, available: assigned - used };
  };
  return {
    income,
    opening,
    balance: opening + income - sum(spent),
    gastos: fund(split.gastos, sum(spent.filter((entry) => entry.fund !== "emergencia"))),
    emergencia: fund(split.emergencia, sum(spent.filter((entry) => entry.fund === "emergencia"))),
    inversion: fund(split.inversion, invested),
  };
}

/** Negocio investments made up to `to`: the amount taken from the Capital de Inversión. */
export function investedUpTo(entries: LedgerEntry[], to: string) {
  return sum(entries.filter((entry) => entry.kind === "inversion" && entry.date <= to));
}

export type InvestmentRow = {
  name: string;
  invested: number;
  profit: number;
  value: number;
  roi: number | null;
};

export function investmentRows(entries: LedgerEntry[], to: string): InvestmentRow[] {
  const rows = new Map<string, InvestmentRow>();
  for (const entry of entries) {
    if (entry.kind !== "inversion" || entry.date > to) continue;
    const row = rows.get(entry.category) ?? {
      name: entry.category,
      invested: 0,
      profit: 0,
      value: 0,
      roi: null,
    };
    row.invested += entry.amount;
    row.profit += entry.profit ?? 0;
    rows.set(entry.category, row);
  }
  return [...rows.values()]
    .map((row) => ({
      ...row,
      value: row.invested + row.profit,
      roi: row.invested > 0 ? row.profit / row.invested : null,
    }))
    .sort((a, b) => b.invested - a.invested);
}

// --- Negocio: P&L, break-even, open items, budgets ---

const FIXED_BY_DEFAULT = new Set(["Nómina", "Alquiler del local", "Herramientas y software"]);
export const TAX_CATEGORY = "Impuestos";

export function defaultFixed(category: string) {
  return FIXED_BY_DEFAULT.has(category);
}

export function isFixed(entry: LedgerEntry) {
  return entry.fixed ?? defaultFixed(entry.category);
}

export type PnlRow = {
  month: string;
  income: number;
  variable: number;
  gross: number;
  grossMargin: number | null;
  fixed: number;
  operating: number;
  taxReserve: number;
  net: number;
  taxesPaid: number;
};

function pnlRow(month: string): PnlRow {
  return {
    month,
    income: 0,
    variable: 0,
    gross: 0,
    grossMargin: null,
    fixed: 0,
    operating: 0,
    taxReserve: 0,
    net: 0,
    taxesPaid: 0,
  };
}

function finish(row: PnlRow, taxRate: number): PnlRow {
  const gross = row.income - row.variable;
  const operating = gross - row.fixed;
  const taxReserve = (row.income * taxRate) / 100;
  return {
    ...row,
    gross,
    grossMargin: row.income > 0 ? gross / row.income : null,
    operating,
    taxReserve,
    net: operating - taxReserve,
  };
}

/** Monthly income statement of paid entries in [from, to], plus the total row. */
export function monthlyPnl(entries: LedgerEntry[], from: string, to: string, taxRate: number) {
  const months = new Map<string, PnlRow>();
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    months.set(month, pnlRow(month));
  }
  for (const entry of entries) {
    if (!paid(entry) || entry.date < from || entry.date > to) continue;
    const row = months.get(entry.date.slice(0, 7));
    if (!row) continue;
    if (entry.kind === "ingreso") row.income += entry.amount;
    else if (entry.kind !== "gasto") continue;
    // The tax reserve already covers taxes, so paid taxes don't count as costs.
    else if (entry.category === TAX_CATEGORY) row.taxesPaid += entry.amount;
    else if (isFixed(entry)) row.fixed += entry.amount;
    else row.variable += entry.amount;
  }
  const rows = [...months.values()].map((row) => finish(row, taxRate));
  const total = finish(
    rows.reduce(
      (acc, row) => ({
        ...acc,
        income: acc.income + row.income,
        variable: acc.variable + row.variable,
        fixed: acc.fixed + row.fixed,
        taxesPaid: acc.taxesPaid + row.taxesPaid,
      }),
      pnlRow("total"),
    ),
    taxRate,
  );
  return { rows, total };
}

function nextMonth(month: string) {
  const [year, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
}

/** Monthly sales needed to cover the average monthly fixed costs; null if each sale loses money. */
export function breakEven(pnl: { rows: PnlRow[]; total: PnlRow }) {
  const { total, rows } = pnl;
  if (total.income <= 0 || rows.length === 0) return null;
  const contribution = 1 - total.variable / total.income;
  if (contribution <= 0) return null;
  return total.fixed / rows.length / contribution;
}

/** Cash on hand at `to`. Investments come from the Capital de Inversión, not from here. */
export function cashBalance(entries: LedgerEntry[], opening: number, to: string) {
  return entries.reduce((total, entry) => {
    if (!paid(entry) || entry.date > to || entry.kind === "inversion") return total;
    return total + (entry.kind === "ingreso" ? entry.amount : -entry.amount);
  }, opening);
}

export type OpenItems = {
  receivable: LedgerEntry[];
  payable: LedgerEntry[];
  receivableTotal: number;
  payableTotal: number;
  overdue: number;
};

export function isOverdue(entry: LedgerEntry, today: string) {
  return entry.status === "pendiente" && (entry.due ?? entry.date) < today;
}

export function openItems(entries: LedgerEntry[], today: string): OpenItems {
  const pending = entries
    .filter((entry) => entry.status === "pendiente")
    .sort((a, b) => (a.due ?? a.date).localeCompare(b.due ?? b.date));
  const receivable = pending.filter((entry) => entry.kind === "ingreso");
  const payable = pending.filter((entry) => entry.kind === "gasto");
  return {
    receivable,
    payable,
    receivableTotal: sum(receivable),
    payableTotal: sum(payable),
    overdue: pending.filter((entry) => isOverdue(entry, today)).length,
  };
}

export type BudgetRow = {
  category: string;
  budget: number;
  spent: number;
  share: number;
  over: number;
};

/** Spending per budgeted category in one calendar month; pending bills count as committed. */
export function budgetRows(
  entries: LedgerEntry[],
  budgets: Record<string, number>,
  month: string,
): BudgetRow[] {
  return Object.entries(budgets).map(([category, budget]) => {
    const spent = sum(
      entries.filter(
        (entry) =>
          entry.kind === "gasto" && entry.category === category && entry.date.startsWith(month),
      ),
    );
    return {
      category,
      budget,
      spent,
      share: budget > 0 ? spent / budget : 0,
      over: Math.max(0, spent - budget),
    };
  });
}
