import { useEffect, useSyncExternalStore } from "react";
import * as Popover from "@radix-ui/react-popover";
import { FolderCheck, FolderOpen, FolderX } from "lucide-react";
import {
  chooseBackupFolder,
  getBackupState,
  getServerBackupState,
  initBackup,
  resumeBackup,
  stopBackup,
  subscribeBackup,
} from "@/lib/backup";
import { cn } from "@/lib/cn";

const BUTTON =
  "inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 text-sm font-medium text-ink shadow-card transition-colors duration-200 ease-out hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine";

function savedLabel(savedAt: Date | null) {
  if (!savedAt) return "Guardando la primera copia…";
  const time = savedAt.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
  return `Última copia a las ${time}`;
}

export function BackupFolder() {
  const backup = useSyncExternalStore(subscribeBackup, getBackupState, getServerBackupState);

  useEffect(() => {
    void initBackup();
  }, []);

  // Browsers without folder access (Firefox, Safari) keep the local save only.
  if (backup.status === "unsupported") return null;

  if (backup.status === "off") {
    return (
      <button type="button" onClick={() => void chooseBackupFolder()} className={BUTTON}>
        <FolderOpen className="size-4" aria-hidden="true" />
        Elegir carpeta de respaldo
      </button>
    );
  }

  if (backup.status === "paused") {
    return (
      <button
        type="button"
        onClick={() => void resumeBackup()}
        title={`Permite de nuevo el acceso a «${backup.folder}»`}
        className={cn(BUTTON, "text-rust hover:bg-rust-soft")}
      >
        <FolderX className="size-4" aria-hidden="true" />
        Reactivar respaldo
      </button>
    );
  }

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={cn(BUTTON, backup.failed && "text-rust")}>
          {backup.failed ? (
            <FolderX className="size-4" aria-hidden="true" />
          ) : (
            <FolderCheck className="size-4 text-pine" aria-hidden="true" />
          )}
          {backup.failed ? "Respaldo con error" : "Respaldo activo"}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={16}
          className="z-40 w-[min(20rem,calc(100vw-2rem))] rounded-2xl bg-surface p-4 text-ink shadow-card focus-visible:outline-none"
        >
          <p className="text-sm font-medium">Copia de seguridad automática</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Cada cambio se copia en la carpeta{" "}
            <span className="font-medium text-ink">«{backup.folder}»</span>, en un archivo por día.
            Se conservan los últimos 14 días.
          </p>
          <p className={cn("mt-2 text-sm", backup.failed ? "text-rust" : "text-muted")}>
            {backup.failed
              ? "No se pudo escribir la última copia. Comprueba que la carpeta siga existiendo."
              : savedLabel(backup.savedAt)}
          </p>
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => void stopBackup()}
              className="min-h-11 rounded-xl bg-ink-soft px-4 text-sm font-medium text-ink transition-colors duration-200 ease-out hover:bg-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
            >
              Desactivar
            </button>
            <button
              type="button"
              onClick={() => void chooseBackupFolder()}
              className="min-h-11 rounded-xl bg-ink px-4 text-sm font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
            >
              Cambiar carpeta
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
