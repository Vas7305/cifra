export type LedgerKind = "ingreso" | "gasto" | "inversion";
export type FinanceMode = "personal" | "negocio";

export type LedgerEntry = {
  id: string;
  kind: LedgerKind;
  date: string;
  amount: number;
  concept: string;
  category: string;
  /** Personal gasto paid from the emergency fund; absent = Gastos Personales. */
  fund?: "emergencia";
  /** Inversión return so far; negative is a loss. */
  profit?: number;
  /** Negocio entry not paid yet; absent = paid. */
  status?: "pendiente";
  /** Negocio client or supplier. */
  party?: string;
  /** Due date of a pending entry. */
  due?: string;
  /** Negocio gasto: fixed cost. Absent = category default (see isFixed in finance.ts). */
  fixed?: boolean;
  /**
   * Personal ingreso: the fund split in effect when it was recorded, so changing the
   * percentages later doesn't rewrite past transfers. Absent = current split.
   */
  split?: Split;
};

export const MODES: { id: FinanceMode; label: string }[] = [
  { id: "personal", label: "Personal" },
  { id: "negocio", label: "Negocio" },
];

const CATEGORIES: Record<FinanceMode, Partial<Record<LedgerKind, readonly string[]>>> = {
  negocio: {
    ingreso: ["Ventas", "Servicios", "Suscripciones", "Inversión de socios", "Otros ingresos"],
    gasto: [
      "Proveedores",
      "Nómina",
      "Alquiler del local",
      "Marketing",
      "Herramientas y software",
      "Impuestos",
      "Otros gastos",
    ],
    inversion: [
      "Maquinaria y equipo",
      "Tecnología",
      "Local o inmuebles",
      "Expansión",
      "Inventario",
      "Acciones o fondos",
      "Otros",
    ],
  },
  personal: {
    ingreso: ["Salario", "Trabajo independiente", "Inversiones", "Regalos", "Otros ingresos"],
    gasto: [
      "Vivienda",
      "Comida",
      "Transporte",
      "Servicios (luz, agua, internet)",
      "Salud",
      "Ocio",
      "Educación",
      "Otros gastos",
    ],
  },
};

export function categoriesFor(mode: FinanceMode, kind: LedgerKind): readonly string[] {
  return CATEGORIES[mode][kind] ?? [];
}

const LEGACY_KEY = "cifra-ledger-v1";
const PREFS_KEY = "cifra-prefs-v1";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function storageKey(mode: FinanceMode) {
  return `cifra-ledger-${mode}-v1`;
}

function isEntry(value: unknown): value is LedgerEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<LedgerEntry>;
  return (
    typeof entry.id === "string" &&
    (entry.kind === "ingreso" || entry.kind === "gasto" || entry.kind === "inversion") &&
    typeof entry.date === "string" &&
    DATE.test(entry.date) &&
    typeof entry.amount === "number" &&
    Number.isFinite(entry.amount) &&
    entry.amount > 0 &&
    typeof entry.concept === "string" &&
    entry.concept.trim().length > 0 &&
    typeof entry.category === "string" &&
    (entry.fund === undefined || entry.fund === "emergencia") &&
    (entry.profit === undefined ||
      (typeof entry.profit === "number" && Number.isFinite(entry.profit))) &&
    (entry.status === undefined || entry.status === "pendiente") &&
    (entry.party === undefined || (typeof entry.party === "string" && entry.party.length <= 80)) &&
    (entry.due === undefined || (typeof entry.due === "string" && DATE.test(entry.due))) &&
    (entry.fixed === undefined || typeof entry.fixed === "boolean") &&
    (entry.split === undefined || isValidSplit(entry.split))
  );
}

/** Keeps only well-formed movements; anything else becomes an empty list. */
export function parseEntries(value: unknown): LedgerEntry[] {
  return Array.isArray(value) ? value.filter(isEntry) : [];
}

export function loadLedger(mode: FinanceMode): LedgerEntry[] {
  if (typeof localStorage === "undefined") return [];
  try {
    let raw = localStorage.getItem(storageKey(mode));
    if (raw == null && mode === "negocio") raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    return parseEntries(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveLedger(mode: FinanceMode, entries: LedgerEntry[]) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(storageKey(mode), JSON.stringify(entries));
  } catch {
    // Storage can be full or blocked; the dashboard keeps working in memory.
  }
}

export type Split = { gastos: number; emergencia: number; inversion: number };

export type Settings = {
  /** Personal: % of every income assigned to each fund; always sums to 100. */
  split: Split;
  /** Negocio: % of income set aside for taxes. */
  taxRate: number;
  /** Negocio: monthly budget per expense category. */
  budgets: Record<string, number>;
  /** Money each system already had before its first entry. */
  opening: Record<FinanceMode, number>;
};

export type Prefs = Settings & {
  mode: FinanceMode;
  sampleHidden: boolean;
};

export const DEFAULT_SPLIT: Split = { gastos: 40, emergencia: 20, inversion: 40 };

const DEFAULT_PREFS: Prefs = {
  mode: "negocio",
  sampleHidden: false,
  split: DEFAULT_SPLIT,
  taxRate: 0,
  budgets: {},
  opening: { personal: 0, negocio: 0 },
};

const isPct = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;

export function isValidSplit(value: unknown): value is Split {
  if (!value || typeof value !== "object") return false;
  const split = value as Partial<Split>;
  return (
    isPct(split.gastos) &&
    isPct(split.emergencia) &&
    isPct(split.inversion) &&
    split.gastos + split.emergencia + split.inversion === 100
  );
}

function parseBudgets(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, amount]) => typeof amount === "number" && Number.isFinite(amount) && amount > 0,
    ),
  );
}

const money = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;

function parseOpening(value: unknown): Record<FinanceMode, number> {
  const opening = (value && typeof value === "object" ? value : {}) as Partial<
    Record<FinanceMode, unknown>
  >;
  return { personal: money(opening.personal), negocio: money(opening.negocio) };
}

export function parsePrefs(value: unknown): Prefs {
  const parsed = (value && typeof value === "object" ? value : {}) as Partial<Prefs>;
  return {
    mode: parsed.mode === "personal" ? "personal" : "negocio",
    sampleHidden: parsed.sampleHidden === true,
    split: isValidSplit(parsed.split) ? parsed.split : DEFAULT_SPLIT,
    taxRate:
      typeof parsed.taxRate === "number" && parsed.taxRate >= 0 && parsed.taxRate <= 100
        ? parsed.taxRate
        : 0,
    budgets: parseBudgets(parsed.budgets),
    opening: parseOpening(parsed.opening),
  };
}

export function loadPrefs(): Prefs {
  if (typeof localStorage === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return parsePrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: Prefs) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Same as saveLedger: preferences fall back to the defaults next visit.
  }
}
