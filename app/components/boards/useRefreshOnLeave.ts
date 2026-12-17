"use client";
import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Para cambios optimistas cuya acción no revalida: al salir del tablero descarta la caché
 * del router, o «Atrás» mostraría el estado anterior al cambio.
 * @returns función que envuelve la promesa de cada cambio
 */
export function useRefreshOnLeave() {
  const router = useRouter();
  const changedRef = useRef(false);
  const leftRef = useRef(false);

  useEffect(() => {
    leftRef.current = false;
    return () => {
      leftRef.current = true;
      if (changedRef.current) router.refresh();
    };
  }, [router]);

  return useCallback(
    <T,>(change: Promise<T>): Promise<T> => {
      changedRef.current = true;
      // Next no espera a una acción pendiente para navegar: si termina después de salir,
      // la página a la que se fue se pintó con los datos anteriores.
      return change.finally(() => {
        if (leftRef.current) router.refresh();
      });
    },
    [router]
  );
}
