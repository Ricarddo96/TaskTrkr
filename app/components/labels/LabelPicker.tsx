"use client";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { ActionResult } from "@/lib/actionResult";
import {
  DEFAULT_LABEL_COLOR,
  LABEL_COLOR_KEYS,
  LABEL_COLORS,
  LABEL_LIMITS,
  type LabelColor,
  type LabelData,
} from "@/lib/labels";
import { useLabels } from "./LabelsContext";
import LabelChip, { labelText } from "./LabelChip";

const noopSubscribe = () => () => {};

const inputClass =
  "w-full px-3 py-2 border border-gray-300 rounded-lg bg-white/70 text-sm text-gray-800 placeholder-gray-500 dark:border-white/15 dark:bg-white/5 dark:text-gray-100 dark:placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400 focus:border-gray-400";
const primaryButton =
  "px-4 py-2 bg-gray-500 text-white rounded-lg shadow-sm hover:bg-gray-600 hover:shadow-md transition-all duration-300 ease-in-out text-sm font-medium active:scale-98 disabled:bg-gray-400 dark:disabled:bg-gray-700 disabled:cursor-not-allowed cursor-pointer";
const secondaryButton =
  "px-4 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-300/70 dark:text-gray-300 dark:hover:bg-white/10 transition-colors active:scale-98 cursor-pointer";

type View = { mode: "list" } | { mode: "form"; label: LabelData | null };

/**
 * Lo que cambia según qué se etiqueta (tarjeta, lista o tablero). Las etiquetas disponibles
 * salen de LabelsContext.
 */
export interface LabelPickerActions {
  /** Cambio local inmediato. Idempotente: el rollback es la llamada contraria. */
  toggleLocal: (labelId: string, assigned: boolean) => void;
  /** Guarda la asignación en el servidor */
  persist: (labelId: string, assigned: boolean) => Promise<ActionResult>;
  /** Crea la etiqueta y la asigna al elemento en la misma acción */
  create: (name: string, color: LabelColor) => Promise<ActionResult<LabelData>>;
  update: (labelId: string, name: string, color: LabelColor) => Promise<ActionResult>;
  remove: (labelId: string) => Promise<ActionResult>;
}

export interface LabelPickerTexts {
  /** Título del selector, p. ej. "Etiquetas de la tarjeta" */
  title: string;
  /** Mensaje si aún no hay etiquetas */
  empty: string;
  /** Confirmación al borrar una etiqueta */
  confirmDelete: string;
}

/**
 * Selector de etiquetas: marca/desmarca las etiquetas disponibles en el elemento y permite
 * crearlas, editarlas y borrarlas. Lo usan tarjetas, listas (/boards/[id]) y tableros (/boards).
 */
