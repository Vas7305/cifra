// Self-check for the money math: `npm run check`.
import assert from "node:assert/strict";
import {
  budgetRows,
  breakEven,
  cashBalance,
  fundSummary,
  annualize,
  investedUpTo,
  investmentDetails,
  investmentRows,
  investmentSummary,
  monthlyPnl,
  openItems,
} from "../src/lib/finance.ts";
import {
  DEFAULT_SPLIT,
  isValidSplit,
  parseEntries,
  parsePrefs,
  type LedgerEntry,
} from "../src/lib/ledger.ts";

let n = 0;
const e = (fields: Partial<LedgerEntry> & Pick<LedgerEntry, "kind" | "amount">): LedgerEntry => ({
  id: String(++n),
  date: "2026-10-05",
  concept: "x",
  category: "Otros",
  ...fields,
});

// Funds: auto-split of paid income; expenses come from Gastos or Emergencia.
const personal = [
  e({ kind: "ingreso", amount: 1000 }),
  e({ kind: "ingreso", amount: 500, date: "2026-12-01" }), // after `to`
  e({ kind: "gasto", amount: 100 }),
  e({ kind: "gasto", amount: 50, fund: "emergencia" }),
];
// Negocio investments draw on the personal Fondo de Inversión.
const negocioInvestments = [
  e({ kind: "inversion", amount: 300, category: "Maquinaria y equipo", profit: 30 }),
  e({ kind: "inversion", amount: 100, category: "Tecnología", profit: -20 }),
  e({ kind: "inversion", amount: 999, date: "2026-12-01" }), // after `to`
];
const invested = investedUpTo(negocioInvestments, "2026-10-31");
assert.equal(invested, 400);
const funds = fundSummary(personal, DEFAULT_SPLIT, "2026-10-31", 0, invested);
assert.equal(funds.income, 1000);
assert.deepEqual(funds.gastos, { assigned: 400, used: 100, available: 300 });
assert.deepEqual(funds.emergencia, { assigned: 200, used: 50, available: 150 });
assert.deepEqual(funds.inversion, { assigned: 400, used: 400, available: 0 });
assert.equal(
  fundSummary(personal, DEFAULT_SPLIT, "2026-10-31", 0, 600).inversion.available,
  -200, // over-invested: shown, not blocked
);
const inv = investmentRows(negocioInvestments, "2026-10-31");
assert.deepEqual(
  inv.map((row) => [row.name, row.value, row.roi]),
  [
    ["Maquinaria y equipo", 330, 0.1],
    ["Tecnología", 80, -0.2],
  ],
);

// Money moved to Negocio as investments leaves the personal balance.
assert.equal(funds.balance, 1000 - 150 - 400);

// Each income keeps the split it was recorded with; changing the % only affects new income.
const snapshot = [
  e({ kind: "ingreso", amount: 1000, split: { gastos: 50, emergencia: 0, inversion: 50 } }),
  e({ kind: "ingreso", amount: 1000 }), // no snapshot: current split
];
const later = fundSummary(snapshot, { gastos: 80, emergencia: 10, inversion: 10 }, "2026-10-31");
assert.equal(later.inversion.assigned, 500 + 100);
assert.equal(later.gastos.assigned, 500 + 800);
assert.equal(later.emergencia.assigned, 0 + 100);
assert.equal(
  parseEntries([{ ...snapshot[0], split: { gastos: 90, emergencia: 0, inversion: 50 } }]).length,
  0,
);

// Investment return: per investment and in total, with yearly rate after a month.
const details = investmentDetails(negocioInvestments, "2026-10-31");
assert.deepEqual(
  details.map((row) => [row.invested, row.profit, row.value, row.roi, row.days]),
  [
    [300, 30, 330, 0.1, 26],
    [100, -20, 80, -0.2, 26],
  ],
);
assert.equal(details[0]!.annualRoi, null); // under a month
assert.ok(Math.abs(annualize(0.1, 365)! - 0.1) < 1e-9);
assert.ok(Math.abs(annualize(0.21, 730)! - 0.1) < 1e-9);
assert.equal(annualize(-1, 400), null);
const summary = investmentSummary(details, funds.inversion);
assert.equal(summary.invested, 400);
assert.equal(summary.profit, 10);
assert.equal(summary.value, 410);
assert.equal(summary.roi, 10 / 400);
assert.equal(summary.available, 0);
assert.equal(summary.capitalReturn, 10 / 400);
assert.equal(summary.winners, 1);
assert.equal(summary.losers, 1);
assert.equal(investmentSummary([], funds.inversion).roi, null);

