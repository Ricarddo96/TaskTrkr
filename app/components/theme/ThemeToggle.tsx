"use client";
import { useSyncExternalStore } from "react";
import { getTheme, setTheme, subscribeTheme, type Theme } from "./theme";

const getServerTheme = (): Theme => "light";

/** Interruptor de modo oscuro. Su aspecto depende solo de CSS para ser correcto antes de hidratar. */
export default function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, getServerTheme);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === "dark"}
      onClick={() => setTheme(getTheme() === "dark" ? "light" : "dark")}
      className="w-full min-h-11 flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 active:scale-97 transition-all cursor-pointer"
    >
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path className="dark:hidden" d="M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        <path className="hidden dark:block" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
      </svg>
      Modo oscuro
      <span
        className="relative ml-auto w-10 h-5 shrink-0 rounded-full bg-white/30 dark:bg-blue-500 transition-colors"
        aria-hidden="true"
      >
        <span className="absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none dark:translate-x-5" />
      </span>
    </button>
  );
}
