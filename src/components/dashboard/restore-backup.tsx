import { useRef, useState, type ChangeEvent } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { ArchiveRestore } from "lucide-react";
import { parseBackup, saveRestorePoint, type Backup } from "@/lib/backup";

function count(n: number, label: string) {
  return n === 1 ? `1 movimiento ${label}` : `${n} movimientos ${label}`;
}

export function RestoreBackup({ onRestore }: { onRestore: (backup: Backup) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared so picking the same file again still fires onChange.
    event.target.value = "";
    if (!file) return;
    let parsed: Backup | null = null;
    try {
      parsed = parseBackup(await file.text());
    } catch {
      parsed = null;
    }
    setBackup(parsed);
    setInvalid(parsed === null);
    setOpen(true);
  }

  async function confirm() {
    if (!backup) return;
    await saveRestorePoint();
    onRestore(backup);
    setOpen(false);
  }

  const savedAt = backup?.savedAt
    ? backup.savedAt.toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })
    : null;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        onChange={(event) => void readFile(event)}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 text-sm font-medium text-ink shadow-card transition-colors duration-200 ease-out hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
      >
        <ArchiveRestore className="size-4" aria-hidden="true" />
        Restaurar respaldo
      </button>
      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-surface p-5 text-ink shadow-card focus-visible:outline-none">
            <AlertDialog.Title className="text-base font-medium">
              {invalid ? "No es un respaldo de Cifra" : "¿Restaurar este respaldo?"}
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-sm leading-relaxed text-muted">
              {invalid || !backup ? (
                "El archivo elegido no se puede leer como respaldo. Elige uno de los archivos cifra-respaldo-AAAA-MM-DD.json de tu carpeta de respaldo."
              ) : (
                <>
                  {savedAt ? `Copia del ${savedAt}: ` : "Copia sin fecha: "}
                  {count(backup.ledgers.personal.length, "personales")} y{" "}
                  {count(backup.ledgers.negocio.length, "del negocio")}. Reemplazará todos los
                  movimientos actuales de ambos sistemas.
                </>
              )}
            </AlertDialog.Description>
            {!invalid && backup ? (
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Si tienes una carpeta de respaldo activa, los datos actuales se guardan antes en
                cifra-antes-de-restaurar.json.
              </p>
            ) : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <button
                  type="button"
                  className="min-h-11 rounded-xl bg-ink-soft px-4 text-sm font-medium text-ink transition-colors duration-200 ease-out hover:bg-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
                >
                  {invalid ? "Cerrar" : "Cancelar"}
                </button>
              </AlertDialog.Cancel>
              {!invalid && backup ? (
                <button
                  type="button"
                  onClick={() => void confirm()}
                  className="min-h-11 rounded-xl bg-ink px-4 text-sm font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
                >
                  Restaurar
                </button>
              ) : null}
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
