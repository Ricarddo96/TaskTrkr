import type { Prisma } from "@prisma/client";
import { ActionError } from "./actionResult";

/*
 * Paleta y validación de etiquetas (de tablero y de usuario). Sin dependencias de servidor
 * (solo tipos), así que también se puede importar desde componentes cliente.
 */

/**
 * Colores permitidos. En BD se guarda la clave, nunca el hex.
 *
 * Sacados de los fondos de la app (public/img/boards_bg y el vídeo de /boards): paisajes
 * alpinos de invierno, así que son tonos apagados (pino, pradera, glaciar, lago, tejado de
 * terracota...) que no chocan con las fotos ni con la interfaz gris y translúcida.
 * Todos tienen contraste >= 6:1 con el texto de los chips (gray-900) y se distinguen entre sí
 * (ΔE76 >= 20). Si se cambian, hay que volver a comprobar ambas cosas.
 */
export const LABEL_COLORS = {
  pine: { name: "Pino", hex: "#7fa68b" },
  meadow: { name: "Pradera", hex: "#a3b46a" },
  sand: { name: "Arena", hex: "#e3d6ae" },
  amber: { name: "Ámbar", hex: "#dfa25e" },
  terracotta: { name: "Terracota", hex: "#d08b74" },
  alpenglow: { name: "Arrebol", hex: "#cf9fae" },
  heather: { name: "Brezo", hex: "#b497c8" },
  lake: { name: "Lago", hex: "#7b9cd0" },
  glacier: { name: "Glaciar", hex: "#a2d6df" },
  stone: { name: "Piedra", hex: "#a9a6a0" },
} as const;

export type LabelColor = keyof typeof LABEL_COLORS;

export const LABEL_COLOR_KEYS = Object.keys(LABEL_COLORS) as LabelColor[];

/** Color que se propone al crear una etiqueta. */
export const DEFAULT_LABEL_COLOR: LabelColor = "pine";

/** Color por defecto si en BD hubiera una clave que ya no existe en la paleta. */
export const FALLBACK_LABEL_COLOR: LabelColor = "stone";

/** Etiqueta tal y como la usan las páginas y los componentes cliente. */
export type LabelData = {
  id: string;
  name: string | null;
  color: LabelColor;
};

/** Dónde se asigna una etiqueta de tablero. */
export type LabelTarget = { kind: "card"; id: string } | { kind: "list"; id: string };

export const LABEL_LIMITS = {
  /** Longitud máxima del nombre */
  name: 50,
  /** Etiquetas por tablero (para tarjetas y listas) */
  perBoard: 50,
  /** Etiquetas por usuario (para sus tableros) */
  perUser: 50,
} as const;

/** Orden de las etiquetas de un tablero. La página y las acciones deben usar el mismo. */
export const LABEL_ORDER: Prisma.LabelOrderByWithRelationInput[] = [
  { order: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
];

/** Orden de las etiquetas de usuario (página /boards). */
export const USER_LABEL_ORDER: Prisma.UserLabelOrderByWithRelationInput[] = [
  { order: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
];

export function isLabelColor(value: unknown): value is LabelColor {
  return typeof value === "string" && Object.hasOwn(LABEL_COLORS, value);
}

/** Convierte una fila de BD en LabelData (un color desconocido pasa a FALLBACK_LABEL_COLOR). */
export function toLabelData(row: { id: string; name: string | null; color: string }): LabelData {
  return {
    id: row.id,
    name: row.name,
    color: isLabelColor(row.color) ? row.color : FALLBACK_LABEL_COLOR,
  };
}

/**
 * Recibe `unknown` porque los tipos de una Server Action no se comprueban en runtime.
 */
export function requireLabelColor(value: unknown): LabelColor {
  if (!isLabelColor(value)) throw new ActionError("Color no válido");
  return value;
}

/** El nombre es opcional: vacío o solo espacios se guarda como null (etiqueta solo de color). */
export function normalizeLabelName(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string") throw new ActionError("Nombre no válido");
  const trimmed = value.trim();
  if (trimmed.length > LABEL_LIMITS.name) {
    throw new ActionError(`El nombre no puede superar ${LABEL_LIMITS.name} caracteres`);
  }
  return trimmed || null;
}

/** Valida una lista de ids enviada por el cliente: array de strings sin repetidos. */
export function requireIdList(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    !value.every((id) => typeof id === "string") ||
    new Set(value).size !== value.length
  ) {
    throw new ActionError("Datos inválidos");
  }
  return value;
}
