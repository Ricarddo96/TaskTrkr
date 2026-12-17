"use client";
import { useId, useState } from "react";
import Image from "next/image";
import { useBoardBackground } from "./BoardBackgroundContext";

/** Opción «Editar fondo» de la barra lateral de un tablero. */
export default function BackgroundPicker() {
  const { backgrounds, current, error, select } = useBoardBackground();
  const [open, setOpen] = useState(false);
  const panelId = useId();

  if (backgrounds.length === 0) return null;

  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={panelId}
        className="w-full min-h-11 flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 active:scale-97 transition-all cursor-pointer"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="9" cy="9" r="2" />
          <path d="M21 15l-3.09-3.09a2 2 0 00-2.82 0L6 21" />
        </svg>
        Editar fondo
        <svg className={`ml-auto w-4 h-4 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      <div id={panelId} hidden={!open}>
        {open && (
          <div role="group" aria-label="Fondos disponibles" className="grid grid-cols-2 gap-2 pt-3">
            {backgrounds.map((background, index) => {
              const active = background === current;
              return (
                <button
                  key={background}
                  type="button"
                  onClick={() => select(background)}
                  aria-label={`Fondo ${index + 1}`}
                  aria-pressed={active}
                  className={`relative aspect-video overflow-hidden rounded-lg border-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                    active ? "border-white" : "border-white/15 hover:border-white/60"
                  }`}
                >
                  <Image src={`/img/boards_bg/${background}`} alt="" fill sizes="112px" className="object-cover" />
                  {active && (
                    <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-white text-gray-900 shadow-sm" aria-hidden="true">
                      <svg className="w-3 h-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3.5 8.5l3 3 6-7" />
                      </svg>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 rounded-md bg-red-950/80 px-2 py-1.5 text-xs text-red-200">
          {error}
        </p>
      )}
    </div>
  );
}
