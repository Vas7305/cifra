import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Logo } from "@/components/brand/logo";
import { BackupFolder } from "@/components/dashboard/backup-folder";
import { BreakdownTable } from "@/components/dashboard/breakdown-table";
import { BudgetTable } from "@/components/dashboard/budget-table";
import { CategoryTable } from "@/components/dashboard/category-table";
import { CleanMetrics } from "@/components/dashboard/clean-metrics";
import { FundsPanel } from "@/components/dashboard/funds-panel";
import { InvestmentPanel } from "@/components/dashboard/investment-panel";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { LedgerKpis } from "@/components/dashboard/ledger-kpis";
import { LedgerPanel } from "@/components/dashboard/ledger-panel";
import { PnlTable } from "@/components/dashboard/pnl-table";
import { ReceivablesPanel } from "@/components/dashboard/receivables-panel";
import { RestoreBackup } from "@/components/dashboard/restore-backup";
import { SettingsPanel } from "@/components/dashboard/settings-panel";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { TrendCharts } from "@/components/dashboard/trend-charts";
import { scheduleBackup, type Backup } from "@/lib/backup";
import {
  budgetRows,
  cashBalance,
  fundSummary,
  investedUpTo,
  investmentDetails,
  investmentRows,
  investmentSummary,
  monthlyPnl,
  openItems,
} from "@/lib/finance";
import {
  DEFAULT_SPLIT,
  loadLedger,
  loadPrefs,
  MODES,
  saveLedger,
  savePrefs,
  type FinanceMode,
  type LedgerEntry,
  type Settings,
} from "@/lib/ledger";
import {
  buildDashboard,
  clampRange,
  DATA_END,
  DATA_START,
  LEDGER_END,
  matchingPreset,
  PRESETS,
  presetRange,
  rangeLabel,
  shortDate,
  today,
  type PresetId,
} from "@/lib/revenue-data";
import { cn } from "@/lib/cn";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const initial = presetRange("30");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [mode, setMode] = useState<FinanceMode>("negocio");
  const [sampleHidden, setSampleHidden] = useState(false);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [settings, setSettings] = useState<Settings>({
    split: DEFAULT_SPLIT,
    taxRate: 0,
    budgets: {},
    opening: { personal: 0, negocio: 0 },
  });
  const [ledgerReady, setLedgerReady] = useState(false);
  const [restoreTick, setRestoreTick] = useState(0);
  const sample = mode === "negocio" && !sampleHidden;
  const range = useMemo(() => clampRange(from, to), [from, to]);
  const model = useMemo(
    () => buildDashboard(range.from, range.to, entries, { sample }),
    [range.from, range.to, entries, sample],
  );
  const day = today();
  // The Fondo de Inversión links both systems, so each view also reads the other
  // ledger. Only the active one is edited, so storage holds the other's latest copy.
  const otherEntries = useMemo(
    () => (ledgerReady ? loadLedger(mode === "personal" ? "negocio" : "personal") : []),
    // restoreTick: a restore rewrites both ledgers in storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, ledgerReady, restoreTick],
  );
  const personal = useMemo(() => {
    if (mode !== "personal") return null;
    const invested = investmentDetails(otherEntries, range.to);
    return {
      funds: fundSummary(
        entries,
        settings.split,
        range.to,
        settings.opening.personal,
        investedUpTo(otherEntries, range.to),
      ),
      investmentProfit: invested.reduce((total, row) => total + row.profit, 0),
    };
  }, [mode, entries, otherEntries, settings.split, settings.opening.personal, range.to]);
  const business = useMemo(() => {
    if (mode !== "negocio") return null;
    const capital = fundSummary(
      otherEntries,
      settings.split,
      range.to,
      settings.opening.personal,
      investedUpTo(entries, range.to),
    ).inversion;
    const details = investmentDetails(entries, range.to);
    return {
      pnl: monthlyPnl(entries, range.from, range.to, settings.taxRate),
      open: openItems(entries, day),
      cash: cashBalance(entries, settings.opening.negocio, range.to),
      capital,
      investments: {
        details,
        byType: investmentRows(entries, range.to),
        summary: investmentSummary(details, capital),
      },
      budgets: budgetRows(entries, settings.budgets, range.to.slice(0, 7)),
    };
  }, [
    mode,
    entries,
    otherEntries,
    settings.split,
    settings.opening.personal,
    settings.taxRate,
    settings.budgets,
    settings.opening.negocio,
    range.from,
    range.to,
    day,
  ]);
  const activePreset = matchingPreset(range.from, range.to);
  const adjusted = from !== range.from || to !== range.to;

  function applyPreset(id: Exclude<PresetId, "custom">) {
    const next = presetRange(id);
    setFrom(next.from);
    setTo(next.to);
  }

  useEffect(() => {
    const prefs = loadPrefs();
    setMode(prefs.mode);
    setSampleHidden(prefs.sampleHidden);
    setSettings({
      split: prefs.split,
      taxRate: prefs.taxRate,
      budgets: prefs.budgets,
      opening: prefs.opening,
    });
    setEntries(loadLedger(prefs.mode));
    setLedgerReady(true);
  }, []);

  useEffect(() => {
    if (!ledgerReady) return;
    saveLedger(mode, entries);
    scheduleBackup();
  }, [mode, entries, ledgerReady]);

  useEffect(() => {
    if (!ledgerReady) return;
    savePrefs({ mode, sampleHidden, ...settings });
    scheduleBackup();
  }, [mode, sampleHidden, settings, ledgerReady]);

  // Mode and entries change in the same render, so the save effect never
  // writes one system's movements under the other system's key.
  function switchMode(next: FinanceMode) {
    if (next === mode) return;
    setMode(next);
    setEntries(loadLedger(next));
  }

  function cleanMetrics() {
    setEntries([]);
    if (mode === "negocio") setSampleHidden(true);
    applyPreset("30");
  }

  // The save effects only write the active system, so both ledgers are stored
  // here; mode and entries then switch together like in switchMode.
  function restoreBackup(backup: Backup) {
    saveLedger("personal", backup.ledgers.personal);
    saveLedger("negocio", backup.ledgers.negocio);
    setMode(backup.prefs.mode);
    setSampleHidden(backup.prefs.sampleHidden);
    setSettings({
      split: backup.prefs.split,
      taxRate: backup.prefs.taxRate,
      budgets: backup.prefs.budgets,
      opening: backup.prefs.opening,
    });
    setEntries(backup.ledgers[backup.prefs.mode]);
    setRestoreTick((tick) => tick + 1);
  }

  function placeEntry(entry: LedgerEntry) {
    setFrom((current) => (entry.date < current ? entry.date : current));
    setTo((current) => (entry.date > current ? entry.date : current));
  }

  function addEntry(entry: LedgerEntry) {
    setEntries((current) => [entry, ...current]);
    placeEntry(entry);
  }

  function updateEntry(entry: LedgerEntry) {
    setEntries((current) => current.map((item) => (item.id === entry.id ? entry : item)));
    placeEntry(entry);
  }

  const compare =
    model.summary.comparable
      ? `Comparado con ${rangeLabel(model.summary.prevFrom, model.summary.prevTo)}`
      : "El período anterior no tiene historial suficiente para comparar";

  return (
    <main className="min-h-screen bg-paper text-ink">
      <nav
        className="sticky top-0 z-30 border-b border-line bg-surface/90 pt-[env(safe-area-inset-top)] backdrop-blur"
        aria-label="Barra principal"
      >
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2">
            <div className="flex gap-1 rounded-xl bg-ink-soft p-1" role="group" aria-label="Sistema">
              {MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={mode === item.id}
                  onClick={() => switchMode(item.id)}
                  className={cn(
                    "min-h-11 rounded-lg px-3 text-sm font-medium transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine",
                    mode === item.id ? "bg-ink text-paper" : "text-ink hover:bg-surface",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <ThemeToggle />
          </div>
        </div>
      </nav>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 sm:gap-5 sm:px-6 sm:py-8">
        <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
          <div>
            <h1 className="text-base font-medium text-ink">
              {mode === "personal" ? "Finanzas personales" : "Libro del negocio"}
            </h1>
            <p className="text-sm text-muted">
              {mode === "personal"
                ? "Tus cuentas · guardadas en este navegador"
                : sample
                  ? "Taller Norte · datos de muestra, disponibles sin conexión"
                  : "Taller Norte · solo tus movimientos, guardados en este navegador"}
            </p>
          </div>
          {sample ? (
            <p className="text-sm text-muted">
              Cierre al <span className="font-medium text-ink">{shortDate(DATA_END, true)}</span>
            </p>
          ) : mode === "negocio" ? (
            <button
              type="button"
              onClick={() => setSampleHidden(false)}
              className="min-h-11 self-start rounded-xl px-1 text-sm font-medium text-pine underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine sm:self-end"
            >
              Restaurar datos de muestra
            </button>
          ) : null}
        </header>

        <section className="rounded-2xl bg-surface p-2 shadow-card" aria-label="Filtro de fechas">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Rangos rápidos">
              {PRESETS.filter((preset) => preset.id !== "custom").map((preset) => {
                const selected = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      if (preset.id !== "custom") applyPreset(preset.id);
                    }}
                    className={cn(
                      "min-h-11 rounded-xl px-3 text-sm font-medium transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine",
                      selected ? "bg-ink text-paper" : "text-ink hover:bg-ink-soft",
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
              {activePreset === "custom" ? (
                <span className="inline-flex min-h-11 items-center rounded-xl bg-ink px-3 text-sm font-medium text-paper">
                  Personalizado
                </span>
              ) : null}
            </div>
            <div className="grid gap-2 px-1 pb-1 sm:grid-cols-2 lg:pb-0">
              <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-ink-soft px-3 text-sm">
                <span className="text-muted">Desde</span>
                <input
                  type="date"
                  value={from}
                  min={DATA_START}
                  max={LEDGER_END}
                  onChange={(event) => setFrom(event.target.value)}
                  className="h-11 bg-transparent text-ink focus-visible:outline-none"
                />
              </label>
              <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-ink-soft px-3 text-sm">
                <span className="text-muted">Hasta</span>
                <input
                  type="date"
                  value={to}
                  min={DATA_START}
                  max={LEDGER_END}
                  onChange={(event) => setTo(event.target.value)}
                  className="h-11 bg-transparent text-ink focus-visible:outline-none"
                />
              </label>
            </div>
          </div>
        </section>

        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-ink">{rangeLabel(range.from, range.to)}</p>
          <p className="text-sm text-muted">
            {model.summary.days} días · {compare}
            {adjusted ? ` · Ajustado al historial (${shortDate(DATA_START, true)} – ${shortDate(DATA_END, true)})` : ""}
          </p>
        </div>

        <LedgerPanel
          key={mode}
          mode={mode}
          sample={sample}
          entries={entries}
          from={range.from}
          to={range.to}
          defaultDate={day}
          split={settings.split}
          capitalAvailable={business?.capital.available ?? null}
          onAdd={addEntry}
          onUpdate={updateEntry}
          onRemove={(id) => setEntries((current) => current.filter((entry) => entry.id !== id))}
        />
        <SettingsPanel mode={mode} settings={settings} onChange={setSettings} />
        {personal ? (
          <FundsPanel
            funds={personal.funds}
            split={settings.split}
            to={range.to}
            investmentProfit={personal.investmentProfit}
          />
        ) : business ? (
          <>
            <ReceivablesPanel items={business.open} cash={business.cash} today={day} onUpdate={updateEntry} />
            <InvestmentPanel
              summary={business.investments.summary}
              details={business.investments.details}
              byType={business.investments.byType}
            />
          </>
        ) : null}
        {sample ? (
          <>
            <KpiCards model={model} />
            <TrendCharts points={model.trend.points} grain={model.trend.grain} />
            <BreakdownTable
              plans={model.plans}
              channels={model.channels}
              days={model.summary.days}
              totalGrowth={model.summary.growth}
              totalChurn={model.summary.churn}
            />
          </>
        ) : (
          <>
            <LedgerKpis model={model} mode={mode} />
            <TrendCharts points={model.trend.points} grain={model.trend.grain} customers={false} />
            <CategoryTable income={model.incomeCategories} expenses={model.expenseCategories} />
          </>
        )}
        {business ? (
          <>
            <PnlTable pnl={business.pnl} taxRate={settings.taxRate} />
            <BudgetTable rows={business.budgets} month={range.to.slice(0, 7)} />
          </>
        ) : null}

        <footer className="mt-2 flex flex-col-reverse gap-5 border-t border-line pt-5 sm:flex-row sm:items-end sm:justify-between">
          <a
            href="https://www.unchainedbusiness.com"
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col gap-1.5 self-start rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pine"
          >
            <span className="text-xs text-muted">Powered by</span>
            <img
              src="/brand/unchained-business-dark.png"
              alt="Unchained Business"
              width={1000}
              height={293}
              className="h-12 w-auto dark:hidden"
            />
            <img
              src="/brand/unchained-business-light.png"
              alt="Unchained Business"
              width={1000}
              height={297}
              className="hidden h-12 w-auto dark:block"
            />
          </a>
          <div className="flex flex-wrap gap-2">
            <BackupFolder />
            <RestoreBackup onRestore={restoreBackup} />
            <CleanMetrics mode={mode} count={entries.length} sample={sample} onConfirm={cleanMetrics} />
          </div>
        </footer>
      </div>
    </main>
  );
}