export default function LabelPicker({
  assignedIds,
  actions,
  texts,
  limit,
  onClose,
}: {
  /** Etiquetas asignadas ahora mismo (estado optimista de la página) */
  assignedIds: string[];
  actions: LabelPickerActions;
  texts: LabelPickerTexts;
  /** Máximo de etiquetas disponibles (desactiva "Crear") */
  limit: number;
  onClose: () => void;
}) {
  const labelsCtx = useLabels();
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [view, setView] = useState<View>({ mode: "list" });
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const labels = labelsCtx?.labels ?? [];
  const normalizedQuery = query.trim().toLowerCase();
  const visible = normalizedQuery
    ? labels.filter((l) => labelText(l).toLowerCase().includes(normalizedQuery))
    : labels;

  const assign = async (labelId: string, assigned: boolean) => {
    setError("");
    actions.toggleLocal(labelId, assigned); // optimista
    try {
      const result = await actions.persist(labelId, assigned);
      if (!result.ok) {
        actions.toggleLocal(labelId, !assigned); // rollback
        setError(result.error);
      }
    } catch (err) {
      // Error de red: no mostrar el mensaje técnico
      console.error("Error al actualizar las etiquetas", err);
      actions.toggleLocal(labelId, !assigned); // rollback
      setError("Error al actualizar las etiquetas");
    }
  };

  if (!isClient) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs"
      onClick={onClose}
      // Los eventos de React atraviesan el portal: que no lleguen a un handle de arrastre
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-w-sm w-full mx-4 bg-white/90 backdrop-blur-lg dark:bg-gray-900/90 rounded-lg shadow-lg p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center justify-center mb-4">
          {view.mode === "form" && (
            <button
              type="button"
              onClick={() => {
                setError("");
                setView({ mode: "list" });
              }}
              className="absolute left-0 p-1 rounded-full text-gray-500 hover:text-gray-800 hover:bg-gray-800/10 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Volver a las etiquetas"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          )}
          <h2 id={titleId} className="text-lg font-semibold text-gray-700 dark:text-gray-100">
            {view.mode === "list" ? texts.title : view.label ? "Editar etiqueta" : "Nueva etiqueta"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="absolute right-0 p-1 rounded-full text-gray-500 hover:text-gray-800 hover:bg-gray-800/10 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {view.mode === "list" ? (
          <>
            {labels.length > 5 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar etiquetas…"
                aria-label="Buscar etiquetas"
                className={`${inputClass} mb-3`}
              />
            )}

            {labels.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-2">
                {texts.empty}
              </p>
            ) : visible.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-2">
                Ninguna etiqueta coincide.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5 max-h-72 overflow-y-auto -mx-1 px-1 py-0.5">
                {visible.map((label) => {
                  const checked = assignedIds.includes(label.id);
                  const text = labelText(label);
                  return (
                    <li key={label.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        aria-label={text}
                        onClick={() => assign(label.id, !checked)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 rounded-md cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <span
                          className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center transition-colors ${
                            checked
                              ? "bg-gray-700 border-gray-700 text-white dark:bg-gray-200 dark:border-gray-200 dark:text-gray-900"
                              : "border-gray-400 dark:border-gray-500"
                          }`}
                          aria-hidden="true"
                        >
                          {checked && (
                            <svg className="w-3 h-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                              <path d="M3.5 8.5l3 3 6-7" />
                            </svg>
                          )}
                        </span>
                        <LabelChip label={label} className="flex-1 group-hover:brightness-95" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError("");
                          setView({ mode: "form", label });
                        }}
                        className="p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-800/10 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                        aria-label={`Editar etiqueta ${text}`}
                        title="Editar"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
                        </svg>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {error && (
              <div className="text-red-500 text-sm dark:text-red-400 mt-3" role="alert">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setError("");
                setView({ mode: "form", label: null });
              }}
              disabled={labels.length >= limit}
              className="mt-4 w-full px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-gray-800/[0.06] hover:bg-gray-800/[0.12] dark:text-gray-200 dark:bg-white/10 dark:hover:bg-white/15 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Crear una etiqueta nueva
            </button>
          </>
        ) : (
          <LabelForm
            // Remonta el formulario al cambiar de etiqueta para reiniciar su estado
            key={view.label?.id ?? "new"}
            label={view.label}
            onDone={() => setView({ mode: "list" })}
            actions={actions}
            confirmDelete={texts.confirmDelete}
          />
        )}
      </div>
    </div>,
    document.body
  );
}

/** Crear (label = null) o editar/borrar una etiqueta. Al crear, se asigna al elemento. */
function LabelForm({
  label,
  actions,
  confirmDelete,
  onDone,
}: {
  label: LabelData | null;
  actions: LabelPickerActions;
  confirmDelete: string;
  onDone: () => void;
}) {
  const labelsCtx = useLabels();
  const [name, setName] = useState(label?.name ?? "");
  const [color, setColor] = useState<LabelColor>(label?.color ?? DEFAULT_LABEL_COLOR);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const nameId = useId();
  const busy = saving || deleting;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (label) {
        const result = await actions.update(label.id, name, color);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        labelsCtx?.upsertLabel({ ...label, name: name.trim() || null, color });
      } else {
        const result = await actions.create(name, color);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        labelsCtx?.upsertLabel(result.data);
        actions.toggleLocal(result.data.id, true);
      }
      onDone();
    } catch (err) {
      console.error("Error al guardar la etiqueta", err);
      setError("Error al guardar la etiqueta");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!label) return;
    if (!confirm(confirmDelete)) return;
    setDeleting(true);
    setError("");
    try {
      const result = await actions.remove(label.id);
      if (!result.ok) {
        setError(result.error);
        setDeleting(false);
        return;
      }
      labelsCtx?.removeLabel(label.id);
      onDone();
    } catch (err) {
      console.error("Error al borrar la etiqueta", err);
      setError("Error al borrar la etiqueta");
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {/* Vista previa */}
      <div className="flex justify-center rounded-lg bg-gray-800/[0.04] dark:bg-white/5 px-6 py-4">
        <LabelChip label={{ name: name.trim() || null, color }} className="w-full justify-center" />
      </div>

      <div>
        <label htmlFor={nameId} className="block text-sm font-medium text-gray-700 mb-1.5 dark:text-gray-300">
          Nombre (opcional)
        </label>
        <input
          id={nameId}
          type="text"
          value={name}
          maxLength={LABEL_LIMITS.name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError("");
          }}
          placeholder="Ej. Urgente"
          autoFocus
          className={inputClass}
        />
      </div>

      <fieldset>
        <legend className="block text-sm font-medium text-gray-700 mb-1.5 dark:text-gray-300">Color</legend>
        <div className="grid grid-cols-5 gap-2">
          {LABEL_COLOR_KEYS.map((key) => {
            const selected = key === color;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setColor(key)}
                aria-pressed={selected}
                aria-label={LABEL_COLORS[key].name}
                title={LABEL_COLORS[key].name}
                className={`h-8 rounded-md flex items-center justify-center text-gray-900 transition-transform cursor-pointer hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  selected ? "ring-2 ring-offset-2 ring-gray-700 ring-offset-white dark:ring-gray-200 dark:ring-offset-gray-900" : ""
                }`}
                style={{ backgroundColor: LABEL_COLORS[key].hex }}
              >
                {selected && (
                  <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3.5 8.5l3 3 6-7" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      {error && (
        <div className="text-red-500 text-sm dark:text-red-400" role="alert">
          {error}
        </div>
      )}

      <div className="flex items-center gap-3 mt-1">
        {label && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={busy}
            className="px-3 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400 transition-colors cursor-pointer disabled:opacity-50"
          >
            {deleting ? "Borrando..." : "Borrar"}
          </button>
        )}
        <div className="flex-1" />
        <button type="button" onClick={onDone} className={secondaryButton}>
          Cancelar
        </button>
        <button type="submit" disabled={busy} className={primaryButton}>
          {saving ? "Guardando..." : label ? "Guardar" : "Crear"}
        </button>
      </div>
    </form>
  );
}
