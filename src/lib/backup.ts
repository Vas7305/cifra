import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  loadLedger,
  loadPrefs,
  parseEntries,
  parsePrefs,
  type FinanceMode,
  type LedgerEntry,
  type Prefs,
} from "@/lib/ledger";

// A safety copy of both ledgers, written into a folder the user picks. One file
// per day, so wiping the ledger by mistake only overwrites today's copy.
const FILE_PREFIX = "cifra-respaldo-";
const FILE_PATTERN = /^cifra-respaldo-\d{4}-\d{2}-\d{2}\.json$/;
const KEEP_DAYS = 14;
// Outside FILE_PATTERN, so pruning never removes it.
const RESTORE_POINT = "cifra-antes-de-restaurar.json";
const WRITE_DELAY = 800;

export type BackupState =
  | { status: "unsupported" }
  | { status: "off" }
  | { status: "paused"; folder: string }
  | { status: "on"; folder: string; savedAt: Date | null; failed: boolean };

type Folder = {
  name: string;
  write(fileName: string, data: string): Promise<void>;
  list(): Promise<string[]>;
  remove(fileName: string): Promise<void>;
};

// --- Android: Storage Access Framework, see BackupFolderPlugin.java ---

type NativeBackupFolder = {
  pick(): Promise<{ name: string }>;
  status(): Promise<{ name?: string }>;
  clear(): Promise<void>;
  write(options: { fileName: string; data: string }): Promise<void>;
  list(): Promise<{ files: string[] }>;
  remove(options: { fileName: string }): Promise<void>;
};

const NativeBackup = registerPlugin<NativeBackupFolder>("BackupFolder");

function nativeFolder(name: string): Folder {
  return {
    name,
    write: (fileName, data) => NativeBackup.write({ fileName, data }),
    list: async () => (await NativeBackup.list()).files,
    remove: (fileName) => NativeBackup.remove({ fileName }),
  };
}

// --- Web: File System Access API (Chromium desktop browsers) ---

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  keys(): AsyncIterable<string>;
};

type DirectoryPicker = (options: { id?: string; mode: "readwrite" }) => Promise<PermissionHandle>;

const DB_NAME = "cifra-backup";
const DB_STORE = "handles";
const DB_KEY = "folder";

function webPicker(): DirectoryPicker | null {
  if (typeof window === "undefined") return null;
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
  return typeof picker === "function" ? picker.bind(window) : null;
}

// Directory handles survive reloads only through IndexedDB.
function handleStore<T>(run: (store: IDBObjectStore) => IDBRequest<T>, write = false): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(DB_STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = run(
        db.transaction(DB_STORE, write ? "readwrite" : "readonly").objectStore(DB_STORE),
      );
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.transaction?.addEventListener("complete", () => db.close());
    };
  });
}

function webFolder(handle: PermissionHandle): Folder {
  return {
    name: handle.name,
    async write(fileName, data) {
      const file = await handle.getFileHandle(fileName, { create: true });
      const writable = await file.createWritable();
      await writable.write(data);
      await writable.close();
    },
    async list() {
      const names: string[] = [];
      for await (const name of handle.keys()) names.push(name);
      return names;
    },
    remove: (fileName) => handle.removeEntry(fileName),
  };
}

// --- Shared state ---

let state: BackupState = { status: "off" };
let folder: Folder | null = null;
let pausedHandle: PermissionHandle | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let prunedDay = "";
let started = false;
const listeners = new Set<() => void>();

