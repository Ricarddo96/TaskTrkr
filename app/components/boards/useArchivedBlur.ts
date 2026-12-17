"use client";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "archived-blur";
const listeners = new Set<() => void>();
// Solo se usa si el almacenamiento está bloqueado
let fallback = false;

function getBlur() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return fallback;
  }
}

function setBlur(value: boolean) {
  fallback = value;
  try {
    localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    // Almacenamiento bloqueado: el cambio dura hasta recargar
  }
  listeners.forEach((listener) => listener());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange); // otras pestañas
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Desenfoque del panel de archivados. Se guarda en el navegador, como el tema. */
export function useArchivedBlur() {
  return [useSyncExternalStore(subscribe, getBlur, () => false), setBlur] as const;
}
