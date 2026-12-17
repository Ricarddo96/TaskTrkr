"use client";
import { useLayoutEffect } from "react";
import { syncTheme, THEME_SCRIPT } from "./theme";

export default function ThemeScript() {
  // También repone el atributo si React vuelve a montar <html> (Strict Mode, recuperación de errores)
  useLayoutEffect(syncTheme, []);

  return (
    <script
      // Ejecutable solo en el HTML del servidor: React avisa si renderiza un script en el cliente
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
    />
  );
}