// Opening balance is split like a first income and counted in the balance.
const withOpening = fundSummary(personal, DEFAULT_SPLIT, "2026-10-31", 500);
assert.equal(withOpening.gastos.assigned, 600);
assert.equal(withOpening.emergencia.available, 250);
assert.equal(withOpening.inversion.available, 600);
assert.equal(withOpening.balance, 500 + 1000 - 150);
assert.deepEqual(parsePrefs({ opening: { personal: 1200.4, negocio: "x" } }).opening, {
  personal: 1200,
  negocio: 0,
});

// Split validation.
assert.ok(isValidSplit({ gastos: 50, emergencia: 10, inversion: 40 }));
assert.ok(!isValidSplit({ gastos: 50, emergencia: 10, inversion: 50 }));
assert.ok(!isValidSplit({ gastos: 50.5, emergencia: 9.5, inversion: 40 }));
assert.deepEqual(
  parsePrefs({ split: { gastos: 90, emergencia: 90, inversion: 0 } }).split,
  DEFAULT_SPLIT,
);
assert.deepEqual(parsePrefs({ budgets: { Marketing: 300, Nómina: -1, x: "a" } }).budgets, {
  Marketing: 300,
});

// P&L: fixed by category default or flag, taxes excluded from costs, pending excluded.
const business = [
  e({ kind: "ingreso", amount: 10000, date: "2026-09-10" }),
  e({ kind: "ingreso", amount: 10000, date: "2026-10-10" }),
  e({ kind: "ingreso", amount: 9999, date: "2026-10-11", status: "pendiente", due: "2026-10-01" }),
  e({ kind: "gasto", amount: 4000, date: "2026-09-12", category: "Proveedores" }),
  e({ kind: "gasto", amount: 4000, date: "2026-10-12", category: "Proveedores" }),
  e({ kind: "gasto", amount: 3000, date: "2026-10-01", category: "Nómina" }),
  e({ kind: "gasto", amount: 3000, date: "2026-09-01", category: "Marketing", fixed: true }),
  e({ kind: "gasto", amount: 800, date: "2026-10-20", category: "Impuestos" }),
  e({
    kind: "gasto",
    amount: 500,
    date: "2026-10-25",
    category: "Marketing",
    status: "pendiente",
    due: "2026-12-01",
  }),
];
const pnl = monthlyPnl(business, "2026-09-01", "2026-10-31", 16);
assert.deepEqual(
  pnl.rows.map((row) => [row.month, row.income, row.variable, row.fixed, row.operating]),
  [
    ["2026-09", 10000, 4000, 3000, 3000],
    ["2026-10", 10000, 4000, 3000, 3000],
  ],
);
assert.equal(pnl.total.taxReserve, 3200);
assert.equal(pnl.total.taxesPaid, 800);
assert.equal(pnl.total.net, 6000 - 3200);
assert.equal(pnl.total.grossMargin, 0.6);
assert.equal(breakEven(pnl), 3000 / 0.6);
assert.equal(breakEven(monthlyPnl([], "2026-09-01", "2026-10-31", 0)), null);
assert.equal(monthlyPnl([], "2025-11-15", "2026-02-01", 0).rows.length, 4); // crosses a year

// Open items.
const open = openItems(business, "2026-10-15");
assert.equal(open.receivableTotal, 9999);
assert.equal(open.payableTotal, 500);
assert.equal(open.overdue, 1);

// Budgets count pending (committed) spending.
const [marketing] = budgetRows(business, { Marketing: 400 }, "2026-10");
assert.deepEqual(marketing, {
  category: "Marketing",
  budget: 400,
  spent: 500,
  share: 1.25,
  over: 100,
});

// Old entries still load; bad optional fields are rejected.
const old = {
  id: "a",
  kind: "gasto",
  date: "2025-01-01",
  amount: 5,
  concept: "c",
  category: "Comida",
};
assert.equal(parseEntries([old]).length, 1);
assert.equal(
  parseEntries([
    { ...old, profit: "x" },
    { ...old, due: "mañana" },
    { ...old, fund: "otro" },
  ]).length,
  0,
);

// Business cash: opening + paid income − paid expenses; pending ignored.
assert.equal(
  cashBalance(business, 2000, "2026-10-31"),
  2000 + 20000 - 4000 - 4000 - 3000 - 3000 - 800,
);
// Investments come from the capital: business cash and the P&L ignore them.
const withInvestment = [...business, e({ kind: "inversion", amount: 1000, date: "2026-10-15" })];
assert.equal(
  cashBalance(withInvestment, 2000, "2026-10-31"),
  cashBalance(business, 2000, "2026-10-31"),
);
assert.deepEqual(
  monthlyPnl(withInvestment, "2026-09-01", "2026-10-31", 16).total,
  monthlyPnl(business, "2026-09-01", "2026-10-31", 16).total,
);

console.log("finance: all checks passed");
