export type Theme = "light" | "dark";

const STORAGE_KEY = "theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Se ejecuta en el <head>, antes de pintar, para que no parpadee al cargar.
 * Es la misma regla que `resolveTheme`: lo elegido por el usuario o, si no, lo del sistema.
 */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem("${STORAGE_KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("${DARK_QUERY}").matches?"dark":"light";document.documentElement.dataset.theme=t})()`;

function resolveTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Almacenamiento bloqueado: se usa el tema del sistema
  }
  return matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Almacenamiento bloqueado: el cambio dura hasta recargar
  }
}

/** El atributo de <html> es la fuente de verdad de la interfaz. */
export function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Mantiene el tema al día con otras pestañas y con el sistema. */
export function syncTheme() {
  const sync = () => applyTheme(resolveTheme());
  const media = matchMedia(DARK_QUERY);

  sync();
  window.addEventListener("storage", sync);
  media.addEventListener("change", sync);
  return () => {
    window.removeEventListener("storage", sync);
    media.removeEventListener("change", sync);
  };
}