function setState(next: BackupState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export function subscribeBackup(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getBackupState() {
  return state;
}

const SERVER_STATE: BackupState = { status: "off" };
export function getServerBackupState() {
  return SERVER_STATE;
}

function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function snapshot() {
  return JSON.stringify(
    {
      app: "cifra",
      version: 1,
      savedAt: new Date().toISOString(),
      prefs: loadPrefs(),
      ledgers: { personal: loadLedger("personal"), negocio: loadLedger("negocio") },
    },
    null,
    2,
  );
}

export type Backup = {
  savedAt: Date | null;
  prefs: Prefs;
  ledgers: Record<FinanceMode, LedgerEntry[]>;
};

/** Reads a file written by snapshot(); null when it isn't a Cifra backup. */
export function parseBackup(text: string): Backup | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const data = value as { app?: unknown; savedAt?: unknown; prefs?: unknown; ledgers?: unknown };
  if (data.app !== "cifra" || !data.ledgers || typeof data.ledgers !== "object") return null;
  const ledgers = data.ledgers as Partial<Record<FinanceMode, unknown>>;
  const savedAt = typeof data.savedAt === "string" ? new Date(data.savedAt) : null;
  return {
    savedAt: savedAt && !Number.isNaN(savedAt.getTime()) ? savedAt : null,
    prefs: parsePrefs(data.prefs),
    ledgers: { personal: parseEntries(ledgers.personal), negocio: parseEntries(ledgers.negocio) },
  };
}

/**
 * Before a restore replaces everything, keep the current data in the backup
 * folder so a wrong file can be undone. Best effort: restore goes ahead anyway.
 */
export async function saveRestorePoint() {
  if (!folder) return;
  try {
    await folder.write(RESTORE_POINT, snapshot());
  } catch {
    // The user already confirmed replacing the data; don't block on this.
  }
}

async function prune(target: Folder) {
  const copies = (await target.list()).filter((name) => FILE_PATTERN.test(name)).sort();
  for (const name of copies.slice(0, Math.max(0, copies.length - KEEP_DAYS))) {
    await target.remove(name);
  }
}

async function writeNow() {
  timer = null;
  const target = folder;
  if (!target) return;
  const day = today();
  try {
    await target.write(`${FILE_PREFIX}${day}.json`, snapshot());
    if (folder !== target) return;
    setState({ status: "on", folder: target.name, savedAt: new Date(), failed: false });
  } catch {
    if (folder !== target) return;
    setState({
      status: "on",
      folder: target.name,
      savedAt: state.status === "on" ? state.savedAt : null,
      failed: true,
    });
    return;
  }
  if (prunedDay !== day) {
    prunedDay = day;
    // Old copies piling up is harmless, so a failed cleanup is not reported.
    await prune(target).catch(() => {});
  }
}

/** Called after every local save; writes the copy shortly after changes settle. */
export function scheduleBackup() {
  if (!folder) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(writeNow, WRITE_DELAY);
}

function flushBackup() {
  if (!timer) return;
  clearTimeout(timer);
  void writeNow();
}

function activate(next: Folder) {
  folder = next;
  pausedHandle = null;
  setState({ status: "on", folder: next.name, savedAt: null, failed: false });
  void writeNow();
}

export async function initBackup() {
  if (started) return;
  started = true;
  // The app can be closed right after a change; don't lose the pending copy.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushBackup();
  });

  if (Capacitor.isNativePlatform()) {
    try {
      const { name } = await NativeBackup.status();
      if (name) activate(nativeFolder(name));
    } catch {
      setState({ status: "unsupported" });
    }
    return;
  }

  if (!webPicker()) {
    setState({ status: "unsupported" });
    return;
  }
  try {
    const handle = await handleStore<PermissionHandle | undefined>((store) => store.get(DB_KEY));
    if (!handle) return;
    if ((await handle.queryPermission({ mode: "readwrite" })) === "granted") {
      activate(webFolder(handle));
    } else {
      // Browsers ask again after a restart, and only from a click.
      pausedHandle = handle;
      setState({ status: "paused", folder: handle.name });
    }
  } catch {
    // No stored folder, or IndexedDB is blocked: backups stay off.
  }
}

/** Opens the system folder picker. Resolves quietly if the user cancels. */
export async function chooseBackupFolder() {
  if (Capacitor.isNativePlatform()) {
    try {
      const { name } = await NativeBackup.pick();
      activate(nativeFolder(name));
    } catch {
      // Cancelled.
    }
    return;
  }

  const picker = webPicker();
  if (!picker) return;
  let handle: PermissionHandle;
  try {
    handle = await picker({ id: "cifra-respaldo", mode: "readwrite" });
  } catch {
    return;
  }
  try {
    await handleStore((store) => store.put(handle, DB_KEY), true);
  } catch {
    // Works for this visit; the folder has to be picked again next time.
  }
  activate(webFolder(handle));
}

/** Web only: asks the browser to restore access to the remembered folder. */
export async function resumeBackup() {
  const handle = pausedHandle;
  if (!handle) return;
  try {
    if ((await handle.requestPermission({ mode: "readwrite" })) === "granted")
      activate(webFolder(handle));
  } catch {
    // Dismissed; stays paused.
  }
}

export async function stopBackup() {
  if (timer) clearTimeout(timer);
  timer = null;
  folder = null;
  pausedHandle = null;
  setState({ status: "off" });
  try {
    if (Capacitor.isNativePlatform()) await NativeBackup.clear();
    else await handleStore((store) => store.delete(DB_KEY), true);
  } catch {
    // Nothing stored to forget.
  }
}
