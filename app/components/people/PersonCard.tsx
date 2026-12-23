"use client";
import { useState, type ReactNode } from "react";
import type { ActionResult } from "@/lib/actionResult";
import type { PublicUser } from "@/lib/friendship";
import Avatar from "../profile/Avatar";

/*
 * Piezas compartidas por los paneles de personas (amigos y miembros del tablero).
 */

const dateFormatter = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });

export interface RowAction {
  label: string;
  pending: string;
  run: () => Promise<ActionResult>;
  primary?: boolean;
  danger?: boolean;
  /** Pregunta que hay que confirmar antes de ejecutar */
  confirm?: string;
}

export const cardClass =
  "rounded-lg bg-white/70 border border-gray-200/70 dark:bg-white/5 dark:border-white/10 glass:bg-black/50 glass:border-white/15 px-3 py-2.5 shadow-sm";

export const buttonClass = "px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default";
export const primaryClass = `${buttonClass} text-white bg-gray-600 hover:bg-gray-500 shadow-sm`;
export const plainClass = `${buttonClass} text-gray-600 hover:bg-gray-800/10 dark:text-gray-300 dark:hover:bg-white/10 glass:text-white glass:hover:bg-white/10`;
export const dangerClass = `${buttonClass} text-red-600 hover:bg-red-500/10 dark:text-red-400 glass:text-red-200`;
export const errorClass = "text-xs text-red-600 dark:text-red-400 glass:text-red-200";

/** Persona con sus botones. Cada una lleva su propio estado de espera, confirmación y error. */
export function PersonCard({
  user,
  sentAt,
  subtitle,
  control,
  actions,
}: {
  user: PublicUser;
  sentAt?: Date;
  /** Texto bajo el nombre (p. ej. el rol) */
  subtitle?: string;
  /** Control a la derecha del nombre (p. ej. un selector de rol) */
  control?: ReactNode;
  actions: RowAction[];
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<RowAction | null>(null);
  const [error, setError] = useState("");

  const run = async (action: RowAction) => {
    setBusy(action.label);
    setError("");
    try {
      const result = await action.run();
      if (!result.ok) setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(null);
    setConfirming(null);
  };

  return (
    <>
      <div className="flex items-center gap-3 min-w-0">
        <Avatar src={user.avatarUrl} size={36} />
        <div className="min-w-0">
          <div className="font-medium text-gray-800 dark:text-gray-100 glass:text-white truncate">{user.name}</div>
          {(sentAt || subtitle) && (
            <div className="text-xs text-gray-500 dark:text-gray-400 glass:text-white/90">
              {subtitle ?? dateFormatter.format(new Date(sentAt!))}
            </div>
          )}
        </div>
        {control && <div className="ml-auto shrink-0">{control}</div>}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 mt-2">
        {confirming ? (
          <>
            <span className={`mr-auto font-medium ${errorClass}`}>{confirming.confirm}</span>
            <button onClick={() => setConfirming(null)} disabled={busy !== null} className={plainClass}>
              Volver
            </button>
            <button
              onClick={() => run(confirming)}
              disabled={busy !== null}
              className={`${buttonClass} text-white bg-red-600 hover:bg-red-700`}
            >
              {busy ? confirming.pending : confirming.label}
            </button>
          </>
        ) : (
          actions.map((action) => (
            <button
              key={action.label}
              onClick={() => (action.confirm ? setConfirming(action) : run(action))}
              disabled={busy !== null}
              className={action.primary ? primaryClass : action.danger ? dangerClass : plainClass}
            >
              {busy === action.label ? action.pending : action.label}
            </button>
          ))
        )}
      </div>
      {error && <p role="alert" className={`mt-1 text-right ${errorClass}`}>{error}</p>}
    </>
  );
}

